---
title: Custom Themes
---

## Writing Your Own Theme

To create your own theme you will need to create a new `dara.core.visual.themes.definitions.ThemeDef` variable. `ThemeDef` can be imported from `dara.core.visual.themes.definitions`.

You can use a custom theme either by providing all of the theme fields, or alternatively you can define a base theme which will be used for any
fields that you do not wish to provide. Example usage:

```python
from dara.core.visual.themes.definitions import ThemeColors, ThemeDef
from dara.core import ConfigurationBuilder

config = ConfigurationBuilder()
config.set_theme(main_theme=ThemeDef(colors=ThemeColors(secondary='blue')), base_theme='dark')
```

If you want to change all of the colors in the theme you can use the following example:

```python
from dara.core import ConfigurationBuilder

from dara.core.visual.themes.definitions import ThemeColors, ThemeDef, ThemeFont, ThemeShadows

PurpleTheme = ThemeDef(
    colors=ThemeColors(
        primary='#914470',
        primaryHover='#782B57',
        primaryDown='#5E113D',
        secondary='#82536e',
        secondaryHover='#FFF',
        secondaryDown='#E0E3E8',
        background='#FFF',
        text='#3F4154',
        grey1='#FAFAFF',
        grey2='#EEEFF6',
        grey3='#DADCE8',
        grey4='#BDBFD8',
        grey5='#9A9CB1',
        grey6='#6A6D83',
        blue1='#FDFBFF',
        blue2='#EEEAFE',
        blue3='#E4DDFF',
        blue4='#D4C9FF',
        violet='#5E62E2',
        turquoise='#64D3D2',
        purple='#DC7AFF',
        teal='#009FC2',
        orange='#FF9C6A',
        plum='#BD4691',
        error='#DA6087',
        errorHover='#D14975',
        errorDown='#C33462',
        success='#4f9a5c',
        successHover='#368143',
        successDown='#1C6729',
        warning='#dba11c',
        warningHover='#c28803',
        warningDown='#A86E00',
        modalBg='#13192380',
        shadowLight='#36486711',
        shadowMedium='#36486723',
    ),
    font=ThemeFont(size='12px'),
    shadow=ThemeShadows(light='2px 2px 4px 0 #36486711', medium='2px 2px 4px 0 #36486723'),
    themeType='light',
)


config = ConfigurationBuilder()

config.set_theme(main_theme=PurpleTheme)
```

In addition, `main_theme` can also be provided as a `Variable` which enables dynamic theme changes.

```python
from dara.core import ConfigurationBuilder, Variable, BackendStore
from dara.core.visual.themes import Light

config = ConfigurationBuilder()

# Create a new theme based on the default light theme
theme = Light.model_copy()
theme.font.size = '14px'

# Create a new variable to store the theme, initialize it with the tweaked theme
theme_var = Variable(theme, store=BackendStore())
config.set_theme(main_theme=theme_var)


def ThemePage():
    # Variable to store the font size
    font_size_var = Variable(14)

    @action
    async def update_theme(ctx: action.Ctx):
        # Current Input component value
        value = int(ctx.input)

        # Directly write to the theme variable, writing a new copied theme with updated font size
        new_theme = theme.model_copy()
        new_theme.font.size = f'{value}px'
        await theme_var.write(new_theme)

    return Stack(
        Text('ThemePage'),
        Text('Font Size:'),
        Input(
            value=font_size_var,
            type='number',
            onchange=update_theme(),
        ),
    )


config.router.add_page(path='theme', content=ThemePage())
```

The above example renders a `/theme` page with an `Input` component that dynamically updates the base font size on the page.

## Light and Dark Mode

An app can give its viewers a light and a dark theme to switch between. Pass any of `light`, `dark` and `default_mode`
to `set_theme`; `light` defaults to `Light` and `dark` to `Dark`, and colours a custom theme leaves out come from those.

```python
from dara.core import ConfigurationBuilder

config = ConfigurationBuilder()

# Follow the viewer's OS until they pick a mode
config.set_theme(default_mode='system')

# Or: a custom pair, light until the viewer picks
config.set_theme(light=MyLightTheme, dark=MyDarkTheme)
```

The mode is one of `'light'`, `'dark'` or `'system'`. Apps that do not pass these arguments keep a single theme and look
exactly as before; in particular the default stays light rather than following the OS.

With modes enabled, the app:

- resolves the mode at its root, so every page (including login pages) follows it, and follows OS changes live in `'system'` mode;
- remembers the viewer's choice in their browser (`localStorage`, key `dara-theme-mode`) and keeps open tabs in step;
- sets `data-theme` and `color-scheme` on `<html>`, and applies them from an inline script before the app loads, so neither the
  loading screen nor the first paint flashes the wrong theme.

To let viewers switch, add a `ThemeSwitch` anywhere, or turn on the slot built into the frames:

