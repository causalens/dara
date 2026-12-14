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

from dara.core.visual.themes.definitions import (
    ThemeColors,
    ThemeDef,
    ThemeFont,
    ThemeShadows,
)

Dark = ThemeDef(
    colors=ThemeColors(
        primary='#1C74D6',
        primaryText='#85BBFF',
        primaryForeground='#FFFFFF',
        primaryHover='#1A6BC6',
        primaryDown='#1660B6',
        secondary='#4C557C',
        secondaryText='#BEC5EE',
        secondaryForeground='#FBFCFF',
        secondaryHover='#565F89',
        secondaryDown='#414965',
        background='#111314',
        text='#EDEEFA',
        mutedText='#A5A9B1',
        grey1='#32373D',
        grey2='#43474E',
        grey3='#5B5E66',
        grey4='#8D9199',
        grey5='#C3C6CF',
        grey6='#DFE2EB',
        blue1='#252A31',
        blue2='#25323F',
        blue3='#203750',
        blue4='#204368',
        violet='#8466F0',
        turquoise='#109C41',
        purple='#D96FFF',
        teal='#119AB8',
        orange='#DB6D5E',
        plum='#D24A9E',
        carrot='#E48015',
        kale='#3E9C78',
        chestnut='#C26A60',
        error='#C93F6A',
        errorText='#FF9DB7',
        errorForeground='#FFFFFF',
        errorHover='#BE345F',
        errorDown='#AF2F57',
        success='#1A9FAC',
        successText='#69D6DE',
        successForeground='#252A31',
        successHover='#27A9B6',
        successDown='#34B4C0',
        warning='#C8981F',
        warningText='#F4C65D',
        warningForeground='#252A31',
        warningHover='#D7A526',
        warningDown='#E2B235',
        modalBg='rgba(0, 0, 0, 0.6)',
        shadowLight='rgba(0, 0, 0, 0.3)',
        shadowMedium='rgba(0, 0, 0, 0.4)',
    ),
    font=ThemeFont(size='16px'),
    shadow=ThemeShadows(light='0px 2px 4px rgba(0, 0, 0, 0.3)', medium='0px 2px 10px rgba(0, 0, 0, 0.4)'),
    themeType='dark',
)
