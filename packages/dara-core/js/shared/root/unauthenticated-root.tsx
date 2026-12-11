import NProgress from 'nprogress';
import { type ReactNode, useEffect, useMemo, useRef } from 'react';
import { Outlet, useNavigation } from 'react-router';
import { RecoilURLSync } from 'recoil-sync';

import { type DefaultTheme, ThemeProvider } from '@darajs/styled-components';

import { GlobalStyle } from '@/global-styles';
import { type ModesConfigTheme, type SingleConfigTheme, isModesConfigTheme } from '@/types/core';

import { useConfig } from '../context/config-context';
import { useVariable } from '../interactivity';
import { PathParamSync, RouteMatchSync } from '../interactivity/persistence';
import { type ThemeModeState, ThemeModeContext, useDocumentScheme, useStoredThemeMode } from '../theme/theme-mode';
import { resolveTheme } from '../utils';
import useUrlSync from '../utils/use-url-sync';
import InsecureOriginBanner from './insecure-origin-banner';

function ThemeRoot(props: { children: ReactNode; state: ThemeModeState; theme: DefaultTheme }): JSX.Element {
    return (
        <ThemeModeContext.Provider value={props.state}>
            <ThemeProvider theme={props.theme}>
                <GlobalStyle />
                {props.children}
            </ThemeProvider>
        </ThemeModeContext.Provider>
    );
}

/** An app with one theme, which a Variable may swap at runtime */
function SingleThemeRoot(props: { children: ReactNode; configTheme: SingleConfigTheme }): JSX.Element {
    const [mainTheme] = useVariable(props.configTheme.main);
    const theme = useMemo(() => resolveTheme(mainTheme, props.configTheme.base), [props.configTheme.base, mainTheme]);
    const state = useMemo<ThemeModeState>(() => ({ switchable: false, scheme: theme.themeType }), [theme.themeType]);
    useDocumentScheme(theme.themeType);

    return (
        <ThemeRoot state={state} theme={theme}>
            {props.children}
        </ThemeRoot>
    );
}

/** An app with a light and a dark theme, picked by the viewer's mode */
function ModesThemeRoot(props: { children: ReactNode; configTheme: ModesConfigTheme }): JSX.Element {
    const { configTheme } = props;
    const [mode, scheme, setMode] = useStoredThemeMode(configTheme.default_mode);
    const theme = useMemo<DefaultTheme>(
        () => ({ ...resolveTheme(configTheme[scheme] as DefaultTheme, scheme), themeType: scheme }),
        [configTheme, scheme]
    );
    const state = useMemo<ThemeModeState>(
        () => ({ switchable: true, mode, scheme, setMode }),
        [mode, scheme, setMode]
    );
    useDocumentScheme(scheme, theme.colors.background);

    return (
        <ThemeRoot state={state} theme={theme}>
            {props.children}
        </ThemeRoot>
    );
}

/**
 * Resolves the app's theme for every route, including auth pages, and keeps `<html>` in step with it
 */
function StyleRoot(props: { children: ReactNode }): JSX.Element {
    const config = useConfig();

    if (isModesConfigTheme(config.theme)) {
        return <ModesThemeRoot configTheme={config.theme}>{props.children}</ModesThemeRoot>;
    }
    return <SingleThemeRoot configTheme={config.theme}>{props.children}</SingleThemeRoot>;
}

/**
 * Rendered around the entire router content, regardless of whether it's the authenticated content
 * or e.g. auth pages
 */
function UnauthenticatedRoot(): JSX.Element {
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
                    <StyleRoot>
                        <InsecureOriginBanner />
                        <Outlet />
                    </StyleRoot>
                </RecoilURLSync>
            </RouteMatchSync>
        </PathParamSync>
    );
}

export default UnauthenticatedRoot;
