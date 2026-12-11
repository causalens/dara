"""
Inline script that applies the viewer's theme mode before the app loads.

The app's JavaScript resolves the mode too, but only after it has downloaded and
started; until then the loading screen (and with a slow network, the first paint
of the app) would show in light. The script runs from ``<head>`` and sets the same
``data-theme``, ``color-scheme`` and background on ``<html>`` that the app's root
sets later, so nothing flashes.
"""

import json

from dara.core.visual.themes.definitions import BaseTheme, ThemeModes
from dara.core.visual.themes.palette import AdaptiveTheme

THEME_MODE_STORAGE_KEY = 'dara-theme-mode'
"""
``localStorage`` key holding the viewer's mode. The JavaScript root
(``js/shared/theme/theme-mode.tsx``) reads and writes the same key.
"""

_SCRIPT = """(function (c) {
    var mode = c.defaultMode;
    try {
        var stored = window.localStorage.getItem(c.key);
        if (stored === 'light' || stored === 'dark' || stored === 'system') mode = stored;
    } catch (e) {}
    var dark = mode === 'dark' || (mode === 'system' && !!window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var scheme = dark ? 'dark' : 'light';
    var root = document.documentElement;
    root.setAttribute('data-theme', scheme);
    root.style.colorScheme = scheme;
    root.style.backgroundColor = c.background[scheme];
})(%s);"""


def theme_bootstrap_script(theme: BaseTheme | ThemeModes | str) -> str:
    """
    Return the inline script for an app's theme, or ``''`` when there is nothing to apply.

    Only apps with switchable modes get a script; an app with a single theme renders
    exactly as it did before modes existed.

    :param theme: The app's configured theme.
    """
    if not isinstance(theme, ThemeModes):
        return ''

    adaptive = AdaptiveTheme.from_themes(theme.light, theme.dark)
    data = {
        'key': THEME_MODE_STORAGE_KEY,
        'defaultMode': theme.default_mode,
        'background': {'light': adaptive.light.background, 'dark': adaptive.dark.background},
    }
    # Escape HTML delimiters so a colour string can never close the <script> element
    payload = json.dumps(data).translate(str.maketrans({'<': r'\u003c', '>': r'\u003e', '&': r'\u0026'}))
    return _SCRIPT % payload
