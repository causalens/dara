"""
Copyright 2023 Impulse Innovations Limited


Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
"""

import asyncio
import json
import os
import sys
import traceback
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from importlib.util import find_spec
from inspect import iscoroutine
from multiprocessing.process import BaseProcess
from pathlib import Path

from anyio import create_task_group
from fastapi import FastAPI, HTTPException, Request
from fastapi.encoders import ENCODERS_BY_TYPE, jsonable_encoder
from fastapi.staticfiles import StaticFiles
from prometheus_client import start_http_server
from starlette.staticfiles import PathLike
from starlette.templating import Jinja2Templates, _TemplateResponse
from starlette.types import Scope

from dara.core.auth import auth_router
from dara.core.auth.session_store import resolve_auth_session_backend, set_auth_session_backend
from dara.core.configuration import Configuration, ConfigurationBuilder
from dara.core.defaults import (
    blank_template,
    default_template,
    top_menu_template,
    top_template,
)
from dara.core.definitions import JsComponentDef
from dara.core.interactivity.stream_utils import setup_signal_handlers
from dara.core.internal.cache_store import CacheStore
from dara.core.internal.cgroup import get_cpu_count, set_memory_limit
from dara.core.internal.custom_response import CustomResponse
from dara.core.internal.devtools import send_error_for_session
from dara.core.internal.encoder_registry import encoder_registry
from dara.core.internal.pool import TaskPool
from dara.core.internal.registries import (
    action_def_registry,
    auth_registry,
    component_registry,
    config_registry,
    custom_ws_handlers_registry,
    latest_value_registry,
    session_auth_token_registry,
    sessions_registry,
    utils_registry,
    websocket_registry,
)
from dara.core.internal.registry_lookup import RegistryLookup
from dara.core.internal.routing import core_api_router, create_loader_route, error_decorator
from dara.core.internal.runtime_env import is_backend_reload_enabled, is_docker_mode, is_hmr_enabled
from dara.core.internal.scheduler import stop_scheduled_process
from dara.core.internal.settings import get_settings
from dara.core.internal.tasks import TaskManager
from dara.core.internal.utils import enforce_sso, import_config
from dara.core.internal.websocket import WebsocketManager
from dara.core.js_tooling.dev_server import DevServerInfo, DevServerInfoResponse, DevServerSettings, check_dev_server
from dara.core.js_tooling.js_utils import (
    BuildCache,
    BuildMode,
    build_autojs_template,
    build_vite_template,
    rebuild_js,
)
from dara.core.logging import LoggingMiddleware, dev_logger, eng_logger, http_logger
from dara.core.metrics.registry import DARA_METRICS_REGISTRY
from dara.core.router import convert_template_to_router
from dara.core.telemetry import (
    initialize_process_telemetry,
    instrument_fastapi_app,
    observe_internal_operation,
    shutdown_telemetry,
)
from dara.core.visual.themes.bootstrap import theme_bootstrap_script


def _callable_name(func: Callable) -> str:
    """Return a stable module-qualified callable name."""
    return f'{getattr(func, "__module__", "unknown")}.{getattr(func, "__qualname__", type(func).__name__)}'


class CacheStaticFiles(StaticFiles):
    def file_response(
        self,
        full_path: PathLike,
        stat_result: os.stat_result,
        scope: Scope,
        status_code: int = 200,
    ):
        resp = super().file_response(full_path, stat_result, scope, status_code)
        # add 1 year cache for static assets which are versioned or favicon
        if '?v=' in str(full_path) or 'favicon.ico' in str(full_path):
            resp.headers.setdefault('Cache-Control', 'public, max-age=31536000, immutable')
        return resp


