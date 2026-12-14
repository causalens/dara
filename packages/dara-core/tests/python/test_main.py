import asyncio
import json
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from unittest.mock import AsyncMock, MagicMock, Mock, patch

import pytest
from anyio import create_task_group
from anyio.abc import TaskStatus
from async_asgi_testclient import TestClient as AsyncClient

from dara.core import DerivedVariable, Variable
from dara.core.configuration import Configuration, ConfigurationBuilder
from dara.core.defaults import default_template
from dara.core.definitions import ComponentInstance
from dara.core.http import get
from dara.core.internal.settings import get_settings
from dara.core.internal.websocket import WebsocketManager
from dara.core.js_tooling.dev_server import DevServerInfoResponse, UnidentifiedDevServerMismatch
from dara.core.main import _start_application
from dara.core.metrics import DARA_METRICS_REGISTRY
from dara.core.router import LayoutRoute, Outlet
from dara.core.visual.components.router_content import RouterContent
from dara.core.visual.components.sidebar_frame import SideBarFrame

from tests.python.utils import (
    _async_ws_connect,
    _get_auth_headers,
    _get_template,
    create_app,
)

pytestmark = pytest.mark.anyio


@pytest.fixture(autouse=True)
def clear_settings_cache():
    """Reload environment-backed settings for each application test."""
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


class LocalJsComponent(ComponentInstance):
    pass


class DaraDataParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_dara_data = False
        self.dara_data = None

    def handle_starttag(self, tag, attrs):
        if tag == 'script':
            for attr in attrs:
                if attr[0] == 'id' and attr[1] == '__DARA_DATA__':
                    self.in_dara_data = True

    def handle_endtag(self, tag):
        self.in_dara_data = False

    def handle_data(self, data):
        if self.in_dara_data:
            self.dara_data = json.loads(data)


# Create a config to test with
@pytest.fixture
def config():
    builder: ConfigurationBuilder = ConfigurationBuilder()
    builder.add_component(component=LocalJsComponent, local=True)
    builder.add_page(name='Js Test', content=LocalJsComponent(), icon='Hdd')
    yield create_app(builder)


class MockComponent(ComponentInstance):
    text: str | Variable | DerivedVariable

    def __init__(self, text: str | Variable | DerivedVariable):
        super().__init__(text=text, uid='uid')


async def test_validates_configuration(config: Configuration):
    """Check that it only accepts valid configuration objects"""

    # Check this does not throw
    _start_application(config)

    # Check that these do
    with pytest.raises(ValueError):
        _start_application({})

    with pytest.raises(ValueError):
        _start_application(ConfigurationBuilder())

    with pytest.raises(ValueError):
        _start_application(1)


def test_application_constructs_without_event_loop(monkeypatch: pytest.MonkeyPatch):
    """Build the app synchronously and configure its executor only on the serving loop."""
    monkeypatch.setenv('DARA_NUM_COMPONENT_THREADS', '3')

    def serve_application():
        # A new thread has no current event loop on any supported Python version.
        with patch('dara.core.main.ThreadPoolExecutor', wraps=ThreadPoolExecutor) as executor:
            app = _start_application(create_app(ConfigurationBuilder()))
            executor.assert_not_called()

            async def serve():
                async with AsyncClient(app):
                    assert await asyncio.get_running_loop().run_in_executor(None, lambda: 42) == 42
                    executor.assert_called_once_with(max_workers=3)

            asyncio.run(serve())

    with ThreadPoolExecutor(max_workers=1) as pool:
        pool.submit(serve_application).result()


async def test_metrics_server_uses_dara_registry(monkeypatch: pytest.MonkeyPatch):
    """The built-in metrics server only exposes collectors owned by Dara."""
    monkeypatch.delenv('DARA_DISABLE_METRICS', raising=False)
    monkeypatch.delenv('DARA_TEST_FLAG', raising=False)
    monkeypatch.setenv('DARA_OTEL_ENABLED', 'FALSE')
    monkeypatch.setenv('DARA_METRICS_PORT', '12345')

    builder = ConfigurationBuilder()
    config = create_app(builder)

    with (
        patch('dara.core.main.initialize_process_telemetry'),
        patch('dara.core.main.instrument_fastapi_app'),
        patch('dara.core.main.start_http_server') as start_http_server,
    ):
        _start_application(config)

    start_http_server.assert_called_once_with(12345, registry=DARA_METRICS_REGISTRY)


