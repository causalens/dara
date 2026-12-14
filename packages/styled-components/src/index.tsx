/**
 * Copyright 2023 Impulse Innovations Limited
 *
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import styled, {
    ThemeContext,
    ThemeProvider,
    ThemedStyledInterface,
    createGlobalStyle,
    css,
    keyframes,
    useTheme,
} from 'styled-components';

interface Theme {
    colors: {
        primary: string;
        primaryText: string;
        primaryForeground: string;
        primaryHover: string;
        primaryDown: string;

        background: string;
        text: string;
        mutedText: string;

        grey1: string;
        grey2: string;
        grey3: string;
        grey4: string;
        grey5: string;
        grey6: string;

        blue1: string;
        blue2: string;
        blue3: string;
        blue4: string;

        violet: string;
        turquoise: string;
        purple: string;
        teal: string;
        orange: string;
        plum: string;
        carrot: string;
        kale: string;
        chestnut: string;

        error: string;
        errorText: string;
        errorForeground: string;
        errorHover: string;
        errorDown: string;

        secondary: string;
        secondaryText: string;
        secondaryForeground: string;
        secondaryHover: string;
        secondaryDown: string;

        success: string;
        successText: string;
        successForeground: string;
        successHover: string;
        successDown: string;

        warning: string;
        warningText: string;
        warningForeground: string;
        warningHover: string;
        warningDown: string;

        modalBg: string;
        shadowLight: string;
        shadowMedium: string;
    };
    font: {
        size: string;
    };
    shadow: {
        light: string;
        medium: string;
    };
    themeType: 'light' | 'dark';
}

// Augment the DefaultTheme definition as per
// https://styled-components.com/docs/api#create-a-declarations-file
declare module 'styled-components' {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    export interface DefaultTheme extends Theme {}
}

/**
 * The default theme for the UI, all component colors should be pulled from here using styled components.
 */
const theme: Theme = {
    colors: {
        primary: '#3796F6',
        primaryText: '#3796F6',
        primaryForeground: '#FBFCFF',
        primaryHover: '#0079D4',
        primaryDown: '#0060AA',

        secondary: '#434B87',
        secondaryText: '#434B87',
        secondaryForeground: '#FBFCFF',
        secondaryHover: '#4E568E',
        secondaryDown: '#5A629C',

        background: '#F8F9FF',
        text: '#1E244D',
        mutedText: '#8D9199',

        grey1: '#EEF1FA',
        grey2: '#DFE2EB',
        grey3: '#C3C6CF',
        grey4: '#8D9199',
        grey5: '#5B5E66',
        grey6: '#43474E',

        blue1: '#FBFCFF',
        blue2: '#ECF2FD',
        blue3: '#E1EEFD',
        blue4: '#C4DFFC',

        violet: '#5E62E2',
        turquoise: '#2CB85C',
        purple: '#E28FFF',
        teal: '#0790AE',
        orange: '#FF8F80',
        plum: '#BA3C8B',
        carrot: '#E48015',
        kale: '#277357',
        chestnut: '#974741',

        error: '#DA6087',
        errorText: '#DA6087',
        errorForeground: '#FBFCFF',
        errorHover: '#D14975',
        errorDown: '#C33462',

        success: '#2DB3BF',
        successText: '#2DB3BF',
        successForeground: '#FBFCFF',
        successHover: '#1CA6B2',
        successDown: '#149AA7',

        warning: '#DCB016',
        warningText: '#DCB016',
        warningForeground: '#FBFCFF',
        warningHover: '#D0A406',
        warningDown: '#C39800',

        modalBg: 'rgba(19, 25, 35, 0.5)',
        shadowLight: 'rgba(0, 0, 0, 0.1)',
        shadowMedium: 'rgba(0, 0, 0, 0.1)',
    },
    font: {
        size: '16px',
    },
    shadow: {
        light: '0px 2px 4px rgba(0, 0, 0, 0.1)',
        medium: '0px 2px 10px rgba(0, 0, 0, 0.1)',
    },
    themeType: 'light',
};

const darkTheme: Theme = {
    colors: {
        primary: '#1C74D6',
        primaryText: '#85BBFF',
        primaryForeground: '#FFFFFF',
        primaryHover: '#1A6BC6',
        primaryDown: '#1660B6',

        secondary: '#4C557C',
        secondaryText: '#BEC5EE',
        secondaryForeground: '#FBFCFF',
        secondaryHover: '#565F89',
        secondaryDown: '#414965',

        background: '#111314',
        text: '#EDEEFA',
        mutedText: '#A5A9B1',

        grey1: '#32373D',
        grey2: '#43474E',
        grey3: '#5B5E66',
        grey4: '#8D9199',
        grey5: '#C3C6CF',
        grey6: '#DFE2EB',

        blue1: '#252A31',
        blue2: '#25323F',
        blue3: '#203750',
        blue4: '#204368',

        violet: '#8466F0',
        turquoise: '#109C41',
        purple: '#D96FFF',
        teal: '#119AB8',
        orange: '#DB6D5E',
        plum: '#D24A9E',
        carrot: '#E48015',
        kale: '#3E9C78',
        chestnut: '#C26A60',

        error: '#C93F6A',
        errorText: '#FF9DB7',
        errorForeground: '#FFFFFF',
        errorHover: '#BE345F',
        errorDown: '#AF2F57',

        success: '#1A9FAC',
        successText: '#69D6DE',
        successForeground: '#252A31',
        successHover: '#27A9B6',
        successDown: '#34B4C0',

        warning: '#C8981F',
        warningText: '#F4C65D',
        warningForeground: '#252A31',
        warningHover: '#D7A526',
        warningDown: '#E2B235',

        modalBg: 'rgba(0, 0, 0, 0.6)',
        shadowLight: 'rgba(0, 0, 0, 0.3)',
        shadowMedium: 'rgba(0, 0, 0, 0.4)',
    },
    font: {
        size: '16px',
    },
    shadow: {
        light: '0px 2px 4px rgba(0, 0, 0, 0.3)',
        medium: '0px 2px 10px rgba(0, 0, 0, 0.4)',
    },
    themeType: 'dark',
};

function useClTheme(): Theme {
    return useTheme() as Theme;
}

export {
    darkTheme,
    Theme as DefaultTheme,
    keyframes,
    css,
    ThemeContext,
    ThemeProvider,
    theme,
    useClTheme as useTheme,
    createGlobalStyle,
};
export default styled as ThemedStyledInterface<Theme>;
