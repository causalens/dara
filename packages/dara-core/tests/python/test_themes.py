import json

import pytest

from dara.core import Variable
from dara.core.configuration import ConfigurationBuilder
from dara.core.persistence import BrowserStore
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

    # Like the browser, themeType alone does not pick the fallback colours
    typed_dark = ThemeDef(colors=ThemeColors(primary='#000000'), themeType='dark')
    assert Palette.from_theme(typed_dark).background == LightPalette.background
    assert Palette.from_theme(typed_dark, base_theme='dark').grey5 == DarkPalette.grey5

    assert Palette.from_theme(ThemeDef()) == LightPalette


@pytest.mark.parametrize('scheme, expected', [('light', LightPalette), ('dark', DarkPalette)])
def test_palette_uses_the_configured_base_for_partial_themes(scheme, expected):
    partial = ThemeDef(colors=ThemeColors(primary='#123456'))
    config = ConfigurationBuilder()
    config.set_theme(partial, base_theme=scheme)
    palette = Palette.from_theme(partial, base_theme=config.theme.base)
    assert palette.background == expected.background
    assert palette.primaryForeground == expected.primaryForeground
    assert palette.primaryText == '#123456'
    assert partial.themeType is None


def test_legacy_dark_secondary_colors():
    colors = ThemeColors(secondary='#CCDDEE', blue1='#222233')
    palette = Palette.from_theme(ThemeDef(colors=colors), base_theme='dark')
    assert palette.secondaryText == colors.secondary
    assert palette.secondaryForeground == colors.blue1

    colors.secondaryText = '#BBCCDD'
    colors.secondaryForeground = '#101014'
    custom = Palette.from_theme(ThemeDef(colors=colors), base_theme='dark')
    assert custom.secondaryText == colors.secondaryText
    assert custom.secondaryForeground == colors.secondaryForeground


@pytest.mark.parametrize('role', ['primary', 'secondary', 'error', 'success', 'warning'])
def test_fill_foregrounds(role):
    field = f'{role}Foreground'
    legacy = ThemeColors(blue1='#ABCDEF')
    assert getattr(Palette.from_theme(ThemeDef(colors=legacy)), field) == '#ABCDEF'

    dark = Palette.from_theme(ThemeDef(colors=legacy), base_theme='dark')
    assert getattr(dark, field) == getattr(DarkPalette, field)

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


@pytest.mark.parametrize('initial', ['light', 'dark', 'system'])
@pytest.mark.parametrize('share_variable', [False, True])
def test_set_theme_mode(initial, share_variable):
    config = ConfigurationBuilder()
    choice = Variable(initial) if share_variable else initial
    config.set_theme(mode=choice)
    assert isinstance(config.theme, ThemeModes)
    assert config.theme.main.default == initial
    assert config.theme.light == Light
    assert config.theme.dark == Dark
    assert config.theme.main.store is None
    configuration = config._to_configuration()
    assert configuration.theme is config.theme
    data = config.theme.model_dump()
    assert set(data) == {'main', 'light', 'dark'}
    assert data['main']['store'] == {'__typename': '_ThemeModeStore'}
    if share_variable:
        # The caller's Variable carries the store, so every reference serialises identically
        assert config.theme.main is choice
        assert choice.model_dump()['store'] == {'__typename': '_ThemeModeStore'}
    assert f'"defaultMode": "{initial}"' in theme_bootstrap_script(config.theme)


def test_custom_pair_preserves_mode_across_theme_updates():
    config = ConfigurationBuilder()
    custom = ThemeDef(colors=ThemeColors(primary='#000000'))
    config.set_theme(light=custom)
    assert isinstance(config.theme, ThemeModes)
    assert config.theme.main.default == 'light'
    assert config.theme.light == custom
    assert config.theme.dark == Dark

    choice = Variable('system')
    config.set_theme(mode=choice, dark=custom)
    assert config.theme.main.uid == choice.uid
    assert config.theme.light == custom
    assert config.theme.dark == custom
    config.set_theme(light=Light)
    assert config.theme.main.uid == choice.uid
    assert config.theme.main.default == 'system'
    assert config.theme.light == Light
    assert config.theme.dark == custom

    config.set_theme(mode='dark')
    assert config.theme.main.default == 'dark'
    assert choice.default == 'system'
    assert config.theme.dark == custom