def _start_application(config: Configuration):
    """
    Helper to start the application with a config passed. This is split out from main so that it can be used directly
    for testing purposes.

    :param config: the app configuration
    """
    # Clear env cache in case we're re-running the app and get_settings was called too early
    get_settings.cache_clear()

    # Check we have a config
    if isinstance(config, Configuration) is False:
        raise ValueError('Invalid Configuration class passed to Dara Core. Did you forget to call _to_configuration()?')

    # Configure process-wide providers early enough to capture application
    # construction and lifespan startup telemetry. FastAPI middleware is
    # attached only after the application has been built successfully.
    initialize_process_telemetry('application')

    # Setup the main template to work with Vite
    os.environ['VITE_MANIFEST_PATH'] = f'{config.static_files_dir}/manifest.json'
    os.environ['VITE_STATIC_PATH'] = config.static_files_dir
    import fastapi_vite_dara
    import fastapi_vite_dara.config

    dev_server_settings = DevServerSettings() if is_hmr_enabled() else None
    if dev_server_settings is not None and dev_server_settings.public_origin is not None:
        # An absolute static URL also covers the React refresh preamble and Vite client
        # generated by fastapi-vite, without changing the local port used for the handshake.
        fastapi_vite_dara.config.settings.static_url = f'{dev_server_settings.origin}/static/'

    # If --enable-hmr or --reload enabled, set live reload to true
    if is_hmr_enabled() or is_backend_reload_enabled():
        config.live_reload = True

    is_production = is_docker_mode()

    # Setup registries:
    # 1) cleanup ones which store results etc so if Dara is ran in a thread and restarted we get a fresh state
    # 2) cleanup utils registry so we get a fresh set of internals
    # We're explicitly not cleaning up components etc as components are registered beforehand
    # so cleaning them up here would result in an error
    latest_value_registry.replace({}, deepcopy=False)
    websocket_registry.replace({}, deepcopy=False)
    sessions_registry.replace({}, deepcopy=False)
    session_auth_token_registry.replace({}, deepcopy=False)
    config_registry.replace({}, deepcopy=False)
    scheduled_processes: list[tuple[BaseProcess, str]] = []

    @asynccontextmanager
    async def application_lifespan(app: FastAPI):
        # Configure the loop serving this application. App construction may happen before a loop
        # exists, and Python 3.14 no longer creates one implicitly via get_event_loop().
        loop = asyncio.get_running_loop()
        loop.set_default_executor(
            ThreadPoolExecutor(max_workers=int(os.environ.get('DARA_NUM_COMPONENT_THREADS', '8')))
        )

        # Create a task group for the application so we can kick off tasks in the background
        async with create_task_group() as task_group:
            # STARTUP
            with observe_internal_operation('application', 'startup'):
                with observe_internal_operation(
                    'application',
                    'signal_handlers.setup',
                ) as signal_handler_observation:
                    try:
                        setup_signal_handlers()
                    except Exception as e:
                        signal_handler_observation.record_exception(e)
                        dev_logger.warning('Failed to set up signal handlers', {'error_type': type(e).__name__})

                with observe_internal_operation(
                    'application',
                    'auth_session_backend.initialize',
                ) as auth_backend_observation:
                    auth_session_backend = resolve_auth_session_backend(config.auth_session_backend, config)
                    if auth_backend_observation.span is not None:
                        auth_backend_observation.span.set_attribute(
                            'dara.internal.name',
                            type(auth_session_backend).__name__,
                        )
                    set_auth_session_backend(auth_session_backend)

                # Retrieve the existing Store instance for the application
                # Store must exist before the app starts as instantiating e.g. Variables
                # requires a store existing
                store: CacheStore = utils_registry.get('Store')
                utils_registry.set('RegistryLookup', RegistryLookup(config.registry_lookup))

                with observe_internal_operation('application', 'runtime.initialize'):
                    ws_manager = WebsocketManager()
                    task_manager = TaskManager(task_group, ws_manager, store)

                    # Add other internals
                    utils_registry.set('TaskGroup', task_group)
                    utils_registry.set('WebsocketManager', ws_manager)
                    utils_registry.set('TaskManager', task_manager)

                    utils_registry.set('TaskPool', None)

                task_pool: TaskPool | None = None

                # Only initialize the pool if a task module is configured
                if config.task_module:
                    with observe_internal_operation('application', 'task_pool.start', name=config.task_module):
                        # Verify task module exists
                        task_module_spec = find_spec(config.task_module)
                        if task_module_spec is None or not task_module_spec.name.endswith('.tasks'):
                            raise RuntimeError(
                                f'Task module {config.task_module} does not exist or is invalid. Set config.task_module path to a tasks.py module'
                            )

                        # Default to number of CPUs - 1 (with minimum of 1)
                        cpu_count = get_cpu_count()
                        max_workers = int(os.environ.get('DARA_POOL_MAX_WORKERS', max(1, cpu_count - 1)))
                        worker_timeout = float(os.environ.get('DARA_POOL_WORKER_TIMEOUT', '5'))
                        min_workers = int(os.environ.get('DARA_POOL_MIN_WORKERS', '0'))
                        dev_logger.info(
                            'Initializing task pool...',
                            {
                                'max_workers': max_workers,
                                'min_workers': min_workers,
                                'worker_timeout': worker_timeout,
                                'task_module': config.task_module,
                            },
                        )
                        task_pool = TaskPool(
                            task_group=task_group,
                            worker_parameters={'task_module': config.task_module},
                            max_workers=max_workers,
                            worker_timeout=worker_timeout,
                            min_workers=min_workers,
                        )
                        await task_pool.start(60)  # timeout after 60s
                        utils_registry.set('TaskPool', task_pool)
                        dev_logger.info('Task pool initialized')

                # App is now ready, call user-defined startup functions
                eng_logger.info(f'Running {len(config.startup_functions)} local startup functions')
                cleanup_functions: list[Callable] = []
                for startup_function in config.startup_functions:
                    with observe_internal_operation(
                        'application',
                        'startup_hook',
                        name=_callable_name(startup_function),
                    ):
                        res = startup_function()

                        # Check if the response is awaitable and if it is then wait for it
                        if iscoroutine(res):
                            res = await res

                        # If the startup function returned a callable, collect it as a cleanup function
                        if callable(res):
                            cleanup_functions.append(res)

                eng_logger.info(f'Starting {len(config.scheduled_jobs)} local scheduled jobs')
                try:
                    for job, func, args in config.scheduled_jobs:
                        job_name = _callable_name(func)
                        with observe_internal_operation('application', 'scheduled_job.start', name=job_name):
                            scheduled_processes.append((job.do(func, args), job_name))
                except BaseException:
                    for scheduled_process, job_name in scheduled_processes:
                        with observe_internal_operation('application', 'scheduled_job.rollback', name=job_name):
                            await asyncio.to_thread(stop_scheduled_process, scheduled_process, 5)
                    scheduled_processes.clear()
                    raise

            try:
                # Yield back to the app
                yield
            finally:
                # SHUTDOWN
                with observe_internal_operation('application', 'shutdown'):
                    # Run user-defined cleanup functions in reverse order (LIFO)
                    eng_logger.debug(f'Running {len(cleanup_functions)} cleanup functions')
                    for cleanup_fn in reversed(cleanup_functions):
                        with observe_internal_operation(
                            'application',
                            'cleanup_hook',
                            name=_callable_name(cleanup_fn),
                        ) as cleanup_observation:
                            try:
                                cleanup_res = cleanup_fn()
                                if iscoroutine(cleanup_res):
                                    await cleanup_res
                            except Exception as e:
                                cleanup_observation.record_exception(e)
                                eng_logger.error('Error running cleanup function', e)

                    eng_logger.debug('App shutting down, attempting to cancel all tasks and shut down the task pool')
                    with observe_internal_operation('application', 'tasks.cancel'):
                        await task_manager.cancel_all_tasks()

                    if task_pool is not None:
                        with observe_internal_operation(
                            'application',
                            'task_pool.stop',
                            name=config.task_module,
                        ):
                            eng_logger.debug('Shutting down task pool...')
                            await task_pool.join(5)
                            eng_logger.debug('Task pool shut down')

                    for scheduled_process, job_name in scheduled_processes:
                        with observe_internal_operation('application', 'scheduled_job.stop', name=job_name):
                            await asyncio.to_thread(stop_scheduled_process, scheduled_process, 5)
                    scheduled_processes.clear()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        try:
            async with application_lifespan(app):
                yield
        finally:
            # Telemetry is initialized before the ASGI lifespan begins, so it
            # must also be shut down when application startup itself fails.
            shutdown_telemetry()

    app = FastAPI(
        lifespan=lifespan,
        docs_url=None if is_production else '/docs',
        redoc_url=None if is_production else '/redoc',
        default_response_class=CustomResponse,
    )

    # Ensure session-cookie auth is reflected in Authorization header for
    # downstream handlers still expecting bearer token transport.
    from dara.core.auth.middleware import ensure_authorization_header_from_session_cookie

    app.middleware('http')(ensure_authorization_header_from_session_cookie)

    # Define catch-all mechanisms
    @app.middleware('http')
    async def catchall_middleware(req: Request, call_next):
        try:
            return await call_next(req)
        except Exception as e:
            try:
                ws_mgr: WebsocketManager = utils_registry.get('WebsocketManager')
                session_id = req.state.session_id
                await send_error_for_session(ws_mgr, session_id)
            except AttributeError:
                # i.e. unauthenticated endpoint
                eng_logger.debug('Error could not be sent as no session was found in the request state')
            raise e

    # Setup http logger
    if os.environ.get('DARA_TEST_FLAG', None) is None:
        app.add_middleware(LoggingMiddleware, logger=http_logger)

    settings = get_settings()

    # Add custom middlewares
    for middleware in config.middlewares:
        app.user_middleware.insert(0, middleware)

    route_urls = [f'"/api/{route.url}"' for route in config.routes]
    eng_logger.info(f'Registering local routes [{", ".join(route_urls)}]')

    # Add endpoint configurations to registry
    for conf in config.endpoint_configurations:
        config_registry.register(conf.__class__.__name__, conf)

    # Register collected endpoints
    for route in config.routes:
        clean_url = f'/api/{route.url}'.replace('//', '/')
        app.add_api_route(
            path=clean_url,
            endpoint=error_decorator(route.handler),
            dependencies=route.dependencies,
            methods=[route.method.value],
        )

    # Add WS handlers
    for kind, handler in config.ws_handlers.items():
        custom_ws_handlers_registry.register(kind, handler)

    # update encoder registry
    encoder_registry.update(config.encoders)

    # Inject the encoder to pydantic ENCODERS_BY_TYPE, which will be called in fastapi jsonable_encoder
    for key, value in encoder_registry.items():
        ENCODERS_BY_TYPE[key] = value['serialize']

    # Loop over registered components and add to the registry
    eng_logger.info(f'Registering components [{", ".join([c.name for c in config.components])}]')
    for component in config.components:
        component_registry.register(component.name, component)

    # Loop over registered actions and add to the registry
    eng_logger.info(f'Registering actions [{", ".join([a.name for a in config.actions])}]')
    for action in config.actions:
        action_def_registry.register(action.name, action)

    dev_logger.info(f'Using {config.auth_config.__class__.__name__} auth configuration')
    auth_registry.register('auth_config', config.auth_config)

    # Handle pages/router compatibility
    if len(config.pages) > 0:
        if len(config.router.children) > 0:
            raise ValueError(
                'ConfigurationBuilder.add_page is not compatible with the ConfigurationBuilder.router, `add_page` is supported for backwards compatibility but the recommended API going forward is using `config.router` directly.'
            )

        try:
            eng_logger.info('Registering template')

            # Add the default templates
            if config.template == 'default':
                eng_logger.info('Registering template "default"')
                config.router = convert_template_to_router(default_template(config))
            elif config.template == 'blank':
                eng_logger.info('Registering template "blank"')
                config.router = convert_template_to_router(blank_template(config))
            elif config.template == 'top':
                eng_logger.info('Registering template "top"')
                config.router = convert_template_to_router(top_template(config))
            elif config.template == 'top-menu':
                eng_logger.info('Registering template "top-menu"')
                config.router = convert_template_to_router(top_menu_template(config))
            else:
                # Loop over user defined templates and add to the registry
                for name, renderer in config.template_renderers.items():
                    if name == config.template:
                        eng_logger.info(f'Registering custom template "{name}"')
                        config.router = convert_template_to_router(renderer(config))
                        break
                else:
                    raise ValueError(f'Unknown template renderer: {config.template}')
        except Exception as e:
            traceback.print_exc()
            dev_logger.error(
                'Something went wrong when building application template, there is most likely an issue in the application logic',
                e,
            )
            sys.exit(1)

    # Generate a new build_cache
    try:
        build_cache = BuildCache.from_config(config)
        build_diff = build_cache.get_diff()

        # Only build if there's pages to build, otherwise assume Dara is only used for API
        if len(config.router.children) > 0:
            dev_logger.debug(
                'Building JS...',
                extra={
                    'New build cache': build_cache.model_dump(),
                    'Difference from last cache': build_diff.model_dump(),
                },
            )
            rebuild_js(build_cache, build_diff)
    except Exception as e:
        traceback.print_exc()
        dev_logger.error('Error building JS', error=e)
        sys.exit(1)

    # Root routes

    @app.get('/status')
    async def status():
        """
        Used by liveness probes to check application responds to HTTP requests
        """
        return {'status': 'ok'}

    # Start the compatibility metrics server in a daemon thread
    if settings.prometheus_metrics_enabled and os.environ.get('DARA_TEST_FLAG', None) is None:
        start_http_server(settings.dara_metrics_port, registry=DARA_METRICS_REGISTRY)

    # Start profiling server in a daemon thread if explicitly enabled (only works on linux)
    if os.environ.get('DARA_PYPPROF_PORT', None) is not None:
        profiling_port = int(os.environ.get('DARA_PYPPROF_PORT', '10001'))
        dev_logger.warning('Starting cpu/memory profiling server', extra={'port': profiling_port})

        from pypprof.net_http import start_pprof_server  # pyright: ignore[reportMissingImports]

        start_pprof_server(port=profiling_port)

    # Serve statics, only if we have any pages defined
    if len(config.router.children) > 0:
        app.mount('/static', CacheStaticFiles(directory=config.static_files_dir), name='static')

    # Mount Routers
    app.include_router(auth_router, prefix='/api/auth')
    app.include_router(core_api_router, prefix='/api/core')

    if len(config.router.children) > 0:
        BASE_DIR = Path(__file__).parent
        jinja_templates = Jinja2Templates(directory=str(Path(BASE_DIR, 'jinja')))
        jinja_templates.env.globals['vite_hmr_client'] = fastapi_vite_dara.vite_hmr_client
        jinja_templates.env.globals['vite_asset'] = fastapi_vite_dara.vite_asset
        jinja_templates.env.globals['static_url'] = fastapi_vite_dara.config.settings.static_url
        jinja_templates.env.globals['base_url'] = os.getenv('DARA_BASE_URL', '')
        jinja_templates.env.globals['entry'] = '_entry.tsx'

        # Compile the router, executing all page functions etc
        try:
            config.router.compile()
        except Exception as e:
            traceback.print_exc()
            dev_logger.error('Error compiling router', error=e)
            sys.exit(1)

        dev_logger.info('Registering pages:')
        config.router.print_route_tree(dev_logger.info)

        # Add the page data loader route
        create_loader_route(config, app)

        # Catch-all, must add after adding the last api route
        @app.get('/api/{rest_of_path:path}')
        async def not_found(rest_of_path: str):
            raise HTTPException(status_code=404, detail='API endpoint not found')

        # Prepare static template data
        template_data = {
            'auth_components': config.auth_config.component_config.model_dump(),
            'actions': action_def_registry.get_all().items(),
            # only include JS components
            'components': {
                k: comp.model_dump(exclude={'func'})
                for k, comp in component_registry.get_all().items()
                if isinstance(comp, JsComponentDef)
            },
            'application_name': get_settings().project_name,
            'enable_devtools': config.enable_devtools,
            'live_reload': config.live_reload,
            'theme': config.theme,
            'title': config.title,
            'context_components': config.context_components,
            # For backwards compatibility
            'powered_by_causalens': config.powered_by_causalens,
            'router': config.router,
            'build_mode': build_cache.build_config.mode,
            'build_dev': build_cache.build_config.dev,
        }
        # HTML parsers recognize closing script tags even inside JSON strings. Escape
        # HTML delimiters after serialization so bootstrap data cannot end its element.
        json_template_data = json.dumps(jsonable_encoder(template_data)).translate(
            str.maketrans({'<': r'\u003c', '>': r'\u003e', '&': r'\u0026', '\u2028': r'\u2028', '\u2029': r'\u2029'})
        )

        # For any unmatched route then serve the app to the user if we have any pages to serve
        # (Required for the chosen routing system in the UI)

        context = {
            'dara_data': json_template_data,
            'single_origin': False,
            'theme_bootstrap': theme_bootstrap_script(config.theme),
        }
        template_name = 'index.html'

        # Auto-js mode - serve the built template with UMDs
        if build_cache.build_config.mode == BuildMode.AUTO_JS:
            template_name = 'index_autojs.html'
            context.update(build_autojs_template(build_cache, config))
        else:
            context.update(build_vite_template(build_cache, config))

        expected_dev_server = None
        if build_cache.build_config.dev:
            expected_dev_server = DevServerInfo.from_static_files_dir(
                config.static_files_dir,
                settings=dev_server_settings,
            )

        @app.get('/{full_path:path}', include_in_schema=False, response_class=_TemplateResponse)
        async def serve_app(full_path: str, request: Request):
            if expected_dev_server is not None:
                server = await check_dev_server(
                    expected_dev_server,
                    origin=dev_server_settings.local_origin if dev_server_settings is not None else None,
                )
                if not isinstance(server, DevServerInfoResponse):
                    return jinja_templates.TemplateResponse(
                        request,
                        'dev_server_mismatch.html',
                        context={
                            'mismatch': server,
                            'origin': expected_dev_server.origin,
                        },
                    )

                if server.single_origin:
                    return jinja_templates.TemplateResponse(
                        request, template_name, context={**context, 'single_origin': True, 'static_url': '/static/'}
                    )

            return jinja_templates.TemplateResponse(request, template_name, context=context)

    else:
        # Catch-all, must be at the very end
        @app.get('/api/{rest_of_path:path}')
        async def not_found(rest_of_path: str):
            raise HTTPException(status_code=404, detail='API endpoint not found')

    instrument_fastapi_app(app)
    return app


