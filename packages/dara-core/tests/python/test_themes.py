import json

import pytest

from dara.core.configuration import ConfigurationBuilder
from dara.core.visual.themes import (
    AdaptiveTheme,
    BaseTheme,
    CurrentTheme,
    Dark,
    DarkPalette,
    Light,
    LightPalette,
    Palette,
    ThemeColors,
    ThemeDef,
    ThemeModes,
    light_dark,
    tint,
)
from dara.core.visual.themes.bootstrap import THEME_MODE_STORAGE_KEY, theme_bootstrap_script


def test_builtin_themes_stay_hex():
    """Code doing colour maths on Light/Dark keeps getting plain hex values"""
    assert Light.colors is not None and Dark.colors is not None
    for colors in (Light.colors, Dark.colors):
        for name, value in colors.model_dump().items():
            assert value is not None, name
            assert value.startswith(('#', 'rgba(')), (name, value)


def test_light_palette_matches_light():
    assert Light.colors is not None
    assert LightPalette.model_dump() == Light.colors.model_dump()
    assert LightPalette.primaryForeground == Light.colors.blue1


def test_palette_fills_gaps_from_the_base_theme():
    partial = Palette.from_theme(ThemeDef(colors=ThemeColors(primary='#000000')))
    assert partial.primary == '#000000'
    assert partial.grey5 == LightPalette.grey5

    dark = Palette.from_theme(ThemeDef(colors=ThemeColors(primary='#000000'), themeType='dark'))
    assert dark.grey5 == DarkPalette.grey5

    assert Palette.from_theme(ThemeDef()) == LightPalette


@pytest.mark.parametrize('role', ['primary', 'secondary', 'error', 'success', 'warning'])
def test_fill_foregrounds(role):
    field = f'{role}Foreground'
    legacy = ThemeColors(blue1='#ABCDEF')
    assert getattr(Palette.from_theme(ThemeDef(colors=legacy)), field) == '#ABCDEF'

    dark = Palette.from_theme(ThemeDef(colors=legacy, themeType='dark'))
    assert getattr(dark, field) == ('#ABCDEF' if role == 'secondary' else getattr(DarkPalette, field))

    explicit = ThemeColors(blue1='#ABCDEF', **{field: '#123456'})
    adaptive = AdaptiveTheme.from_themes(ThemeDef(colors=explicit), ThemeDef(colors=legacy))
    assert getattr(adaptive.colors, field) == light_dark('#123456', getattr(dark, field))


def test_current_theme_follows_the_scheme():
    assert CurrentTheme.colors.grey5 == f'light-dark({LightPalette.grey5}, {DarkPalette.grey5})'
    assert CurrentTheme.light == LightPalette
    assert CurrentTheme.dark == DarkPalette
    assert CurrentTheme.palette('dark') == DarkPalette
    assert CurrentTheme.palette('light') == LightPalette
    assert CurrentTheme.surface == light_dark('#FFFFFF', DarkPalette.blue1)


def test_adaptive_theme_reads_the_dark_side_as_dark():
    """The dark slot fills gaps from Dark even if the theme does not say it is dark"""
    adaptive = AdaptiveTheme.from_themes(ThemeDef(), ThemeDef(colors=ThemeColors(primary='#123456')))
    assert adaptive.light == LightPalette
    assert adaptive.dark.primary == '#123456'
    assert adaptive.dark.background == DarkPalette.background


def test_tint():
    assert tint('#3796F6', 12.5) == 'color-mix(in srgb, #3796F6 12.5%, transparent)'
    assert (
        tint(CurrentTheme.colors.primary, 10) == f'color-mix(in srgb, {CurrentTheme.colors.primary} 10%, transparent)'
    )
    with pytest.raises(ValueError):
        tint('#000000', 120)


def test_set_theme_defaults_to_a_single_light_theme():
    config = ConfigurationBuilder()
    assert config.theme == BaseTheme(main='light')


def test_set_theme_modes():
    config = ConfigurationBuilder()
    config.set_theme(default_mode='system')
    assert config.theme == ThemeModes(light=Light, dark=Dark, default_mode='system')

    custom = ThemeDef(colors=ThemeColors(primary='#000000'))
    config.set_theme(dark=custom)
    assert config.theme == ThemeModes(light=Light, dark=custom, default_mode='system')

    config = ConfigurationBuilder()
    config.set_theme(light=custom)
    assert config.theme == ThemeModes(light=custom, dark=Dark, default_mode='light')


def test_set_theme_rejects_mixed_styles():
    config = ConfigurationBuilder()
    with pytest.raises(ValueError):
        config.set_theme('dark', default_mode='system')


def test_set_theme_single_theme_after_modes():
    config = ConfigurationBuilder()
    config.set_theme(default_mode='dark')
    config.set_theme('dark')
    assert config.theme == BaseTheme(main='dark')


def test_bootstrap_script_only_for_modes():
    assert theme_bootstrap_script(BaseTheme(main='dark')) == ''

    script = theme_bootstrap_script(ThemeModes(light=Light, dark=Dark, default_mode='system'))
    payload = json.loads(script[script.rindex('})(') + 3 : -2])
    assert payload == {
        'key': THEME_MODE_STORAGE_KEY,
        'defaultMode': 'system',
        'background': {'light': LightPalette.background, 'dark': DarkPalette.background},
    }


def test_bootstrap_script_cannot_close_its_element():
    hostile = ThemeDef(colors=ThemeColors(background='</script><script>alert(1)</script>'))
    script = theme_bootstrap_script(ThemeModes(light=hostile, dark=Dark, default_mode='light'))
    assert '</script>' not in script
