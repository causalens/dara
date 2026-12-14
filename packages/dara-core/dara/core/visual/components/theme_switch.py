# ComponentInstance resolves the forward references StyledComponentInstance declares
from dara.core.definitions import ComponentInstance, JsComponentDef, StyledComponentInstance  # noqa: F401

ThemeSwitchDef = JsComponentDef(name='ThemeSwitch', js_module='@darajs/core', py_module='dara.core')


class ThemeSwitch(StyledComponentInstance):
    """
    Three-way Light / System / Dark switch for the app's theme mode.

    The choice applies to the whole app, is remembered in the viewer's browser, and
    with 'System' follows their OS setting as it changes. It needs an app with a light
    and a dark theme; with a single theme it renders nothing.

    ```python
    from dara.components import Stack, Text
    from dara.core import ConfigurationBuilder, ThemeSwitch

    config = ConfigurationBuilder()
    config.set_theme(mode='system')

    header = Stack(Text('My app'), ThemeSwitch(), direction='horizontal')
    ```

    `SideBarFrame` and `TopBarFrame` can show one for you with `theme_switch=True`.
    """
