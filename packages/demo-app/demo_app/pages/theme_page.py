import plotly.graph_objects as go

from dara.components import (
    Button,
    ButtonBar,
    Card,
    CheckboxGroup,
    Code,
    Heading,
    Input,
    Item,
    Paragraph,
    Plotly,
    Select,
    Stack,
    Switch,
    Text,
)
from dara.core import ComponentInstance, ThemeSwitch, Variable
from dara.core.visual.themes import CurrentTheme, light_dark, tint

ACCENTS = [
    'primary',
    'secondary',
    'error',
    'success',
    'warning',
    'violet',
    'turquoise',
    'purple',
    'teal',
    'orange',
    'plum',
    'carrot',
    'kale',
    'chestnut',
]


def _plotly_figure():
    fig = go.Figure()
    fig.add_trace(go.Bar(x=['Core', 'Components', 'Graphs', 'Docs'], y=[18, 26, 14, 9], name='alerts'))
    fig.add_trace(go.Scatter(x=['Core', 'Components', 'Graphs', 'Docs'], y=[12, 18, 10, 7], name='patched'))
    fig.update_layout(title='Plotly in the current theme', margin={'l': 48, 'r': 24, 't': 56, 'b': 48})
    return fig


def _accents() -> ComponentInstance:
    """Each accent as text and as a tinted chip, styled from Python with `CurrentTheme`."""
    colors = CurrentTheme.colors.model_dump()
    return Stack(
        *[
            Text(
                name,
                raw_css={
                    'color': colors.get(
                        f'{name}Text',
                        light_dark(
                            getattr(CurrentTheme.light, name),
                            f'color-mix(in srgb, {getattr(CurrentTheme.dark, name)} 55%, {CurrentTheme.dark.text})',
                        ),
                    ),
                    'background': tint(colors[name], 12),
                    'border': f'1px solid {tint(colors[name], 40)}',
                    'border-radius': '0.25rem',
                    'padding': '0.125rem 0.5rem',
                    'font-weight': 600,
                },
            )
            for name in ACCENTS
        ],
        direction='horizontal',
        gap='0.5rem',
        raw_css={'flex-wrap': 'wrap'},
        hug=True,
    )


def theme_page() -> ComponentInstance:
    choice = Variable('one')
    return Stack(
        Stack(
            Heading('Theme QA'),
            ThemeSwitch(),
            direction='horizontal',
            justify='space-between',
            align='center',
            hug=True,
        ),
        Card(
            Stack(
                Stack(
                    Button('Primary'),
                    Button('Secondary', styling='secondary'),
                    Button('Error', styling='error'),
                    Button('Outline', outline=True),
                    Button('Ghost', styling='ghost'),
                    Button('Plain', styling='plain'),
                    Button('Disabled', disabled=True),
                    direction='horizontal',
                    hug=True,
                ),
                Stack(
                    Input(placeholder='Type here'),
                    Select(items=['one', 'two', 'three'], value=choice),
                    CheckboxGroup(items=[Item(label='Checked', value='a')], value=Variable(['a'])),
                    Switch(value=Variable(True)),
                    direction='horizontal',
                    hug=True,
                    align='center',
                ),
                ButtonBar(items=[Item(label='Day', value='d'), Item(label='Week', value='w')]),
                Paragraph(
                    Text('Body text in the theme text colour, with a\u00a0'),
                    Text('grey caption', raw_css={'color': CurrentTheme.colors.mutedText}),
                ),
                hug=True,
            ),
            title='Controls',
        ),
        Card(
            Stack(
                _accents(),
                Stack(
                    Text('A panel built in Python on CurrentTheme.surface'),
                    raw_css={
                        'background': CurrentTheme.surface,
                        'color': CurrentTheme.colors.text,
                        'border': f'1px solid {CurrentTheme.colors.grey2}',
                        'border-radius': '0.25rem',
                        'padding': '1rem',
                    },
                    hug=True,
                ),
                hug=True,
            ),
            title='Python-built colours',
        ),
        Card(
            Code(code='def greet(name: str) -> str:\n    return f"Hello, {name}!"\n', language='python'),
            title='Code',
        ),
        Card(Plotly(_plotly_figure(), min_height=320), title='Plotly'),
        hug=True,
    )