async def test_prometheus_endpoint_keeps_port_10000_by_default(monkeypatch: pytest.MonkeyPatch):
    """Prometheus migrations do not require changing the existing scrape target."""
    monkeypatch.delenv('DARA_DISABLE_METRICS', raising=False)
    monkeypatch.delenv('DARA_METRICS_PORT', raising=False)
    monkeypatch.delenv('DARA_TEST_FLAG', raising=False)
    monkeypatch.setenv('DARA_OTEL_ENABLED', 'FALSE')

    builder = ConfigurationBuilder()
    config = create_app(builder)

    with (
        patch('dara.core.main.initialize_process_telemetry'),
        patch('dara.core.main.instrument_fastapi_app'),
        patch('dara.core.main.start_http_server') as start_http_server,
    ):
        _start_application(config)

    start_http_server.assert_called_once_with(10000, registry=DARA_METRICS_REGISTRY)


async def test_otel_enabled_keeps_prometheus_server(monkeypatch: pytest.MonkeyPatch):
    """Enabling OTEL does not silently remove the existing Prometheus endpoint."""
    monkeypatch.delenv('DARA_DISABLE_METRICS', raising=False)
    monkeypatch.delenv('DARA_TEST_FLAG', raising=False)
    monkeypatch.setenv('DARA_OTEL_ENABLED', 'TRUE')

    builder = ConfigurationBuilder()
    config = create_app(builder)

    with (
        patch('dara.core.main.initialize_process_telemetry'),
        patch('dara.core.main.instrument_fastapi_app'),
        patch('dara.core.main.start_http_server') as start_http_server,
    ):
        _start_application(config)

    start_http_server.assert_called_once_with(10000, registry=DARA_METRICS_REGISTRY)


async def test_fastapi_is_instrumented_only_after_application_construction():
    """A construction failure must not leave a partially built FastAPI app instrumented."""
    config = create_app(ConfigurationBuilder())

    with (
        patch('dara.core.main.initialize_process_telemetry') as initialize_process_telemetry,
        patch('dara.core.main.instrument_fastapi_app') as instrument_fastapi_app,
        patch('dara.core.main.BuildCache.from_config', side_effect=RuntimeError('build failed')),
        pytest.raises(SystemExit),
    ):
        _start_application(config)

    initialize_process_telemetry.assert_called_once_with('application')
    instrument_fastapi_app.assert_not_called()


def assert_dict_subset(haystack: dict, needle: dict):
    """
    Assert that the haystack dict contains all the keys and values of the needle dict
    """
    for key, value in needle.items():
        assert haystack[key] == value


async def _check_dara_data(client: AsyncClient):
    response = await client.get('/')
    assert response.status_code == 200
    assert response.headers['content-type'] == 'text/html; charset=utf-8'

    parser = DaraDataParser()
    parser.feed(response.text)
    assert parser.dara_data is not None

    # Check main app config
    assert_dict_subset(
        parser.dara_data,
        {
            'live_reload': False,
            'enable_devtools': False,
            'powered_by_causalens': False,
            'context_components': [],
            'theme': {
                'main': 'light',
                'base': None,
            },
            'title': 'decisionApp',
            'application_name': 'dara.core',
        },
    )

    # Check the custom component appears in components
    assert_dict_subset(
        parser.dara_data['components'],
        {
            'LocalJsComponent': {
                'js_component': None,
                'js_module': None,
                'py_module': 'LOCAL',
                'name': 'LocalJsComponent',
                'type': 'js',
            }
        },
    )


