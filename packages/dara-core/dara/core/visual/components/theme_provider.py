from typing import Literal

from dara.core.definitions import ComponentInstance, JsComponentDef, StyledComponentInstance
from dara.core.interactivity.client_variable import ClientVariable
from dara.core.visual.themes.definitions import ThemeDef

ThemeProviderDef = JsComponentDef(name='ThemeProvider', js_module='@darajs/core', py_module='dara.core')


class ThemeProvider(StyledComponentInstance):
    """
    Apply a theme to a subtree. Set `base` to choose which theme supplies missing colors.

    ```python
    from dara.components import Stack, Text
    from dara.core.visual.components import ThemeProvider
    from dara.core.visual.themes import CurrentTheme, ThemeColors, ThemeDef

    Stack(
        Text('This text uses the app theme'),
        ThemeProvider(
            Text('This text uses the local theme', background=CurrentTheme.surface),
            theme=ThemeDef(colors=ThemeColors(text='#FFB9DF')),
            base='dark',
        ),
    )
    ```
    """

    theme: ThemeDef | ClientVariable | Literal['light', 'dark']
    base: ClientVariable | Literal['light', 'dark'] = 'light'

    def __init__(self, *children: ComponentInstance, **kwargs):
        components = list(children)
        if 'children' not in kwargs:
            kwargs['children'] = components
        super().__init__(**kwargs)
