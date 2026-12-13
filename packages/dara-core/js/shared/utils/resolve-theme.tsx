import isNull from 'lodash/isNull';
import omitBy from 'lodash/omitBy';

import { type DefaultTheme, darkTheme, theme } from '@darajs/styled-components';

function isTheme(configTheme: string | Partial<DefaultTheme>): configTheme is Partial<DefaultTheme> {
    return typeof configTheme !== 'string';
}

/**
 * Resolve the theme passed from the backend. If the default values of 'default' or 'dark' are passed then return the
 * default themes from styled-components, otherwise pass back the custom theme scheme.
 *
 * @param configTheme - the config theme structure of the app
 */
export default function resolveTheme(
    configTheme: 'light' | 'dark' | Partial<DefaultTheme> | undefined,
    baseTheme?: 'light' | 'dark'
): DefaultTheme {
    if (!configTheme || configTheme === 'light') {
        return theme;
    }

    if (configTheme === 'dark') {
        return darkTheme;
    }

    if (isTheme(configTheme)) {
        const original: DefaultTheme = baseTheme === 'dark' ? darkTheme : theme;
        const colors = omitBy(configTheme.colors, isNull) as Partial<DefaultTheme['colors']>;

        // Match Palette.from_theme. Legacy themes used the accent itself for text.
        for (const role of ['primary', 'error', 'success', 'warning'] as const) {
            if (colors[role] !== undefined && colors[role] !== original.colors[role]) {
                colors[`${role}Text`] ??= colors[role];
            }
        }
        if (colors.grey4 !== undefined && colors.grey4 !== original.colors.grey4) {
            colors.mutedText ??= colors.grey4;
        }
        if (colors.blue1) {
            colors.secondaryForeground ??= colors.blue1;
            if (baseTheme !== 'dark') {
                colors.primaryForeground ??= colors.blue1;
                colors.errorForeground ??= colors.blue1;
                colors.successForeground ??= colors.blue1;
                colors.warningForeground ??= colors.blue1;
            }
        }

        return {
            ...original,
            ...omitBy(configTheme, isNull),
            colors: { ...original.colors, ...colors },
            font: {
                ...original.font,
                ...omitBy(configTheme.font, isNull),
            },
            shadow: {
                ...original.shadow,
                ...omitBy(configTheme.shadow, isNull),
            },
        };
    }
    // eslint-disable-next-line no-console
    console.warn('No valid theme was found. Defaulting to light theme.');
    return theme;
}