async def test_dara_data_autojs(monkeypatch: pytest.MonkeyPatch, config: Configuration):
    """
    Check that the HTML includes the correct embedded dara data for both autojs index
    """
    with monkeypatch.context() as m:
        m.setenv('DARA_DOCKER_MODE', 'TRUE')
        m.delenv('DARA_DOCKER_MODE')

        # skip rebuild_js
        with patch('dara.core.main.rebuild_js'):
            app = _start_application(config)

            async with AsyncClient(app) as client:
                await _check_dara_data(client)


async def test_dara_data_properjs(monkeypatch: pytest.MonkeyPatch, config: Configuration):
    """
    Check that the HTML includes the correct embedded dara data for properjs index
    """
    with monkeypatch.context() as m:
        m.setenv('DARA_DOCKER_MODE', 'TRUE')

        # skip rebuild_js
        with patch('dara.core.main.rebuild_js'):
            app = _start_application(config)

            # Patch the fastapi_vite vite loader, we don't really care about it
            # and otherwise they require e.g. a valid manifest.json file
            from fastapi_vite_dara.loader import ViteLoader

            mock_vite_loader = Mock()
            mock_vite_loader.generate_vite_ws_client = Mock(return_value='ws_client')
            mock_vite_loader.generate_vite_asset = Mock(return_value='asset')
            mock_vite_loader.generate_vite_react_hmr = Mock(return_value='hmr')

            with patch.object(ViteLoader, '__new__', return_value=mock_vite_loader):
                async with AsyncClient(app) as client:
                    await _check_dara_data(client)


@pytest.mark.parametrize('deploy', [False, True])
async def test_bootstrap_data_cannot_escape_script(
    config: Configuration, monkeypatch: pytest.MonkeyPatch, deploy: bool
):
    """Untrusted bootstrap strings survive HTML parsing without creating executable markup."""
    from fastapi_vite_dara.loader import ViteLoader

    value = '</ScRiPt><script id="injected">alert(1)</script><!-- & > \u2028\u2029'
    config.title = value
    if deploy:
        monkeypatch.setenv('DARA_DOCKER_MODE', 'TRUE')
    else:
        monkeypatch.delenv('DARA_DOCKER_MODE', raising=False)

    loader = Mock()
    loader.generate_vite_ws_client.return_value = ''
    loader.generate_vite_asset.return_value = ''
    loader.generate_vite_react_hmr.return_value = ''
    with patch('dara.core.main.rebuild_js'), patch.object(ViteLoader, '__new__', return_value=loader):
        async with AsyncClient(_start_application(config)) as client:
            response = await client.get('/')

    assert response.status_code == 200
    parser = DaraDataParser()
    parser.feed(response.text)
    assert parser.dara_data['title'] == value
    assert '<script id="injected">' not in response.text
    script = response.text.split('id="__DARA_DATA__"', 1)[1].split('>', 1)[1].split('</script>', 1)[0]
    assert not any(char in script for char in '<>&\u2028\u2029')


async def test_dev_server_handshake_renders_one_mismatch_page(
    monkeypatch: pytest.MonkeyPatch,
    config: Configuration,
):
    """HMR mode should render Dara's unified mismatch page before loading Vite assets."""
    monkeypatch.setenv('DARA_HMR_MODE', 'TRUE')
    monkeypatch.setenv('VITE_HOT_RELOAD', 'TRUE')
    monkeypatch.delenv('DARA_PRODUCTION_MODE', raising=False)
    monkeypatch.delenv('DARA_DOCKER_MODE', raising=False)

    async def report_mismatch(expected, **_kwargs):
        return UnidentifiedDevServerMismatch(expected=expected)

    with (
        patch('dara.core.main.rebuild_js'),
        patch('dara.core.main.check_dev_server', new=AsyncMock(side_effect=report_mismatch)) as check,
    ):
        app = _start_application(config)

        async with AsyncClient(app) as client:
            response = await client.get('/')

    assert response.status_code == 200
    assert 'Development server mismatch' in response.text
    assert '<code>dara dev</code>' in response.text
    assert 'This page retries automatically' in response.text
    check.assert_awaited_once()