```python
from dara.core import SideBarFrame, ThemeSwitch, TopBarFrame

SideBarFrame(content=..., side_bar=..., theme_switch=True)
TopBarFrame(content=..., top_bar=..., theme_switch=True)
Stack(Heading('Settings'), ThemeSwitch())
```

`ThemeSwitch` renders nothing in an app with a single theme. Custom JavaScript components can read or change the mode with
`useThemeMode()` from `@darajs/core`.

With `theme_switch=True`, `TopBarFrame` keeps the menu, Dara credit, switch and Logout in one row. The menu scrolls
horizontally when space is tight. If viewers routinely need to scroll to find a page, group related routes or use
`SideBarFrame` for a longer menu.

### Sharing the mode with app actions

The switch reads and writes a Dara `Variable`. With `default_mode='system'`, Dara creates that variable for you.
Pass your own variable to let other components or actions read and change the selection.

```python
from dara.components import Button, Stack, Text
from dara.core import ThemeSwitch, Variable
from dara.core.visual.themes import Dark, Light

mode = Variable('system')
config.set_theme(main_theme=mode, light=Light, dark=Dark)


def Appearance():
    return Stack(
        ThemeSwitch(),
        Text(mode),
        Button('Follow system', onclick=mode.update('system')),
    )
```

The variable holds the viewer's choice. If the OS changes from light to dark while System is selected,
the page switches to dark and `Text(mode)` still shows `system`. Use `CurrentTheme` for colours that follow
the displayed scheme. The browser saves the selection across logins, so use a plain variable without
a separate persistence store. Its initial value supplies the default when there is no saved choice.

A variable starting at `'system'` enables switching on its own. For an initial `'light'` or `'dark'`, also pass
a theme pair or a matching `default_mode`. Existing calls that pass only a light, dark or custom theme
variable keep their app-controlled behaviour.

### Colours in Python-built styles

Styles built in Python with values such as `Light.colors.grey5` are fixed hex and stay light when the viewer switches to dark.
Use `CurrentTheme` instead: it has the same shape, and each colour is a CSS `light-dark()` expression that the browser
resolves from the page's `color-scheme`.

```python
from dara.core.visual.themes import CurrentTheme, light_dark, tint

Stack(
    Text('Saved'),
    raw_css={
        'background': CurrentTheme.surface,  # cards and panels: white in light, raised grey in dark
        'color': CurrentTheme.colors.text,
        'border': f'1px solid {tint(CurrentTheme.colors.success, 40)}',  # 40% of the colour over what is behind it
    },
)

# A colour of your own for each mode
Text('Note', raw_css={'color': light_dark('#5E62E2', '#8466F0')})
```

`tint` uses CSS `color-mix`, which replaces lightening colours in Python and works on `CurrentTheme` colours too.

Values from `CurrentTheme.colors` are CSS expressions, not hex. Where you need real values (colour maths, or libraries such
as Plotly and matplotlib that parse colours themselves) use `CurrentTheme.light`, `CurrentTheme.dark` or
`CurrentTheme.palette(scheme)`, which are `Palette`s of hex. For a custom pair, build the equivalent with
`AdaptiveTheme.from_themes(MyLightTheme, MyDarkTheme)`. `Palette.from_theme(theme)` reads any theme into a `Palette` with every
colour present, filling gaps from `Light` or `Dark`.

The built-in `Plotly` component restyles chart text, grid, axes and background for dark themes in the browser; trace colours
are left as the figure sets them.

### Text and icons on neutral surfaces

Use `text` for body copy, `mutedText` for secondary labels and `primaryText` for links.
Status labels use `errorText`, `successText` or `warningText`. These colours also work
on subtle tints. For example, a success label can use a 12% tint of the success fill.

```python
colors = CurrentTheme.colors
Text('Saved', raw_css={'background': tint(colors.success, 12), 'color': colors.successText})
```

If a custom theme changes a fill without specifying its text colour, Dara uses the
custom fill for text as older themes did. A custom `grey4` similarly provides the
fallback for `mutedText`. Set the text colour explicitly when the fill would have
insufficient contrast against the surface.

### Text and icons on solid fills

Pair a fill with its `Foreground` colour. For example, a primary button uses `primary` for its
background and `primaryForeground` for its label and icon. The foreground stays the same on
`primaryHover` and `primaryDown`, so choose a colour that works on all three fills.

```python
colors = CurrentTheme.colors
Text('Failed', raw_css={'background': colors.error, 'color': colors.errorForeground})
```

`ThemeColors` accepts `primaryForeground`, `secondaryForeground`, `errorForeground`,
`successForeground` and `warningForeground` independently. Use `text` for ordinary page content.

When a custom light theme supplies `blue1`, it remains the fallback for unspecified foregrounds.
In a custom dark theme, this fallback applies only to `secondaryForeground`. Other missing
values come from the base theme.
