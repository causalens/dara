"""
Copyright 2023 Impulse Innovations Limited


Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
"""

from typing import Literal, get_args

from pydantic import field_validator

from dara.core.base_definitions import DaraBaseModel as BaseModel
from dara.core.interactivity.client_variable import ClientVariable
from dara.core.interactivity.plain_variable import Variable
from dara.core.persistence import PersistenceStore


class ThemeColors(BaseModel):
    """
    Expected colors in a theme.

    Each `Foreground` colour applies to text and icons on the corresponding solid
    fill, including its hover and pressed states. Use the corresponding `Text`
    colour for labels and icons on neutral surfaces or subtle tints. `mutedText`
    is for secondary labels and placeholders.

    Every colour is optional so a custom theme can override a few; the rest come
    from the base theme. Use `Palette` when you need every colour present.
    """

    primary: str | None = None
    primaryText: str | None = None
    primaryForeground: str | None = None
    primaryHover: str | None = None
    primaryDown: str | None = None
    secondary: str | None = None
    secondaryText: str | None = None
    secondaryForeground: str | None = None
    secondaryHover: str | None = None
    secondaryDown: str | None = None
    background: str | None = None
    text: str | None = None
    mutedText: str | None = None
    grey1: str | None = None
    grey2: str | None = None
    grey3: str | None = None
    grey4: str | None = None
    grey5: str | None = None
    grey6: str | None = None
    blue1: str | None = None
    blue2: str | None = None
    blue3: str | None = None
    blue4: str | None = None
    violet: str | None = None
    turquoise: str | None = None
    purple: str | None = None
    teal: str | None = None
    orange: str | None = None
    plum: str | None = None
    carrot: str | None = None
    kale: str | None = None
    chestnut: str | None = None
    error: str | None = None
    errorText: str | None = None
    errorForeground: str | None = None
    errorHover: str | None = None
    errorDown: str | None = None
    success: str | None = None
    successText: str | None = None
    successForeground: str | None = None
    successHover: str | None = None
    successDown: str | None = None
    warning: str | None = None
    warningText: str | None = None
    warningForeground: str | None = None
    warningHover: str | None = None
    warningDown: str | None = None
    modalBg: str | None = None
    shadowLight: str | None = None
    shadowMedium: str | None = None


class ThemeFont(BaseModel):
    """
    Expected font options in a theme
    """

    size: str | None = None


class ThemeShadows(BaseModel):
    """
    Expected shadow options in a theme
    """

    light: str | None = None
    medium: str | None = None


class ThemeDef(BaseModel):
    """
    Defines the theme schema
    """

    colors: ThemeColors | None = None
    font: ThemeFont | None = None
    shadow: ThemeShadows | None = None
    themeType: Literal['light'] | Literal['dark'] | None = None


class BaseTheme(BaseModel):
    """
    Defines the base theming scheme of an app
    """

    main: ThemeDef | ClientVariable | Literal['light'] | Literal['dark']
    base: Literal['light'] | Literal['dark'] | None = None


ThemeMode = Literal['light', 'dark', 'system']
"""A person's appearance choice: a fixed colour scheme, or whatever their OS uses."""

ColorScheme = Literal['light', 'dark']
"""The colour scheme a page is showing."""


class _ThemeModeStore(PersistenceStore):
    """Browser preference shared across sessions and available before login."""

    async def init(self, variable: Variable):
        pass


class ThemeModes(BaseModel):
    """
    A light and a dark theme that the person viewing the app can switch between.

    Set it with `ConfigurationBuilder.set_theme(mode=..., light=..., dark=...)`.
    The app's root resolves the mode (following the OS for `'system'`), remembers
    the person's choice in their browser, and sets `color-scheme` and `data-theme`
    on `<html>` so CSS colours from `CurrentTheme` follow along.
    """

    light: ThemeDef
    """Theme used in light mode; colours it leaves out come from `Light`."""
    dark: ThemeDef
    """Theme used in dark mode; colours it leaves out come from `Dark`."""
    main: Variable
    """The mode variable shared by app actions and the built-in switch."""

    @field_validator('main')
    @classmethod
    def check_mode(cls, variable: Variable) -> Variable:
        if variable.nested:
            raise ValueError('mode requires a top-level Variable.')
        if not isinstance(variable.default, str) or variable.default not in get_args(ThemeMode):
            raise ValueError("mode must be 'light', 'dark', 'system' or a Variable initialised to one of these.")
        if variable.store is not None and not isinstance(variable.store, _ThemeModeStore):
            raise ValueError('Theme mode already persists across sessions. Pass a Variable without a store.')
        return variable

    def bind_store(self) -> None:
        """
        Attach the browser preference store to the mode variable.

        `ConfigurationBuilder` calls this once it builds the app's final configuration, so a
        pair that is replaced or never used leaves the caller's Variable untouched. The store is
        set on the Variable itself rather than on a copy, so every component and action that
        references it serialises the same definition. The browser registers a variable from the
        first definition it sees, so a store-less copy could otherwise skip the saved preference.
        """
        if self.main.store is None:
            self.main.store = _ThemeModeStore()