async def test_dev_server_handshake_is_skipped_in_autojs(
    monkeypatch: pytest.MonkeyPatch,
    config: Configuration,
):
    """The UMD mode should not contact or render development server machinery."""
    monkeypatch.delenv('DARA_HMR_MODE', raising=False)
    monkeypatch.delenv('DARA_PRODUCTION_MODE', raising=False)
    monkeypatch.delenv('DARA_DOCKER_MODE', raising=False)

    with (
        patch('dara.core.main.rebuild_js'),
        patch('dara.core.main.check_dev_server', new=AsyncMock()) as check,
    ):
        app = _start_application(config)

        async with AsyncClient(app) as client:
            response = await client.get('/')

    assert response.status_code == 200
    assert 'Development server mismatch' not in response.text
    check.assert_not_awaited()


@pytest.mark.parametrize('single_origin', [False, True])
async def test_proxy_hmr_asset_urls_and_local_handshake(
    monkeypatch: pytest.MonkeyPatch, config: Configuration, single_origin: bool
):
    """The verified server determines whether HMR URLs need a separate origin."""
    import fastapi_vite_dara.config
    from fastapi_vite_dara.loader import ViteLoader

    monkeypatch.setenv('DARA_HMR_MODE', 'TRUE')
    monkeypatch.setenv('VITE_SERVER_ORIGIN', 'https://vite.feature.example.test:7777')
    monkeypatch.setenv('VITE_SERVER_PORT', '3100')
    monkeypatch.setenv('VITE_SERVER_BIND_HOST', '127.0.0.1')
    monkeypatch.delenv('DARA_PRODUCTION_MODE', raising=False)
    monkeypatch.delenv('DARA_DOCKER_MODE', raising=False)
    monkeypatch.setattr(fastapi_vite_dara.config.settings, 'hot_reload', True)
    monkeypatch.setattr(fastapi_vite_dara.config.settings, 'is_react', True)
    monkeypatch.setattr(fastapi_vite_dara.config.settings, 'static_url', '/static/')
    monkeypatch.setattr(ViteLoader, 'instance', None)

    with (
        patch('dara.core.main.rebuild_js'),
        patch(
            'dara.core.main.check_dev_server',
            new=AsyncMock(return_value=DevServerInfoResponse(info='verified', single_origin=single_origin)),
        ) as check,
    ):
        app = _start_application(config)
        async with AsyncClient(app) as client:
            response = await client.get('/')

    assert response.status_code == 200
    origin = '' if single_origin else 'https://vite.feature.example.test:7777'
    assert f'static_url: "{origin}/static/"' in response.text
    for asset in ('@vite/client', '@react-refresh', '_entry.tsx', 'favicon.ico'):
        assert f'"{origin}/static/{asset}"' in response.text or f"'{origin}/static/{asset}'" in response.text
    assert response.text.count('injectIntoGlobalHook(window)') == 1
    if single_origin:
        assert '<script type="module" src="/static/_entry.tsx">' in response.text
        assert 'vite.feature.example.test' not in response.text
    assert 'http://localhost:3100' not in response.text
    assert check.call_args.kwargs['origin'] == 'http://127.0.0.1:3100'
    assert check.call_args.args[0].origin == 'https://vite.feature.example.test:7777'


async def test_dev_server_handshake_is_skipped_in_production(
    monkeypatch: pytest.MonkeyPatch,
    config: Configuration,
):
    """A production Vite build should not contact or render development server machinery."""
    monkeypatch.delenv('DARA_HMR_MODE', raising=False)
    monkeypatch.setenv('DARA_PRODUCTION_MODE', 'TRUE')
    monkeypatch.delenv('DARA_DOCKER_MODE', raising=False)

    from fastapi_vite_dara.loader import ViteLoader

    mock_vite_loader = Mock()
    mock_vite_loader.generate_vite_ws_client = Mock(return_value='')
    mock_vite_loader.generate_vite_asset = Mock(return_value='asset')
    mock_vite_loader.generate_vite_react_hmr = Mock(return_value='')

    with (
        patch('dara.core.main.rebuild_js'),
        patch('dara.core.main.check_dev_server', new=AsyncMock()) as check,
        patch.object(ViteLoader, '__new__', return_value=mock_vite_loader),
    ):
        app = _start_application(config)

        async with AsyncClient(app) as client:
            response = await client.get('/')

    assert response.status_code == 200
    assert 'Development server mismatch' not in response.text
    check.assert_not_awaited()


