import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { type ReactNode, useMemo } from 'react';

import { ThemeProvider, darkTheme, theme } from '@darajs/styled-components';

import ThemeSwitch from '../../js/components/theme-switch';
import {
    THEME_CHANGING_ATTRIBUTE,
    THEME_MODE_STORAGE_KEY,
    type ThemeModeState,
    ThemeModeContext,
    useDocumentScheme,
    useStoredThemeMode,
} from '../../js/shared/theme/theme-mode';
import resolveTheme from '../../js/shared/utils/resolve-theme';
import type { ThemeMode } from '../../js/types';
import { Wrapper } from './utils';

/** A controllable `prefers-color-scheme: dark` media query */
function mockSystemScheme(initiallyDark: boolean): { setDark: (dark: boolean) => void } {
    let dark = initiallyDark;
    const listeners = new Set<() => void>();
    const media = {
        get matches() {
            return dark;
        },
        addEventListener: (_: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    };
    window.matchMedia = vi.fn().mockReturnValue(media);
    return {
        setDark: (next: boolean) => {
            dark = next;
            listeners.forEach((listener) => listener());
        },
    };
}

describe('resolveTheme', () => {
    it('keeps the built-in themes as they are', () => {
        expect(resolveTheme('light')).toBe(theme);
        expect(resolveTheme('dark')).toBe(darkTheme);
        expect(theme.colors.onPrimary).toBe('#FBFCFF');
        expect(darkTheme.colors.onPrimary).toBe('#FFFFFF');
    });

    it("uses a custom light theme's blue1 for text on primary, as before onPrimary existed", () => {
        const custom = { colors: { blue1: '#ABCDEF', onPrimary: null } } as any;
        expect(resolveTheme(custom, 'light').colors.onPrimary).toBe('#ABCDEF');
    });

    it('prefers an explicit onPrimary, and does not borrow blue1 for dark themes', () => {
        expect(
            resolveTheme({ colors: { blue1: '#ABCDEF', onPrimary: '#000000' } } as any, 'light').colors.onPrimary
        ).toBe('#000000');
        expect(resolveTheme({ colors: { blue1: '#ABCDEF' } } as any, 'dark').colors.onPrimary).toBe('#FFFFFF');
    });
});

describe('useStoredThemeMode', () => {
    beforeEach(() => {
        window.localStorage.clear();
    });

    it('starts from the default mode and follows the OS for system', () => {
        const system = mockSystemScheme(false);
        const { result } = renderHook(() => useStoredThemeMode('system'));
        expect(result.current.slice(0, 2)).toEqual(['system', 'light']);

        act(() => system.setDark(true));
        expect(result.current.slice(0, 2)).toEqual(['system', 'dark']);
    });

    it('prefers the stored mode and persists changes', () => {
        mockSystemScheme(true);
        window.localStorage.setItem(THEME_MODE_STORAGE_KEY, 'light');
        const { result } = renderHook(() => useStoredThemeMode('system'));
        expect(result.current.slice(0, 2)).toEqual(['light', 'light']);

        act(() => result.current[2]('dark'));
        expect(result.current.slice(0, 2)).toEqual(['dark', 'dark']);
        expect(window.localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe('dark');
    });

    it('ignores a stored value that is not a mode', () => {
        mockSystemScheme(false);
        window.localStorage.setItem(THEME_MODE_STORAGE_KEY, 'sepia');
        const { result } = renderHook(() => useStoredThemeMode('dark'));
        expect(result.current[0]).toBe('dark');
    });
});

describe('useDocumentScheme', () => {
    it('puts the scheme on <html> and freezes transitions only when it changes', () => {
        const root = document.documentElement;
        const { rerender } = renderHook(
            ({ scheme }) => useDocumentScheme(scheme, scheme === 'dark' ? '#111' : '#fff'),
            {
                initialProps: { scheme: 'light' as 'light' | 'dark' },
            }
        );
        expect(root.dataset.theme).toBe('light');
        expect(root.style.colorScheme).toBe('light');
        expect(root.hasAttribute(THEME_CHANGING_ATTRIBUTE)).toBe(false);

        rerender({ scheme: 'dark' });
        expect(root.dataset.theme).toBe('dark');
        expect(root.style.colorScheme).toBe('dark');
        expect(root.style.backgroundColor).toBe('rgb(17, 17, 17)');
        expect(root.hasAttribute(THEME_CHANGING_ATTRIBUTE)).toBe(true);
    });
});

function SwitchableHarness(props: {
    children: ReactNode;
    mode: ThemeMode;
    setMode: (mode: ThemeMode) => void;
}): JSX.Element {
    const state = useMemo<ThemeModeState>(
        () => ({
            switchable: true,
            mode: props.mode,
            scheme: props.mode === 'dark' ? 'dark' : 'light',
            setMode: props.setMode,
        }),
        [props.mode, props.setMode]
    );
    return (
        <Wrapper>
            <ThemeProvider theme={theme}>
                <ThemeModeContext.Provider value={state}>{props.children}</ThemeModeContext.Provider>
            </ThemeProvider>
        </Wrapper>
    );
}

describe('ThemeSwitch', () => {
    it('renders nothing in an app with a single theme', () => {
        const { container } = render(
            <Wrapper>
                <ThemeProvider theme={theme}>
                    <ThemeSwitch />
                </ThemeProvider>
            </Wrapper>
        );
        expect(container.querySelector('[role=radiogroup]')).toBeNull();
    });

    it('shows the current mode and sets a new one', () => {
        const setMode = vi.fn();
        render(
            <SwitchableHarness mode="system" setMode={setMode}>
                <ThemeSwitch />
            </SwitchableHarness>
        );
        expect(screen.getByRole('radio', { name: 'System' })).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'false');

        fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
        expect(setMode).toHaveBeenCalledWith('dark');

        // One tab stop, and arrow keys move the selection
        expect(screen.getByRole('radio', { name: 'System' })).toHaveAttribute('tabindex', '0');
        expect(screen.getByRole('radio', { name: 'Light' })).toHaveAttribute('tabindex', '-1');
        fireEvent.keyDown(screen.getByRole('radio', { name: 'System' }), { key: 'ArrowLeft' });
        expect(setMode).toHaveBeenLastCalledWith('light');
    });
});
