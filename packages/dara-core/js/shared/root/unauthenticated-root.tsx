import NProgress from 'nprogress';
import { type ReactNode, useEffect, useMemo, useRef } from 'react';
import { Outlet, useNavigation } from 'react-router';
import { RecoilURLSync } from 'recoil-sync';

import { type DefaultTheme, ThemeProvider } from '@darajs/styled-components';

import { GlobalStyle } from '@/global-styles';
import { type ConfigTheme, type ThemeMode, isModesConfigTheme } from '@/types/core';

import { useConfig } from '../context/config-context';
import { useVariable } from '../interactivity';
import { PathParamSync, RouteMatchSync } from '../interactivity/persistence';
import {
    type ThemeModeState,
    ThemeModeContext,
    parseMode,
    useColorScheme,
    useDocumentScheme,
} from '../theme/theme-mode';
import { resolveTheme } from '../utils';
import useUrlSync from '../utils/use-url-sync';
import InsecureOriginBanner from './insecure-origin-banner';

/**
 * Both legacy themes and switchable pairs read the same main input. In a pair
 * the input is a writable mode variable, never a resolved theme definition.
 */
export function StyleRoot({ configTheme, children }: { configTheme: ConfigTheme; children: ReactNode }): JSX.Element {
    const [main, setMain] = useVariable<ThemeMode | DefaultTheme>(configTheme.main);
    const switchable = isModesConfigTheme(configTheme);
    const mode = switchable ? (parseMode(main) ?? configTheme.main.default) : 'light';
    const scheme = useColorScheme(mode);
    const theme = useMemo(() => {
        const source = switchable ? configTheme[scheme] : main === 'system' ? 'light' : main;
        const resolved = resolveTheme(source, switchable ? scheme : configTheme.base);
        return switchable ? { ...resolved, themeType: scheme } : resolved;
    }, [configTheme, main, scheme, switchable]);

    const state = useMemo<ThemeModeState>(
        () =>
            switchable
                ? { switchable: true, mode, scheme, setMode: setMain }
                : { switchable: false, scheme: theme.themeType },
        [mode, scheme, setMain, switchable, theme.themeType]
    );
    useDocumentScheme(state.scheme, state.switchable ? theme.colors.background : undefined);

    return (
        <ThemeModeContext.Provider value={state}>
            <ThemeProvider theme={theme}>
                <GlobalStyle />
                {children}
            </ThemeProvider>
        </ThemeModeContext.Provider>
    );
}

/**
 * Rendered around the entire router content, regardless of whether it's the authenticated content
 * or e.g. auth pages
 */
function UnauthenticatedRoot(): JSX.Element {
    const config = useConfig();
    const syncOptions = useUrlSync();
    const navigation = useNavigation();

    const progressRef = useRef<boolean>(false);
    const progressTimeout = useRef<NodeJS.Timeout | null>(null);

    useEffect(() => {
        // create a bar when state becomes loading or submitting
        if (!progressRef.current && (navigation.state === 'loading' || navigation.state === 'submitting')) {
            progressTimeout.current = setTimeout(() => NProgress.start(), 250);
            progressRef.current = true;
        }

        // if there is a bar and we're idle, mark it as done
        if (progressRef.current && navigation.state === 'idle') {
            if (progressTimeout.current) {
                clearTimeout(progressTimeout.current);
                progressTimeout.current = null;
            }
            progressRef.current = false;
            if (NProgress.isStarted()) {
                NProgress.done();
            }
        }
    }, [navigation.state]);

    return (
        <PathParamSync>
            <RouteMatchSync>
                <RecoilURLSync {...syncOptions}>
                    <StyleRoot configTheme={config.theme}>
                        <InsecureOriginBanner />
                        <Outlet />
                    </StyleRoot>
                </RecoilURLSync>
            </RouteMatchSync>
        </PathParamSync>
    );
}

export default UnauthenticatedRoot;