@patch('dara.core.definitions.uuid.uuid4', return_value='uid')
async def test_route_compatibility(_uid, config: Configuration):
    """Check the route returns the serialized template for that page when using the old template API"""

    app = _start_application(config)

    # Router will be created after starting the app from the old template API
    compat_router = config.router
    assert compat_router is not None

    # One navigable route should be created
    routes = compat_router.get_navigable_routes()
    assert len(routes) == 1
    assert routes[0]['id'] == 'js-test'
    assert routes[0]['path'] == '/js-test'

    root_layout = compat_router.children[0]
    assert isinstance(root_layout, LayoutRoute)
    root_layout_data = root_layout.route_data
    root_layout_content = root_layout_data.content
    assert root_layout_content is not None

    async with AsyncClient(app) as client:
        default_layout = default_template(config).layout
        assert isinstance(default_layout, SideBarFrame)
        default_content = default_layout.content
        assert isinstance(default_content, RouterContent)
        page_content = default_content.routes[0].content

        # Check layout template is the correct SideBarFrame
        response, status = await _get_template(client, page_id=root_layout.get_identifier())
        assert response['template'] == root_layout_content.model_dump()
        assert isinstance(root_layout_content, SideBarFrame)
        assert isinstance(root_layout_content.content, Outlet)  # router content replaced with Outlet

        # Check individual page content matches
        response, status = await _get_template(client, page_id=routes[0]['id'])
        assert response['template'] == page_content.model_dump()

        # Check that it raises an error if the template is not found
        response, status = await _get_template(client, 'broken', response_ok=False)
        assert status == 404


async def test_component_registers_route():
    """Check that registering a component implicitly registers dependant routes"""
    builder = ConfigurationBuilder()

    @get('endpoint')
    def handler():
        return 'ok'

    class ComponentWithRoute(ComponentInstance):
        required_routes = [handler]

    builder.add_component(ComponentWithRoute, local=True)

    config = create_app(builder)
    app = _start_application(config)

    async with AsyncClient(app) as client:
        response = await client.get('/api/endpoint', headers=await _get_auth_headers())
        assert response.status_code == 200
        assert response.json() == 'ok'


async def test_api_404s():
    """Test that a 404 is returned correctly for missing api calls"""
    builder = ConfigurationBuilder()
    config = create_app(builder)

    app = _start_application(config)

    async with AsyncClient(app) as client:
        res = await client.get('/api/core/bad/url')
        assert res.status_code == 404


@patch('dara.core.internal.websocket.uuid.uuid4', return_value='uid')
async def test_websocket_connection(uid):
    """Test the websocket connection can be made and ping/pong works"""
    builder = ConfigurationBuilder()
    config = create_app(builder)

    app = _start_application(config)

    async with AsyncClient(app) as client, _async_ws_connect(client) as websocket:
        # Check that the init method is sent correctly
        data = await websocket.receive_json()
        assert data == {'message': {'channel': 'uid'}, 'type': 'init'}

        # Check that a ping message is replied to with a pong
        await websocket.send_json({'type': 'ping'})
        data = await websocket.receive_json()
        assert data == {'message': None, 'type': 'pong'}


@patch('dara.core.internal.websocket.uuid.uuid4', return_value='uid')
async def test_app_to_socket_send(uid):
    """Test that the ws manager and socket work for sending messages to a channel"""
    builder = ConfigurationBuilder()
    config = create_app(builder)

    async def send():
        from dara.core.internal.registries import utils_registry

        ws_mgr: WebsocketManager = utils_registry.get('WebsocketManager')
        await ws_mgr.send_message('uid', {'test': 'msg'})

    app = _start_application(config)
    async with AsyncClient(app) as client, _async_ws_connect(client) as websocket:
        # Receive the init message
        await websocket.receive_json()

        await send()
        data = await websocket.receive_json()
        assert data == {'message': {'test': 'msg'}, 'type': 'message'}


