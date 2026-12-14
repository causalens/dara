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

import os
import pathlib
from collections.abc import Callable
from inspect import isclass, isfunction
from types import ModuleType
from typing import (
    Any,
    TypeVar,
    overload,
)

from fastapi.middleware import Middleware
from pydantic import ConfigDict
from starlette.middleware.base import BaseHTTPMiddleware
from typing_extensions import deprecated

from dara.core.auth.base import BaseAuthConfig
from dara.core.auth.basic import DefaultAuthConfig
from dara.core.auth.session_store import AuthSessionBackendConfig, auto_auth_session_backend
from dara.core.base_definitions import Action, ActionDef
from dara.core.base_definitions import DaraBaseModel as BaseModel
from dara.core.definitions import (
    ApiRoute,
    CallableClassComponent,
    ComponentInstance,
    ComponentInstanceType,
    ComponentTypeAnnotation,
    EndpointConfiguration,
    JsComponentDef,
    Page,
    Template,
)
from dara.core.interactivity.actions import ActionImpl, ResetVariables
from dara.core.interactivity.any_variable import AnyVariable
from dara.core.interactivity.client_variable import ClientVariable
from dara.core.interactivity.plain_variable import Variable
from dara.core.internal.encoder_registry import Encoder
from dara.core.internal.import_discovery import (
    create_action_definition,
    create_component_definition,
    run_discovery,
)
from dara.core.internal.registry_lookup import CustomRegistryLookup
from dara.core.internal.scheduler import ScheduledJob, ScheduledJobFactory
from dara.core.logging import dev_logger
from dara.core.router import Router
from dara.core.visual.components import RawString
from dara.core.visual.themes import BaseTheme, ColorScheme, Dark, Light, ThemeDef, ThemeMode, ThemeModes


class Configuration(BaseModel):
    """Definition of the main framework configuration"""

    auth_config: BaseAuthConfig
    auth_session_backend: AuthSessionBackendConfig
    registry_lookup: CustomRegistryLookup
    actions: list[ActionDef]
    endpoint_configurations: list[EndpointConfiguration]
    components: list[ComponentTypeAnnotation]
    context_components: list[ComponentInstance]
    enable_devtools: bool
    module_dependencies: dict[str, str]
    live_reload: bool
    powered_by_causalens: bool
    router: Router
    pages: dict[str, Page]
    routes: set[ApiRoute]
    scheduled_jobs: list[tuple[ScheduledJob | ScheduledJobFactory, Callable, list[Any] | None]] = []
    startup_functions: list[Callable]
    static_folders: list[str]
    static_files_dir: str
    package_tag_processors: list[Callable[[dict[str, list[str]]], dict[str, list[str]]]]
    template_extra_js: str
    task_module: str | None = None
    template: str
    template_renderers: dict[str, Callable[..., Template]]
    theme: BaseTheme | ThemeModes | str
    title: str
    ws_handlers: dict[str, Callable[[str, Any], Any]]
    encoders: dict[type[Any], Encoder]
    middlewares: list[Middleware]
    model_config = ConfigDict(extra='forbid', arbitrary_types_allowed=True)

    def get_package_map(self) -> dict[str, str]:
        """
        Get a map of python package names to js package names, based on currently
        registered components, actions etc.
        """
        packages = {
            'dara.core': '@darajs/core',
        }

        # Discover py modules with js modules to pull in
        for comp_def in self.components:
            if isinstance(comp_def, JsComponentDef) and comp_def.js_module is not None:
                packages[comp_def.py_module] = comp_def.js_module

        for act_def in self.actions:
            if act_def.js_module is not None:
                packages[act_def.py_module] = act_def.js_module

        # Handle auth components
        for comp in self.auth_config.component_config.model_dump().values():
            packages[comp['py_module']] = comp['js_module']

        # Include explicit modules
        for py_module, js_module in self.module_dependencies.items():
            packages[py_module] = js_module

        return packages


