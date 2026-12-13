import { createContext, useContext, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { AtomEffect } from 'recoil';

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

export function parseMode(value: unknown): ThemeMode | null {
    return value === 'light' || value === 'dark' || value === 'system' ? value : null;
}

/**
 * Attach persistence to the variable itself so app actions, resets and ThemeSwitch
 * share one value. BrowserStore is session-scoped and starts after login.
 */
export function themeModeEffect(defaultMode: ThemeMode): AtomEffect<ThemeMode> {
    return ({ setSelf, onSet, trigger }) => {
        if (trigger === 'get') {
            try {
                const stored = parseMode(window.localStorage.getItem(THEME_MODE_STORAGE_KEY));
                if (stored) {
                    setSelf(stored);
                }
            } catch {
                // Storage may be unavailable. The variable still works in memory.
            }
        }

        onSet((value) => {
            const mode = parseMode(value);
            if (!mode) {
                setSelf(defaultMode);
            }
            try {
                window.localStorage.setItem(THEME_MODE_STORAGE_KEY, mode ?? defaultMode);
            } catch {
                // Keep the current choice for the lifetime of this page.
            }
        });

        const onStorage = (event: StorageEvent): void => {
            if (event.key === THEME_MODE_STORAGE_KEY) {
                setSelf(parseMode(event.newValue) ?? defaultMode);
            }
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    };
}

function subscribeToSystem(onChange: () => void): () => void {
    const media = window.matchMedia?.(DARK_QUERY);
    media?.addEventListener('change', onChange);
    return () => media?.removeEventListener('change', onChange);
}

function systemScheme(): ColorScheme {
    return window.matchMedia?.(DARK_QUERY).matches ? 'dark' : 'light';
}

const noSubscription = (): (() => void) => () => {};

/** OS changes affect the rendered scheme without overwriting the selected mode. */
export function useColorScheme(mode: ThemeMode): ColorScheme {
    return useSyncExternalStore(
        mode === 'system' ? subscribeToSystem : noSubscription,
        mode === 'system' ? systemScheme : () => mode
    );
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