@patch('dara.core.internal.websocket.uuid.uuid4', return_value='uid')
async def test_socket_to_app_send(uid):
    """Test that a response message on the socket gets pushed to the ws manager"""
    builder = ConfigurationBuilder()
    config = create_app(builder)

    app = _start_application(config)

    async with AsyncClient(app) as client, _async_ws_connect(client) as websocket:
        # Receive the init message
        await websocket.receive_json()

        async with create_task_group() as tg:

            async def send_msg(*args, **kwargs):
                """
                Receive a message from the server and send a response
                """
                server_msg = await websocket.receive_json()
                await websocket.send_json(
                    {'channel': server_msg.get('message').get('__rchan'), 'message': 'test_msg', 'type': 'message'}
                )

            async def check_msg(*args, task_status: TaskStatus):
                """
                Send a message to the client and assert the response is what's expected
                """
                from dara.core.internal.registries import utils_registry

                ws_mgr: WebsocketManager = utils_registry.get('WebsocketManager')
                task_status.started()
                data = await ws_mgr.send_and_wait('uid', {'test': 'msg'})
                assert data == 'test_msg'

            await tg.start(check_msg)
            tg.start_soon(send_msg)


async def test_add_custom_middlewares():
    """Test that custom middlewares can be added to the app"""
    side_effect = 0

    # test that a callable can be added as a middleware
    class CustomMiddleware:
        """test middleware"""

        def __init__(self, app):
            self.app = app

        async def __call__(self, scope, receive, send):
            nonlocal side_effect
            side_effect = 1
            return await self.app(scope, receive, send)

    builder = ConfigurationBuilder()
    builder.add_middleware(CustomMiddleware)
    config = create_app(builder)

    app = _start_application(config)

    async with AsyncClient(app) as client:
        await client.get('/api/core/config', headers=await _get_auth_headers())
        assert side_effect == 1

    # Test that a function can be added as a middleware
    async def middleware(request, call_next):
        nonlocal side_effect
        side_effect = 2
        return await call_next(request)

    builder = ConfigurationBuilder()
    builder.add_middleware(middleware)
    config = create_app(builder)

    app = _start_application(config)

    async with AsyncClient(app) as client:
        await client.get('/api/core/config', headers=await _get_auth_headers())
        assert side_effect == 2


async def test_startup_function(config: Configuration):
    """Check the components route returns the dict of components"""

    # Define a mock function to be run on startup
    mock_startup = MagicMock(return_value=True)

    config.startup_functions.append(mock_startup)

    # Start the app and fetch config to make sure everything is executed
    app = _start_application(config)
    async with AsyncClient(app) as client:
        await client.get('/api/core/config', headers=await _get_auth_headers())

    mock_startup.assert_called_once()


async def test_async_startup_function(config: Configuration):
    """Check the components route returns the dict of components"""
    a = 1

    async def side_effect():
        nonlocal a
        await asyncio.sleep(0.1)
        a = 2

    # Define a mock function to be run on startup
    mock_startup = AsyncMock(side_effect=side_effect)

    config.startup_functions.append(mock_startup)

    # Start the app and fetch config to make sure everything is executed
    app = _start_application(config)
    async with AsyncClient(app) as client:
        await client.get('/api/core/config', headers=await _get_auth_headers())

    mock_startup.assert_called_once()
    assert a == 2


async def test_startup_cleanup_function(config: Configuration):
    """Check that cleanup functions returned by startup functions are called on shutdown"""
    cleanup_mock = MagicMock()

    def startup_with_cleanup():
        return cleanup_mock

    config.startup_functions.append(startup_with_cleanup)

    app = _start_application(config)
    async with AsyncClient(app) as client:
        await client.get('/api/core/config', headers=await _get_auth_headers())
        # Cleanup should not have been called yet (app is still running)
        cleanup_mock.assert_not_called()

    # After exiting the client context, the app lifespan ends and cleanup runs
    cleanup_mock.assert_called_once()


