import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { ColorScheme, ThemeMode } from '@/types/core';

/**
 * `localStorage` key holding the viewer's mode. The inline script in Dara's HTML template
 * (`dara/core/visual/themes/bootstrap.py`) reads the same key before the app loads.
 */
export const THEME_MODE_STORAGE_KEY = 'dara-theme-mode';

/** Attribute set on `<html>` for a moment while the scheme changes, to freeze transitions */
export const THEME_CHANGING_ATTRIBUTE = 'data-theme-changing';

const DARK_QUERY = '(prefers-color-scheme: dark)';
const FREEZE_MS = 220;

/**
 * The theme mode as seen by components.
 *
 * An app with a single theme is not switchable: it only reports the scheme of that theme. An app configured with
 * `set_theme(light=..., dark=..., default_mode=...)` is switchable and exposes the viewer's mode and a setter.
 */
export type ThemeModeState =
    | { switchable: false; scheme: ColorScheme }
    | { switchable: true; mode: ThemeMode; scheme: ColorScheme; setMode: (mode: ThemeMode) => void };

export const ThemeModeContext = createContext<ThemeModeState>({ switchable: false, scheme: 'light' });

/** Read the app's theme mode; see `ThemeModeState`. */
export function useThemeMode(): ThemeModeState {
    return useContext(ThemeModeContext);
}

function parseMode(value: string | null): ThemeMode | null {
    return value === 'light' || value === 'dark' || value === 'system' ? value : null;
}

/** Read the viewer's stored mode, falling back to `fallback` when there is none or storage is unavailable. */
export function readStoredMode(fallback: ThemeMode): ThemeMode {
    try {
        return parseMode(window.localStorage.getItem(THEME_MODE_STORAGE_KEY)) ?? fallback;
    } catch {
        return fallback;
    }
}

function writeStoredMode(mode: ThemeMode): void {
    try {
        window.localStorage.setItem(THEME_MODE_STORAGE_KEY, mode);
    } catch {
        // Private browsing or blocked storage: the choice lasts until reload
    }
}

function systemScheme(): ColorScheme {
    return window.matchMedia?.(DARK_QUERY).matches ? 'dark' : 'light';
}

/**
 * Hold the viewer's mode: starts from storage (or `defaultMode`), persists changes, and follows changes made in other
 * tabs. Returns the mode, the scheme it resolves to (following the OS for `system`), and a setter.
 */
export function useStoredThemeMode(defaultMode: ThemeMode): [ThemeMode, ColorScheme, (mode: ThemeMode) => void] {
    const [mode, setModeState] = useState<ThemeMode>(() => readStoredMode(defaultMode));
    const [system, setSystem] = useState<ColorScheme>(systemScheme);

    useEffect(() => {
        const media = window.matchMedia?.(DARK_QUERY);
        if (!media) {
            return undefined;
        }
        const sync = (): void => setSystem(media.matches ? 'dark' : 'light');
        sync();
        media.addEventListener('change', sync);
        return () => media.removeEventListener('change', sync);
    }, []);

    useEffect(() => {
        const onStorage = (event: StorageEvent): void => {
            if (event.key === THEME_MODE_STORAGE_KEY) {
                setModeState(parseMode(event.newValue) ?? defaultMode);
            }
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, [defaultMode]);

    const setMode = useCallback((next: ThemeMode) => {
        writeStoredMode(next);
        setModeState(next);
    }, []);

    return [mode, mode === 'system' ? system : mode, setMode];
}

/**
 * Put the scheme in effect on `<html>`: `data-theme` for CSS selectors and `color-scheme` so `light-dark()` colours
 * (such as Python's `CurrentTheme`) and native controls follow it. When `background` is given it also paints `<html>`,
 * taking over from the inline script that did so before the app loaded.
 *
 * Changing the scheme freezes CSS transitions for a moment so the page switches in one frame instead of fading
 * piecemeal.
 *
 * @param scheme the scheme in effect
 * @param background the theme's background colour, for apps with switchable modes
 */
export function useDocumentScheme(scheme: ColorScheme, background?: string): void {
    const previous = useRef<ColorScheme | null>(null);
    const unfreezeTimer = useRef<number | undefined>(undefined);

    useLayoutEffect(() => {
        const root = document.documentElement;
        if (previous.current !== null && previous.current !== scheme) {
            root.setAttribute(THEME_CHANGING_ATTRIBUTE, '');
            window.clearTimeout(unfreezeTimer.current);
            unfreezeTimer.current = window.setTimeout(() => root.removeAttribute(THEME_CHANGING_ATTRIBUTE), FREEZE_MS);
        }
        previous.current = scheme;
        root.dataset.theme = scheme;
        root.style.colorScheme = scheme;
        if (background) {
            root.style.backgroundColor = background;
        }
    }, [scheme, background]);

    useEffect(
        () => () => {
            window.clearTimeout(unfreezeTimer.current);
            document.documentElement.removeAttribute(THEME_CHANGING_ATTRIBUTE);
        },
        []
    );
}
