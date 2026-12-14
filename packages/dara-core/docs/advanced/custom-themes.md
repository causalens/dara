---
title: Custom Themes
---

Use `config.set_theme` to choose which themes your app offers. For help picking colors for a particular
component, see [Consistent Styling](../best-practices/consistent-styling.md#choosing-text-and-icon-colors).

## Light and Dark Mode

Dara starts in light mode by default. Use `config.set_theme('dark')` for a fixed dark theme.
To let viewers choose Light, System, or Dark, pass `mode` and add a `ThemeSwitch`.

```python
from dara.core import ConfigurationBuilder, ThemeSwitch

config = ConfigurationBuilder()
config.set_theme(mode='system')
config.router.add_page(path='settings', content=ThemeSwitch())
```

The default mode applies until the viewer picks a mode. In System mode, Dara follows changes to the operating
system's color scheme. The browser remembers the choice across logins and shares it across tabs.

Dara sets `color-scheme` and `data-theme` on `<html>` for fixed and switchable themes. With switching enabled,
the browser applies the scheme before the first paint, including on the loading and login screens.
Inside a nested `ThemeProvider`, adaptive CSS colors follow that provider's scheme.

To put the switch in the navigation, set `theme_switch=True` on your `SideBarFrame` or `TopBarFrame`.
`ThemeSwitch` renders nothing in an app with a single theme. Custom JavaScript components can read or change the mode with
`useThemeMode()` from `@darajs/core`.

With `theme_switch=True`, `TopBarFrame` keeps the menu, Dara credit, switch and Logout in one row. The menu scrolls
horizontally when space is tight. If viewers routinely need to scroll to find a page, group related routes or use
`SideBarFrame` for a longer menu.

### Sharing the mode with app actions

The switch reads and writes a Dara `Variable`. With `mode='system'`, Dara creates that variable for you.
Pass your own variable to let other components or actions read and change the selection.

```python
from dara.components import Button, Stack, Text
from dara.core import ConfigurationBuilder, ThemeSwitch, Variable

config = ConfigurationBuilder()
mode = Variable('light')
config.set_theme(mode=mode)

config.router.add_page(
    path='settings',
    content=Stack(
        ThemeSwitch(),
        Text(mode),
        Button('Follow system', onclick=mode.update('system')),
    ),
)
```

The variable holds the viewer's choice. If the OS changes from light to dark while System is selected,
the page switches to dark and `Text(mode)` still shows `system`. Use a plain variable without a store.
When Dara builds the app, it attaches the browser preference store to that variable. The initial value
applies when the browser has no saved choice.

Use `mode` for all three switchable choices, including `mode=Variable('system')`.
Use `main_theme` for a single theme that the app controls. For example, `main_theme=Variable('dark')`
ignores saved preferences. You cannot combine `main_theme` or `base_theme` with `mode`, `light`, or `dark`.

## Writing Your Own Theme

A `ThemeDef` can override individual colors, fonts, and shadows. For a fixed theme, pass it as `main_theme`
and choose a `base_theme` to supply the remaining values.

```python
from dara.core import ConfigurationBuilder
from dara.core.visual.themes import ThemeColors, ThemeDef, ThemeFont, ThemeShadows

purple_light = ThemeDef(
    colors=ThemeColors(
        primary='#914470',
        primaryHover='#782B57',
        primaryDown='#5E113D',
        primaryText='#782B57',
        primaryForeground='#FFFFFF',
    ),
    font=ThemeFont(size='16px'),
    shadow=ThemeShadows(light='2px 2px 4px 0 #36486711'),
)

config = ConfigurationBuilder()
config.set_theme(main_theme=purple_light, base_theme='light')
```

To let viewers switch themes, pair `purple_light` with a dark theme. You can also supply just one side.
Dara fills in missing values from the corresponding built-in theme. If you omit `mode` when configuring a pair,
the initial mode is light.

```python
from dara.core.visual.themes import AdaptiveTheme

purple_dark = ThemeDef(
    colors=ThemeColors(
        primary='#914470',
        primaryHover='#782B57',
        primaryDown='#5E113D',
        primaryText='#FFB9DF',
        primaryForeground='#FFFFFF',
    ),
    themeType='dark',
)
config.set_theme(mode='system', light=purple_light, dark=purple_dark)
purple = AdaptiveTheme.from_themes(purple_light, purple_dark)
```

Dara components use the configured pair automatically. For [styles written in Python](./styling-components.md#passing-custom-css),
use `purple.colors` and `purple.surface` from the same pair. `CurrentTheme` always uses Dara's built-in palettes.

For a single partial theme, `themeType` controls the color scheme. Missing colors come from `Light` unless
you specify a base. To inherit dark colors, use `base_theme='dark'` with `config.set_theme()` and
`Palette.from_theme()`, or `base='dark'` on a nested `ThemeProvider`.

### Color fallbacks

Explicit values take priority. To preserve the appearance of existing custom themes, Dara also uses these
fallbacks before filling gaps from the base theme.

- Changing `primary`, `secondary`, `error`, `success`, or `warning` supplies the matching `Text` color if omitted.
- Changing `grey4` supplies `mutedText` if omitted.
- A custom `blue1` supplies missing `Foreground` colors in light mode.
- In dark mode, overriding the `secondary` fill defaults its label to `blue1` for compatibility with older light
  fills. For a dark custom fill, set a light `secondaryForeground` and `secondaryText` explicitly.

## Updating a theme at runtime

If the app needs to change the theme definition itself, pass a `Variable` containing a `ThemeDef`.
For example, the following page lets the viewer set the app's font size.

```python
from dara.components import Button, Stack
from dara.core import ConfigurationBuilder, Variable
from dara.core.visual.themes import ThemeDef, ThemeFont

config = ConfigurationBuilder()
theme = Variable(ThemeDef(font=ThemeFont(size='16px')))
config.set_theme(main_theme=theme)

large = ThemeDef(font=ThemeFont(size='20px'))
config.router.add_page(
    path='theme',
    content=Stack(
        Button('Large text', onclick=theme.update(large)),
        Button('Default size', onclick=theme.reset()),
    ),
)
```