async def test_async_startup_cleanup_function(config: Configuration):
    """Check that async cleanup functions returned by async startup functions are called on shutdown"""
    cleaned_up = False

    async def async_cleanup():
        nonlocal cleaned_up
        cleaned_up = True

    async def startup_with_async_cleanup():
        return async_cleanup

    config.startup_functions.append(startup_with_async_cleanup)

    app = _start_application(config)
    async with AsyncClient(app) as client:
        await client.get('/api/core/config', headers=await _get_auth_headers())
        assert not cleaned_up

    assert cleaned_up


async def test_startup_cleanup_reverse_order(config: Configuration):
    """Check that cleanup functions are called in reverse order (LIFO)"""
    call_order: list[str] = []

    def startup_first():
        return lambda: call_order.append('first')

    def startup_second():
        return lambda: call_order.append('second')

    config.startup_functions.extend([startup_first, startup_second])

    app = _start_application(config)
    async with AsyncClient(app) as client:
        await client.get('/api/core/config', headers=await _get_auth_headers())

    assert call_order == ['second', 'first']


async def test_startup_cleanup_error_isolation(config: Configuration):
    """Check that one cleanup function failing does not prevent others from running"""
    call_order: list[str] = []

    def startup_first():
        return lambda: call_order.append('first')

    def startup_failing():
        def failing_cleanup():
            raise RuntimeError('cleanup error')

        return failing_cleanup

    def startup_third():
        return lambda: call_order.append('third')

    config.startup_functions.extend([startup_first, startup_failing, startup_third])

    app = _start_application(config)
    async with AsyncClient(app) as client:
        await client.get('/api/core/config', headers=await _get_auth_headers())

    # Reverse order: third, failing (error swallowed), first
    assert call_order == ['third', 'first']


async def test_startup_no_cleanup_when_none_returned(config: Configuration):
    """Check that startup functions returning None do not cause issues"""
    mock_startup = MagicMock(return_value=None)

    config.startup_functions.append(mock_startup)

    app = _start_application(config)
    async with AsyncClient(app) as client:
        await client.get('/api/core/config', headers=await _get_auth_headers())

    mock_startup.assert_called_once()


@pytest.mark.parametrize('with_modes', [False, True])
async def test_theme_bootstrap_script(monkeypatch: pytest.MonkeyPatch, with_modes: bool):
    """
    Apps with light/dark modes get an inline script that applies the viewer's mode before the app
    loads; apps with a single theme are served exactly as before.
    """
    builder = ConfigurationBuilder()
    builder.add_component(component=LocalJsComponent, local=True)
    builder.add_page(name='Js Test', content=LocalJsComponent(), icon='Hdd')
    if with_modes:
        builder.set_theme(mode='system')
    config = create_app(builder)

    with monkeypatch.context() as m:
        m.delenv('DARA_DOCKER_MODE', raising=False)
        with patch('dara.core.main.rebuild_js'):
            app = _start_application(config)
            async with AsyncClient(app) as client:
                response = await client.get('/')

    parser = DaraDataParser()
    parser.feed(response.text)
    assert parser.dara_data is not None

    if with_modes:
        assert set(parser.dara_data['theme']) == {'main', 'light', 'dark'}
        assert parser.dara_data['theme']['main']['__typename'] == 'Variable'
        assert parser.dara_data['theme']['main']['default'] == 'system'
        assert parser.dara_data['theme']['main']['store']['__typename'] == '_ThemeModeStore'
        assert parser.dara_data['theme']['dark']['themeType'] == 'dark'
        assert '"key": "dara-theme-mode"' in response.text
        assert '"defaultMode": "system"' in response.text
    else:
        assert parser.dara_data['theme'] == {'main': 'light', 'base': None}
        assert 'dara-theme-mode' not in response.text