class ConfigurationBuilder:
    """
    The ConfigurationBuilder class lets you build a Configuration object up piece by piece using helper methods that
    aid setup and point users in the right direction.

    :param title: The title of the application as appears in the browser tab
    :param static_files_dir: The directory to serve static files from
    :param task_module: The path to the module to load tasks from
    :param enable_devtools: Whether to enable the devtools in the application
    :param template: The template to use for the sidebar of the application
    """

    auth_config: BaseAuthConfig
    _auth_session_backend: AuthSessionBackendConfig
    registry_lookup: CustomRegistryLookup
    _actions: list[ActionDef]
    _components: list[ComponentTypeAnnotation]
    _module_dependencies: dict[str, str]
    _errors: list[str]
    enable_devtools: bool
    live_reload: bool
    _pages: dict[str, Page]
    _template_renderers: dict[str, Callable[..., Template]]
    _endpoint_configurations: list[EndpointConfiguration]
    _static_folders: list[str]
    _package_tags_processors: list[Callable[[dict[str, list[str]]], dict[str, list[str]]]]
    _template_extra_js: str
    _custom_ws_handlers: dict[str, Callable[[str, Any], Any]]
    _custom_encoders: dict[type[Any], Encoder]
    _middlewares: list[Middleware]
    routes: set[ApiRoute]
    router: Router
    static_files_dir: str
    scheduled_jobs: list[tuple[ScheduledJob | ScheduledJobFactory, Callable, list[Any] | None]] = []
    startup_functions: list[Callable]
    context_components: list[ComponentInstance]
    task_module: str | None
    _template: str
    theme: BaseTheme | ThemeModes
    title: str

    def __init__(self):
        self.auth_config = DefaultAuthConfig()
        self._auth_session_backend = auto_auth_session_backend
        self.registry_lookup = {}
        self._actions = []
        self._components = []
        self._module_dependencies = {}
        self._errors = []
        self.enable_devtools = False
        self.live_reload = False
        self._powered_by_causalens = False
        self._package_tags_processors = []
        self._template_extra_js = ''
        self._pages = {}
        self._template_renderers = {}
        self._endpoint_configurations = []
        self.routes = set()
        self.router = Router()
        self.static_files_dir = os.path.join(pathlib.Path().parent.parent.absolute(), 'dist')
        self._static_folders = []
        self._middlewares = []

        self.scheduled_jobs = []
        self.startup_functions = []
        self.context_components = []
        self.task_module = None
        self._custom_ws_handlers = {}
        self._custom_encoders = {}

        self._template = 'default'
        self.theme = BaseTheme(main='light')
        self.title = 'decisionApp'

    @property
    @deprecated('Use `config.router` instead and set a root layout route.')
    def template(self):
        return self._template

    @template.setter
    @deprecated('Use `config.router` instead and set a root layout route.')
    def template(self, value):
        self._template = value

    @property
    def powered_by_causalens(self):
        return self._powered_by_causalens

    @powered_by_causalens.setter
    @deprecated(
        'Pass `powered_by_causalens=` kwarg to SideBarFrame directly, or use the `dara.core.visual.components.PoweredByCausalens` component'
    )
    def powered_by_causalens(self, value):
        self._powered_by_causalens = value

    @property
    def auth_session_backend(self) -> AuthSessionBackendConfig:
        """
        Backend or factory used to store opaque browser auth sessions.
        """

        return self._auth_session_backend

    @auth_session_backend.setter
    def auth_session_backend(self, backend: AuthSessionBackendConfig):
        self._auth_session_backend = backend

    def add_action(self, action: type[ActionImpl], local: bool = False):
        """
        Register an Action with the application.

        For example the below would explicitly import the UpdateVariable action from dara.core.

        `add_action(UpdateVariable)`

        Note that in most cases explicitly registering a action is not necessary in most cases
        for non-local actionts. Actions are auto-discovered based on imports within your application.

        :param action: ActionImpl-subclass definition
        :param local: whether the action is a local one.
        For local actions js_module is not required, as their location is defined via dara.config.json
        """
        act_def = create_action_definition(action, local)
        self._actions.append(act_def)
        return act_def

    def add_endpoint(self, endpoint: ApiRoute):
        """
        Register an API endpoint in the application
        """
        self.routes.add(endpoint)
        return endpoint

    def add_context_component(self, component: ComponentInstance):
        """
        Add a ContextComponent to the application.

        Context components are rendered recursively in order around the application. E.g.

        ```
        config.add_context_component(Component1)
        config.add_context_component(Component2)

        # Results in
        <Component1>
            <Component2>
                <Page>
            </Component2>
        </Component1>
        ```

        This can be used by packages outside of core to provide global functionality to components on the page
        and hook into other application contexts, e.g. the router.

        :param component: component instance
        """
        self.context_components.append(component)
        self.add_component(component.__class__)

    def add_component(self, component: type[ComponentInstance], local: bool = False):
        """
        Register a Component with the application.

        For example the below would import the Menu component from dara.core.

        `add_component(Menu)`

        Note that in most cases explicitly registering a component is not necessary in most cases
        for non-local components. Components are auto-discovered based on imports within your application.

        :param component: ComponentInstance-subclass definition
        :param local: whether the component is a local one.
        For local components js_module is not required, as their location is defined via dara.config.json
        """
        component_def = create_component_definition(component, local)

        self._components.append(component_def)

        # Add the required route
        for route in component.required_routes:
            self.routes.add(route)

        return component_def

    def add_module_dependency(self, py_module: str, js_module: str):
        """
        Explicitly add a module to the application. This is useful to ensure that a given module's assets are included in the build even
        if no components from it are used explicitly in the application.

        For example, when building a plugin that registers custom JS (e.g. in the form of a context component) that relies on the JS side of `@darajs/components`,
        you could explicitly add the module in your plugin:

        ```python
        def my_plugin(config: ConfigurationBuilder):
            config.add_module('dara.components', '@darajs/components')
        ```
        """
        self._module_dependencies[py_module] = js_module

    def add_configuration(self, config: EndpointConfiguration):
        """
        Register an EndpointConfiguration instance with the application.
        """
        # Check if there is already one of this class
        for conf in self._endpoint_configurations:
            if config.__class__ == conf.__class__:
                dev_logger.warning(
                    f'Endpoint configuration for class {config.__class__.__name__} already exists, replacing previous configuration instance with the new one'
                )
                self._endpoint_configurations.remove(conf)

        self._endpoint_configurations.append(config)
        return config

    def add_static_folder(self, path: str):
        r"""
        Register a static folder, its contents can be then addressed with /static/\{asset\} URLs.

        Its contents will be moved into the local 'static' folder to be served when:
        - running the app locally
        - running the build script
        """
        self._static_folders.append(path)
        return path

    def add_ws_handler(self, kind: str, handler: Callable[[str, Any], Any]):
        """
        Register a custom websocket handler, which will be called when a message of a given kind is received.

        Example:

        ```python
        # Received message
        {
            "type": "custom",
            "message": {
                "kind": "my_custom_kind",
                "data": "some arbitrary data"
            }
        }

        # Handler
        config.add_ws_handler(kind='my_custom_kind', handler=my_custom_handler)

        def my_custom_handler(channel: str, data: Any):
            print(f'Received message on channel {channel} with data {data}')
            return 'some response'

        # Message sent back
        {
            "type": "custom",
            "message": {
                "kind": "my_custom_kind",
                "data": "some response"
            }
        }
        ```
        """
        self._custom_ws_handlers[kind] = handler
        return handler

    EncoderType = TypeVar('EncoderType')

    def add_encoder(
        self, typ: type[EncoderType], serialize: Callable[[EncoderType], Any], deserialize: Callable[[Any], EncoderType]
    ):
        """
        Register a custom encoder, which serialize and deserialize the type

        :param typ: The type of object
        :param serialize: The handler to serialize the object to basic python type
        :param deserialize: The handler to deserialize the object

        Example:
        import numpy
        config.add_encoder(typ=np.array, serialize=lambda x: x.tolist(), deserialize=lambda y: np.array(y))
        """
        encoder = Encoder(serialize=serialize, deserialize=deserialize)
        self._custom_encoders[typ] = encoder
        return encoder

    def add_package_tags_processor(self, processor: Callable[[dict[str, list[str]]], dict[str, list[str]]]):
        """
        Append a package tag processor. This is a function that takes a dictionary of package names to lists of script/link tags included
        when running in the UMD mode.

        All processors are called in order, and the output of each processor is passed to the next one.
        """
        self._package_tags_processors.append(processor)

    @deprecated('Use `config.router.add_page` instead.')
    def add_page(
        self,
        name: str,
        content: ComponentInstanceType | type[CallableClassComponent] | str,
        icon: str | None = None,
        route: str | None = None,
        include_in_menu: bool | None = True,
        reset_vars_on_load: list[AnyVariable] | None = None,
        on_load: Action | None = None,
    ):
        """
        Add a new page to the layout of the platform. Switching between pages relies on the template implementing a
        router for switching between the pages. The default template will do this automatically, but refer to the
        template documentation for more details on this.

        :param name: the name of the page
        :param content: the content for the page
        :param icon: an optional icon for the page, see dara_core.css.get_icon for more detail
        :param route: an optional url for the page, if not provided it's generated based on the page name
        :param include_in_menu: an optional flag for not including the page in the main menu
        :param on_load: optional action to execute upon visiting the page
        """
        # Backwards compatibility - deprecated
        if reset_vars_on_load is None:
            reset_vars_on_load = []
        if reset_vars_on_load is not None and len(reset_vars_on_load) > 0:
            if on_load is not None:
                raise ValueError('reset_vars_on_load and on_load cannot be used together')
            dev_logger.warning('reset_vars_on_load is deprecated, please use on_load instead')
            on_load = ResetVariables(variables=reset_vars_on_load)

        url_safe_name = route if route is not None else name.lower().replace(' ', '-').strip()
        if isinstance(content, str):
            content = RawString(content=content)

        # Type provided
        if isinstance(content, type):
            # This checks if the class implements the protocol correctly, i.e. has a `__call__` instance method
            if not issubclass(content, CallableClassComponent):
                raise ValueError(
                    f'add_page received an invalid class object {content}. Please provide a component, function, callable class or its instance'
                )
            # content is a class type which implements the CallableClassComponent protocol
            content = content()

        page = Page(
            icon=icon,
            content=content,
            name=name,
            url_safe_name=url_safe_name,
            include_in_menu=include_in_menu,
            on_load=on_load,
        )
        self._pages[name] = page
        return page

    @deprecated('Use `config.router.add_layout` and set a root layout route instead.')
    def add_template_renderer(self, name: str, template_renderer: Callable[..., Template]) -> str:
        """
        Add a new template renderer that can be selected by name as part of the configuration. By default calling this
        function will update the template name to match automatically

        :param name: the template name
        :param template_renderer: the ComponentInstance to use for the template
        """
        self._template_renderers[name] = template_renderer
        self.template = name
        return name

    def add_auth(self, auth: BaseAuthConfig):
        self.auth_config = auth

        return auth

    def add_registry_lookup(self, registry_lookup: CustomRegistryLookup):
        """
        Register custom external registry lookup handlers, which will be called when a uid its not in the server registry
        Example:

        ```python
        from dara.core import ConfigurationBuilder
        config = ConfigurationBuilder()

        def get_derived_variable(uid)-> DerivedVariableRegistryEntry:
            # return derived variable

        def get_action(uid)-> Callable:
            # return action

        config.add_registry_lookup(
                    {
                        'DerivedVariable': get_derived_variable,
                        'Action Handler': get_action,
                    }
                )
        """
        self.registry_lookup = registry_lookup

        return registry_lookup

    def add_middleware(self, middleware: type | Callable, **options: Any):
        """
        Add a middleware to the application. The middleware can be a class or a callable.
        """
        if isfunction(middleware):
            constructed_middleware = Middleware(BaseHTTPMiddleware, dispatch=middleware)
            if len(options) > 0:
                dev_logger.warning(f'Options provided for a function middleware {middleware}, but they will be ignored')
        elif isclass(middleware):
            constructed_middleware = Middleware(middleware, **options)  # type: ignore
        else:
            raise ValueError(f'Invalid middleware type: {type(middleware)}')

        self._middlewares.append(constructed_middleware)
        return constructed_middleware

    @overload
    def set_theme(
        self,
        main_theme: ThemeDef | ClientVariable | ColorScheme | None = None,
        base_theme: ColorScheme | None = None,
    ) -> None: ...

    @overload
    def set_theme(
        self,
        *,
        mode: ThemeMode | Variable | None = None,
        light: ThemeDef | None = None,
        dark: ThemeDef | None = None,
    ) -> None: ...

    def set_theme(
        self,
        main_theme: ThemeDef | ClientVariable | ColorScheme | None = None,
        base_theme: ColorScheme | None = None,
        *,
        mode: ThemeMode | Variable | None = None,
        light: ThemeDef | None = None,
        dark: ThemeDef | None = None,
    ) -> None:
        """
        Choose a single app-controlled theme or let the viewer switch themes.

        ```python
        from dara.core import Variable

        config.set_theme('dark')  # Fixed dark theme
        config.set_theme(mode='system')  # Follow the OS until the viewer chooses

        # Share the selection with app actions and supply custom themes
        choice = Variable('light')
        config.set_theme(mode=choice, light=MyLight, dark=MyDark)
        ```

        Use `main_theme` and `base_theme` for a single theme. For switching, use
        `mode`, `light` and `dark`. The browser remembers the viewer's choice across logins.

        :param main_theme: 'light', 'dark', a ThemeDef, or a client variable containing one of these.
        :param base_theme: Fills missing colours in a single custom theme.
        :param mode: 'light', 'dark', 'system', or a plain Variable with one of those initial
            values and no store. A literal creates a Variable for the built-in ThemeSwitch.
            A Variable you pass becomes the saved preference itself: Dara attaches its browser
            store to it, so components and actions using it see the viewer's choice.
            When configuring a pair without a mode, the initial choice is 'light'.
        :param light: Theme for light mode. Missing colours come from Light.
        :param dark: Theme for dark mode. Missing colours come from Dark.
        """
        current = self.theme if isinstance(self.theme, ThemeModes) else None
        if mode is not None or light is not None or dark is not None:
            if main_theme is not None or base_theme is not None:
                raise ValueError('Cannot combine main_theme or base_theme with mode, light or dark.')

            if mode is None:
                selection = current.main if current else Variable('light')
            elif isinstance(mode, str):
                selection = Variable(mode)
            else:
                selection = mode

            self.theme = ThemeModes(
                main=selection,
                light=light if light is not None else (current.light if current else Light),
                dark=dark if dark is not None else (current.dark if current else Dark),
            )
            return

        if current and main_theme is None:
            if base_theme is not None:
                raise ValueError('base_theme requires a single theme. Pass main_theme to leave switchable mode.')
            return

        # A Variable starting at 'system' would silently render light: switching needs `mode`
        initial = main_theme.default if isinstance(main_theme, Variable) else main_theme
        if isinstance(initial, str) and initial not in ('dark', 'light'):
            raise ValueError(
                "main_theme must be 'light' or 'dark' for a fixed theme. Use mode='system' to follow the OS."
            )

        current_base = self.theme if isinstance(self.theme, BaseTheme) else BaseTheme(main='light')
        if isinstance(main_theme, str):
            self.theme = BaseTheme(main=main_theme, base=current_base.base)
            return

        self.theme = BaseTheme(
            main=main_theme if main_theme is not None else current_base.main,
            base=base_theme if base_theme is not None else current_base.base,
        )

    def on_startup(self, startup_function: Callable):
        """
        Adds a function to be run upon startup of a Dara app.

        The startup function can optionally return a cleanup callable. If a cleanup function is returned,
        it will be called during application shutdown in reverse order (last registered cleanup runs first).
        The cleanup function can be sync or async.

        Can be used as a decorator::

            @config.on_startup
            def setup_resource():
                conn = connect_to_db()
                return lambda: conn.close()

        Or called directly::

            config.on_startup(my_startup_function)

        :param startup_function: The function to be run on startup. May return a cleanup callable.
        """
        self.startup_functions.append(startup_function)
        return startup_function

    def scheduler(self, job: ScheduledJob, args: None | list[Any] = None):
        if args is None:
            args = []

        def _wrapper_func(func: Callable):
            self.scheduled_jobs.append((job, func, args))

        return _wrapper_func

    def _run_discovery(self, module: ModuleType | dict):
        """
        Run import discovery in a given module, adding actions and components found to the config

        :param module: module or a dict of global symbols to discover components from
        """
        components, actions = run_discovery(module)

        for comp_type in components:
            # Don't auto register local components - without js_module
            if comp_type.js_module is not None:
                self.add_component(comp_type)

        for act_type in actions:
            # Don't auto register local actions - without js_module
            if act_type.js_module is not None:
                self.add_action(act_type)

    def _to_configuration(self):
        """
        Convert the ConfigurationBuilder to a Configuration class ready for the application to work from.
        """

        if len(self._errors) > 0:
            raise ValueError('This configuration has errors: \n' + '\n'.join(self._errors))

        # Merge selected auth config's configuration
        all_startup_functions = [self.auth_config.startup_hook, *self.startup_functions]
        all_routes = [*self.auth_config.required_routes, *self.routes]

        if isinstance(self.theme, ThemeModes):
            self.theme.bind_store()

        return Configuration(
            actions=self._actions,
            auth_config=self.auth_config,
            auth_session_backend=self._auth_session_backend,
            registry_lookup=self.registry_lookup,
            components=self._components,
            context_components=self.context_components,
            endpoint_configurations=self._endpoint_configurations,
            enable_devtools=self.enable_devtools,
            module_dependencies=self._module_dependencies,
            live_reload=self.live_reload,
            pages=self._pages,
            powered_by_causalens=self.powered_by_causalens,
            package_tag_processors=self._package_tags_processors,
            routes=all_routes,
            router=self.router,
            static_files_dir=self.static_files_dir,
            scheduled_jobs=self.scheduled_jobs,
            startup_functions=all_startup_functions,
            static_folders=self._static_folders,
            task_module=self.task_module,
            template=self.template,
            template_extra_js=self._template_extra_js,
            template_renderers=self._template_renderers,
            theme=self.theme,
            title=self.title,
            ws_handlers=self._custom_ws_handlers,
            encoders=self._custom_encoders,
            middlewares=self._middlewares,
        )
