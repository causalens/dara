"""
Complete palettes, and colours that follow the page between light and dark.

Dara applies its theme in the browser, but Python code that reads
``Light.colors.grey5`` copies a fixed hex value into the page, so it stays light
when the app switches to dark. ``CurrentTheme`` has the same shape as ``Light``
and ``Dark``; each colour is a CSS ``light-dark()`` expression that the browser
resolves from the page's ``color-scheme``, which Dara's root sets from the theme
in effect. Python-built and Dara-built parts of the page therefore always agree::

    from dara.core.visual.themes import CurrentTheme, tint

    Stack(raw_css={'background': tint(CurrentTheme.colors.primary, 10), 'color': CurrentTheme.colors.text})

Values from ``CurrentTheme.colors`` are CSS expressions, not hex: code that
calculates with a colour, or hands it to a library that parses colours itself
(Plotly, matplotlib), reads hex from ``CurrentTheme.light``/``CurrentTheme.dark``
or ``CurrentTheme.palette(scheme)`` instead.
"""

from pydantic import BaseModel

from dara.core.visual.themes.dark import Dark
from dara.core.visual.themes.definitions import ColorScheme, ThemeDef
from dara.core.visual.themes.light import Light


def light_dark(light: str, dark: str) -> str:
    """
    Return a CSS colour that shows ``light`` in light mode and ``dark`` in dark mode.

    Dara sets ``color-scheme`` on the page for fixed and switchable themes.
    Inside a nested ``ThemeProvider``, the browser uses the local scheme.

    :param light: CSS colour for light mode.
    :param dark: CSS colour for dark mode.
    """
    return f'light-dark({light}, {dark})'


def tint(color: str, percent: float) -> str:
    """
    Return ``color`` at ``percent`` strength over whatever is behind it.

    Works for hex values and ``CurrentTheme`` colours alike, which makes it the
    replacement for lightening a colour in Python: the result is a soft wash of the
    colour on a light page and a dim one on a dark page.

    :param color: Any CSS colour.
    :param percent: Strength of the colour, from 0 to 100.
    """
    if not 0 <= percent <= 100:
        raise ValueError(f'percent must be between 0 and 100, got {percent}')
    return f'color-mix(in srgb, {color} {percent:g}%, transparent)'


class Palette(BaseModel, frozen=True):
    """
    Every colour of a Dara theme, each one present.

    ``ThemeColors`` makes each colour optional so a custom theme can override a
    few; that leaves every reader to handle ``None``. Build a palette with
    ``Palette.from_theme`` instead, which fills the gaps the way the browser does.
    """

    primary: str
    primaryText: str
    primaryForeground: str
    primaryHover: str
    primaryDown: str
    secondary: str
    secondaryForeground: str
    secondaryHover: str
    secondaryDown: str
    background: str
    text: str
    mutedText: str
    grey1: str
    grey2: str
    grey3: str
    grey4: str
    grey5: str
    grey6: str
    blue1: str
    blue2: str
    blue3: str
    blue4: str
    violet: str
    turquoise: str
    purple: str
    teal: str
    orange: str
    plum: str
    carrot: str
    kale: str
    chestnut: str
    error: str
    errorText: str
    errorForeground: str
    errorHover: str
    errorDown: str
    success: str
    successText: str
    successForeground: str
    successHover: str
    successDown: str
    warning: str
    warningText: str
    warningForeground: str
    warningHover: str
    warningDown: str
    modalBg: str
    shadowLight: str
    shadowMedium: str

    @classmethod
    def from_theme(cls, theme: ThemeDef, *, base_theme: ColorScheme | None = None) -> 'Palette':
        """
        Read the complete palette of a theme.

        Missing colours come from the base theme. Older custom themes used
        ``blue1`` for labels on every light-theme fill and dark-theme secondary fills.

        :param theme: Any theme, complete or partial.
        :param base_theme: The base passed to ``set_theme`` or ``ThemeProvider``. Like the
            browser, it defaults to light: ``themeType`` does not choose the fallback colours.
        """
        dark = base_theme == 'dark'
        base = _DARK_DEFAULTS if dark else _LIGHT_DEFAULTS
        given = theme.colors.model_dump(exclude_none=True) if theme.colors is not None else {}
        # Older custom themes used their own accents for labels. Keep those
        # overrides while allowing unchanged built-in fills to use the new text colours.
        for role in ('primary', 'error', 'success', 'warning'):
            if role in given and given[role] != base[role]:
                given.setdefault(f'{role}Text', given[role])
        if 'grey4' in given and given['grey4'] != base['grey4']:
            given.setdefault('mutedText', given['grey4'])
        if 'blue1' in given:
            given.setdefault('secondaryForeground', given['blue1'])
            if not dark:
                given.setdefault('primaryForeground', given['blue1'])
                given.setdefault('errorForeground', given['blue1'])
                given.setdefault('successForeground', given['blue1'])
                given.setdefault('warningForeground', given['blue1'])
        return cls.model_validate({**base, **given})


_LIGHT_DEFAULTS = Light.colors.model_dump() if Light.colors is not None else {}
_DARK_DEFAULTS = Dark.colors.model_dump() if Dark.colors is not None else {}
_SURFACE_LIGHT = '#FFFFFF'


class AdaptiveTheme(BaseModel, frozen=True):
    """
    A light and a dark palette, and the colours that switch between them.

    Shaped like ``ThemeDef`` (``theme.colors.grey5``) so it can replace ``Light``
    at a call site in Python-built styles without other changes.
    """

    light: Palette
    """Light-mode colours as hex, for code that needs real values."""
    dark: Palette
    """Dark-mode colours as hex, for code that needs real values."""
    colors: Palette
    """Each colour as ``light-dark(<light>, <dark>)``, following the page's colour scheme."""
    surface: str
    """
    Background for cards, panels and dialogs: white in light mode, the raised ``blue1``
    grey in dark mode.
    """

    @classmethod
    def from_palettes(cls, light: Palette, dark: Palette) -> 'AdaptiveTheme':
        """
        Pair two palettes into one theme that follows the page's colour scheme.

        :param light: Palette for light mode.
        :param dark: Palette for dark mode.
        """
        light_values = light.model_dump()
        dark_values = dark.model_dump()
        return cls(
            light=light,
            dark=dark,
            colors=Palette.model_validate(
                {name: light_dark(light_values[name], dark_values[name]) for name in Palette.model_fields}
            ),
            surface=light_dark(_SURFACE_LIGHT, dark.blue1),
        )

    @classmethod
    def from_themes(cls, light: ThemeDef, dark: ThemeDef) -> 'AdaptiveTheme':
        """
        Pair a light and a dark theme, such as the ones passed to ``set_theme(light=..., dark=...)``.

        The dark theme is read as dark even if it does not say so in ``themeType``.

        :param light: Theme for light mode.
        :param dark: Theme for dark mode.
        """
        return cls.from_palettes(
            Palette.from_theme(light, base_theme='light'),
            Palette.from_theme(dark, base_theme='dark'),
        )

    def palette(self, scheme: ColorScheme) -> Palette:
        """
        Return the hex palette for a colour scheme.

        :param scheme: The scheme in effect.
        """
        return self.dark if scheme == 'dark' else self.light


LightPalette = Palette.from_theme(Light)
"""Dara's light colours as hex."""

DarkPalette = Palette.from_theme(Dark, base_theme='dark')
"""Dara's dark colours as hex."""

CurrentTheme = AdaptiveTheme.from_palettes(LightPalette, DarkPalette)
"""Dara's default colours, following the page between light and dark."""