def start(extra=None):
    """
    The start function reads the Configuration for an application from DARA_CONFIG_PATH env var
    and creates an ASGI instance of FastAPI to serve the app. See the project docs for more
    details

    Note: start takes an extra param in case `uvicorn` passes extra data here. It's not currently used but
    it's necessary to prevent errors such as `start() takes 0 positional arguments but 1 was given` happening
    which prevent real errors from showing up in the console.
    """
    # Set debug logging level based on the environment variable set by CLI
    debug_level = os.environ.get('DARA_DEBUG_LOG_LEVEL', 'NONE')
    if debug_level != 'NONE':
        eng_logger._logger.setLevel(debug_level)

        # In DEBUG mode also enable detailed http logs
        if debug_level == 'DEBUG':
            http_logger._logger.setLevel('DEBUG')
    else:
        # To propertly disable we need to both disable the logger and ensure it doesn't propagate it's log messages
        eng_logger._logger.disabled = True
        eng_logger._logger.propagate = False

    # Set dev logging level based on the environment variable set by CLI
    dev_level = os.environ.get('DARA_DEV_LOG_LEVEL', 'NONE')
    if dev_level != 'NONE':
        dev_logger._logger.setLevel(dev_level)
    else:
        dev_logger._logger.setLevel('INFO')

    # First load the configuration based on the environment variable
    config_path = os.environ.get('DARA_CONFIG_PATH')
    dev_logger.info(f'Loading configuration from {config_path}')

    if config_path is None:
        raise ValueError(
            'Missing config path. Please start the application via the cli or set the DARA_CONFIG_PATH env var'
        )

    if get_settings().cgroup_memory_limit_enabled:
        set_memory_limit()

    config_module, config = import_config(config_path)

    if not isinstance(config, ConfigurationBuilder):
        raise ValueError(f'"config" object in {config_path} is not an instance of ConfigurationBuilder')

    # Enforce SSO at this point - this runs on each reload
    if os.environ.get('DARA_ENFORCE_SSO') == 'TRUE':
        enforce_sso(config)

    config._run_discovery(config_module)

    return _start_application(config=config._to_configuration())