def test_mode_variable_gets_its_store_only_from_the_built_configuration():
    from dara.core.interactivity.actions import UpdateVariableImpl

    choice = Variable('light')
    # References made before set_theme must serialise with the store too
    action = UpdateVariableImpl(variable=choice, value='dark')

    replaced = ConfigurationBuilder()
    replaced.set_theme(mode=choice)
    replaced.set_theme('dark')
    replaced._to_configuration()
    assert choice.store is None

    # Builders sharing the Variable agree on it, whichever is replaced later
    first, second = ConfigurationBuilder(), ConfigurationBuilder()
    first.set_theme(mode=choice)
    second.set_theme(mode=choice)
    first._to_configuration()
    second.set_theme('dark')
    second._to_configuration()
    assert first.theme.main.store is not None
    assert action.model_dump()['variable']['store'] == {'__typename': '_ThemeModeStore'}


def test_invalid_theme_update_keeps_the_current_mode_variable():
    config = ConfigurationBuilder()
    choice = Variable('light')
    config.set_theme(mode=choice)
    with pytest.raises(ValueError):
        config.set_theme(mode='sepia')  # type: ignore
    with pytest.raises(ValueError):
        config.set_theme(main_theme=Variable('system'))
    assert config.theme.main is choice


def test_main_theme_keeps_app_controlled_variables_independent_of_viewer_preferences():
    config = ConfigurationBuilder()
    for initial in ('light', 'dark', Light):
        variable = Variable(initial)
        config.set_theme(main_theme=variable)
        assert isinstance(config.theme, BaseTheme)
        assert config.theme.main is variable
        assert theme_bootstrap_script(config.theme) == ''

    config.set_theme(ThemeDef(), base_theme='dark')
    assert config.theme == BaseTheme(main=ThemeDef(), base='dark')


def test_mode_requires_a_plain_variable_with_valid_initial_value():
    config = ConfigurationBuilder()
    with pytest.raises(ValueError, match='without a store'):
        config.set_theme(mode=Variable('light', store=BrowserStore()))
    with pytest.raises(ValueError, match='top-level'):
        config.set_theme(mode=Variable({'mode': 'dark'}).get('mode'))
    for invalid in ('sepia', Variable('sepia'), Variable(None), Variable(Light)):
        with pytest.raises(ValueError, match='mode must be'):
            config.set_theme(mode=invalid)


def test_set_theme_rejects_mixed_styles():
    config = ConfigurationBuilder()
    with pytest.raises(ValueError, match='main_theme'):
        config.set_theme('dark', mode='system')
    with pytest.raises(ValueError, match='main_theme'):
        config.set_theme(main_theme=Variable('light'), light=Light, dark=Dark)
    with pytest.raises(ValueError, match='base_theme'):
        config.set_theme(mode='light', base_theme='dark')
    with pytest.raises(ValueError, match="mode='system'"):
        config.set_theme('system')
    for initial in ('system', 'System'):
        with pytest.raises(ValueError, match="mode='system'"):
            config.set_theme(main_theme=Variable(initial))


def test_set_theme_single_theme_after_modes():
    config = ConfigurationBuilder()
    config.set_theme(mode='dark')
    modes = config.theme
    config.set_theme()
    assert config.theme is modes
    with pytest.raises(ValueError, match='base_theme'):
        config.set_theme(base_theme='dark')
    assert config.theme is modes
    config.set_theme('dark')
    assert config.theme == BaseTheme(main='dark')


def test_bootstrap_script_only_for_modes():
    assert theme_bootstrap_script(BaseTheme(main='dark')) == ''

    script = theme_bootstrap_script(ThemeModes(light=Light, dark=Dark, main=Variable('system')))
    payload = json.loads(script[script.rindex('})(') + 3 : -2])
    assert payload == {
        'key': THEME_MODE_STORAGE_KEY,
        'defaultMode': 'system',
        'background': {'light': LightPalette.background, 'dark': DarkPalette.background},
    }


def test_bootstrap_script_cannot_close_its_element():
    hostile = ThemeDef(colors=ThemeColors(background='</script><script>alert(1)</script>'))
    script = theme_bootstrap_script(ThemeModes(light=hostile, dark=Dark, main=Variable('light')))
    assert '</script>' not in script
