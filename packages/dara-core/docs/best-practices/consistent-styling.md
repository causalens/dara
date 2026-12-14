---
title: Consistent Styling
---

Dara components use the app theme by default. When you need to draw attention to a link, a status, or a secondary
label, choose a color by what it communicates and the background it appears on.

## App Themes

For Dara's built-in themes, use `CurrentTheme` in component properties and CSS. The browser picks the light or dark
value when the page changes theme. A value like `Light.colors.grey5` stays fixed even in dark mode.

```python
from dara.components import Stack, Text
from dara.core.visual.themes import CurrentTheme

Stack(
    Text('Report ready'),
    Text('Updated 5 minutes ago', color=CurrentTheme.colors.mutedText),
    background=CurrentTheme.surface,
)
```

`CurrentTheme.surface` is the background for a card or panel. Use `CurrentTheme.colors.background` for the page.
If you use [custom themes](../advanced/custom-themes.md#writing-your-own-theme), build an `AdaptiveTheme` from
your own pair and use its `colors` and `surface` in the same way.

### Choosing text and icon colors

For a status like “Saved”, use `successText` on a card or a faint tint. If the entire badge is filled with
`success`, use `successForeground` for the label and icon.

| Where the text or icon appears | Color |
| --- | --- |
| Body text on a page or card | `text` |
| Secondary labels and placeholders | `mutedText` |
| Links and action icons on a page or card | `primaryText` |
| Visited links and secondary action icons | `secondaryText` |
| Status labels on a page, card, or subtle tint | `successText`, `warningText`, `errorText` |
| Solid primary or secondary buttons | `primaryForeground`, `secondaryForeground` |
| Solid status badges | `successForeground`, `warningForeground`, `errorForeground` |

```python
from dara.components import Stack, Text
from dara.core.visual.themes import CurrentTheme, tint

colors = CurrentTheme.colors
Stack(
    Text('Saved', background=tint(colors.success, 12), color=colors.successText),
    Text('Saved', background=colors.success, color=colors.successForeground),
    direction='horizontal',
)
```

`tint(colors.success, 12)` mixes 12% of the success color with transparency so the surface shows through.
For interactive controls, check that the same foreground works on the normal, hover, and pressed fills.

## CSS & Reusable Components

If a label appears on several pages, define a [reusable component](./reusing-components.md) so its colors
and spacing stay consistent. Use [custom CSS](../advanced/styling-components.md#passing-custom-css) for
details like the border.

```python
from dara.components import Text
from dara.core.visual.themes import CurrentTheme, tint


def WarningLabel(message: str) -> Text:
    colors = CurrentTheme.colors
    return Text(
        message,
        color=colors.warningText,
        background=tint(colors.warning, 12),
        raw_css={'border': f'1px solid {tint(colors.warning, 40)}', 'padding': '0.25rem 0.5rem'},
    )
```

## Plotting Themes

Dara's `Plotly` component adapts chart text, axes, grid lines, and table backgrounds to dark mode in the browser.
It replaces missing colors and known light template defaults. To keep a color fixed in both modes, set it
directly on the figure's layout or trace.

Dara's map template uses translucent land and borders in both modes. Lakes stay white in light mode and
use the page background in dark mode. In dark mode, Dara also changes the default Mapbox tile style from
`light` to `dark`. Set map colors or a tile style directly on the figure's layout to override these defaults.

Python plotting libraries may require a concrete color such as a hex string. For a fixed trace color, use
`CurrentTheme.light.primary` or `CurrentTheme.dark.primary`. If you already know the displayed scheme,
`CurrentTheme.palette('dark')` or `CurrentTheme.palette('light')` gives you the corresponding palette.
`CurrentTheme.colors` contains CSS expressions that the browser resolves.

You can also set an app-wide default using a [Plotly template](https://plotly.com/javascript/reference/#layout)
or a [Bokeh theme](https://docs.bokeh.org/en/latest/docs/reference/themes.html#theme).
Both functions accept the plotting library's theme dictionary.

```python
from dara.components.plotting import set_default_bokeh_theme, set_default_plotly_theme

set_default_bokeh_theme({'attrs': {'Axis': {'axis_line_width': 2}}})
set_default_plotly_theme({'layout': {'font': {'size': 14}}})
```
