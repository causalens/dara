import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { getContrast, mix } from 'polished';
import { type ReactNode, useMemo } from 'react';

import { ThemeProvider, darkTheme, theme, useTheme } from '@darajs/styled-components';

import SideBarFrame from '../../js/components/side-bar-frame';
import NestedThemeProvider from '../../js/components/theme-provider';
import ThemeSwitch from '../../js/components/theme-switch';
import TopBarFrame from '../../js/components/top-bar-frame';
import { useVariable } from '../../js/shared/interactivity';
import { StyleRoot } from '../../js/shared/root/unauthenticated-root';
import {
    THEME_CHANGING_ATTRIBUTE,
    THEME_MODE_STORAGE_KEY,
    type ThemeModeState,
    ThemeModeContext,
    useDocumentScheme,
} from '../../js/shared/theme/theme-mode';
import resolveTheme from '../../js/shared/utils/resolve-theme';
import type { ModesConfigTheme, SingleVariable, ThemeMode } from '../../js/types';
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
        expect(theme.colors.primaryForeground).toBe('#FBFCFF');
        expect(darkTheme.colors.primaryForeground).toBe('#FFFFFF');
        expect(darkTheme.colors.errorForeground).toBe('#FFFFFF');
    });

    const fills = ['primary', 'secondary', 'error', 'success', 'warning'] as const;
    it.each(fills)('keeps text legible on the default dark %s fill', (role) => {
        const { colors } = darkTheme;
        for (const state of ['', 'Hover', 'Down'] as const) {
            expect(getContrast(colors[`${role}${state}`], colors[`${role}Foreground`])).toBeGreaterThanOrEqual(4.5);
        }
    });

    it.each(fills)('keeps %s labels legible on dark surfaces and tints', (role) => {
        const { colors } = darkTheme;
        const label = colors[`${role}Text`];
        for (const surface of [colors.background, colors.blue1, colors.grey1]) {
            expect(getContrast(label, surface)).toBeGreaterThanOrEqual(4.5);
            expect(getContrast(label, mix(0.12, colors[role], surface))).toBeGreaterThanOrEqual(4.5);
        }
    });

    it('keeps dark placeholders legible at rest and on the brighter hover surface', () => {
        const { colors } = darkTheme;
        expect(getContrast(colors.mutedText, colors.grey1)).toBeGreaterThanOrEqual(4.5);
        expect(getContrast(colors.grey5, colors.grey2)).toBeGreaterThanOrEqual(4.5);
    });

    it('resolves missing text roles from custom accents while preserving explicit choices', () => {
        const colors = {
            primary: '#123456',
            grey4: '#BCBCBC',
            error: '#654321',
            errorText: '#FFADAD',
            primaryText: null,
        };
        const resolved = resolveTheme({ colors } as any, 'dark').colors;
        expect(resolved.primaryText).toBe(colors.primary);
        expect(resolved.mutedText).toBe(colors.grey4);
        expect(resolved.errorText).toBe(colors.errorText);
        expect(resolved.successText).toBe(darkTheme.colors.successText);
        expect(resolved.primaryForeground).toBe(darkTheme.colors.primaryForeground);
    });

    it('keeps a legacy dark theme’s light secondary accent and its dark label together', () => {
        const colors = { secondary: '#CCDDEE', blue1: '#222233' };
        const resolved = resolveTheme({ colors } as any, 'dark').colors;
        expect(resolved.secondaryText).toBe(colors.secondary);
        expect(resolved.secondaryForeground).toBe(colors.blue1);
        const custom = { ...colors, secondaryText: '#BBCCDD', secondaryForeground: '#101014' };
        expect(resolveTheme({ colors: custom } as any, 'dark').colors).toMatchObject(custom);
    });

    it.each(fills)('resolves legacy and explicit %s foregrounds', (role) => {
        const field = `${role}Foreground` as const;
        const legacy = { colors: { blue1: '#ABCDEF', [field]: null } } as any;
        expect(resolveTheme(legacy, 'light').colors[field]).toBe('#ABCDEF');
        expect(resolveTheme(legacy, 'dark').colors[field]).toBe(darkTheme.colors[field]);

        const custom = { colors: { blue1: '#ABCDEF', [field]: '#123456' } } as any;
        expect(resolveTheme(custom, 'light').colors[field]).toBe('#123456');
        expect(resolveTheme(custom, 'dark').colors[field]).toBe('#123456');
    });
});

function ModeConsumer({ variable }: { variable: SingleVariable<ThemeMode> }): JSX.Element {
    const [value, setValue] = useVariable(variable);
    const { themeType } = useTheme();
    return (
        <button type="button" onClick={() => setValue('dark')}>
            {value}/{themeType}
        </button>
    );
}

function renderModes(uid: string, initial: ThemeMode): void {
    const variable = { __typename: 'Variable', uid, default: initial, nested: [] } satisfies SingleVariable<ThemeMode>;
    const config: ModesConfigTheme = {
        main: { ...variable, store: { __typename: '_ThemeModeStore' } },
        light: theme,
        dark: darkTheme,
    };
    render(
        <Wrapper>
            <StyleRoot configTheme={config}>
                <ThemeSwitch />
                <ModeConsumer variable={variable} />
            </StyleRoot>
        </Wrapper>
    );
}

describe('theme variable', () => {
    beforeEach(() => {
        window.localStorage.clear();
    });

    it('keeps System selected when the OS changes and shares updates with other consumers', () => {
        const system = mockSystemScheme(false);
        renderModes('mode-bidirectional', 'system');
        expect(screen.getByText('system/light')).toBeVisible();
        act(() => system.setDark(true));
        expect(screen.getByText('system/dark')).toBeVisible();
        expect(window.localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBeNull();

        fireEvent.click(screen.getByText('system/dark'));
        expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
        expect(window.localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe('dark');
        act(() => system.setDark(false));
        expect(screen.getByText('dark/dark')).toBeVisible();

        fireEvent.click(screen.getByRole('radio', { name: 'System' }));
        expect(screen.getByText('system/light')).toBeVisible();
        expect(window.localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe('system');
    });

    it('lets a mode variable starting at light switch to System and recover its initial value', () => {
        mockSystemScheme(true);
        renderModes('mode-initial-light', 'light');
        expect(screen.getByText('light/light')).toBeVisible();
        fireEvent.click(screen.getByRole('radio', { name: 'System' }));
        expect(screen.getByText('system/dark')).toBeVisible();
        act(() => {
            window.dispatchEvent(new StorageEvent('storage', { key: THEME_MODE_STORAGE_KEY, newValue: null }));
        });
        expect(screen.getByText('light/light')).toBeVisible();
    });

    it('loads the stored preference before rendering and syncs changes from other tabs', () => {
        window.localStorage.setItem(THEME_MODE_STORAGE_KEY, 'light');
        renderModes('mode-stored', 'dark');
        expect(screen.getByText('light/light')).toBeVisible();
        act(() => {
            window.dispatchEvent(new StorageEvent('storage', { key: THEME_MODE_STORAGE_KEY, newValue: 'dark' }));
        });
        expect(screen.getByText('dark/dark')).toBeVisible();
        expect(document.documentElement.dataset.theme).toBe('dark');
    });

    it('ignores an invalid stored preference', () => {
        window.localStorage.setItem(THEME_MODE_STORAGE_KEY, 'sepia');
        renderModes('mode-invalid', 'dark');
        expect(screen.getByText('dark/dark')).toBeVisible();
    });

    it('keeps legacy variables independent of stored preferences and the OS', () => {
        mockSystemScheme(true);
        window.localStorage.setItem(THEME_MODE_STORAGE_KEY, 'system');
        const variable: SingleVariable<'light' | 'dark'> = {
            __typename: 'Variable',
            default: 'light',
            uid: 'legacy-theme',
            nested: [],
        };
        render(
            <Wrapper>
                <StyleRoot configTheme={{ main: variable }}>
                    <ThemeSwitch />
                    <ModeConsumer variable={variable} />
                </StyleRoot>
            </Wrapper>
        );
        expect(screen.queryByRole('radiogroup')).toBeNull();
        fireEvent.click(screen.getByText('light/light'));
        expect(screen.getByText('dark/dark')).toBeVisible();
        expect(window.localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe('system');
    });
});

describe('nested themes', () => {
    it.each(['light', 'dark'] as const)('scopes adaptive CSS to a %s subtree', (scheme) => {
        const outer = scheme === 'dark' ? 'light' : 'dark';
        const { getByTestId } = render(
            <Wrapper>
                <StyleRoot configTheme={{ main: outer }}>
                    <div data-testid="themes">
                        <NestedThemeProvider theme={scheme}>{[]}</NestedThemeProvider>
                        <NestedThemeProvider theme={{}} base={scheme}>{[]}</NestedThemeProvider>
                    </div>
                </StyleRoot>
            </Wrapper>
        );
        const container = getByTestId('themes');
        expect(container.firstElementChild).toHaveStyle({ colorScheme: scheme });
        expect(container.lastElementChild).toHaveStyle({ colorScheme: scheme });
        expect(document.documentElement.style.colorScheme).toBe(outer);
    });

    it('prefers base over the deprecated base_theme alias', () => {
        const { getByTestId } = render(
            <Wrapper>
                <StyleRoot configTheme={{ main: 'light' }}>
                    <div data-testid="themes">
                        <NestedThemeProvider theme={{}} base_theme="dark">{[]}</NestedThemeProvider>
                        <NestedThemeProvider theme={{}} base="light" base_theme="dark">{[]}</NestedThemeProvider>
                    </div>
                </StyleRoot>
            </Wrapper>
        );
        const container = getByTestId('themes');
        expect(container.firstElementChild).toHaveStyle({ colorScheme: 'dark' });
        expect(container.lastElementChild).toHaveStyle({ colorScheme: 'light' });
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

describe('SideBarFrame', () => {
    const slot = { name: 'RawString', uid: 'slot', props: { content: '' } };
    const frame = <SideBarFrame content={slot} side_bar={slot} logo_position="top" theme_switch />;

    it('groups the switch with a single native logout link', () => {
        const setMode = vi.fn();
        render(
            <SwitchableHarness mode="light" setMode={setMode}>
                {frame}
            </SwitchableHarness>
        );
        expect(screen.getByText('Theme')).toBeVisible();
        fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
        expect(setMode).toHaveBeenCalledWith('dark');

        const logout = screen.getByRole('link', { name: 'Logout' });
        expect(logout).toHaveAttribute('href', '/logout');
        expect(logout.closest('button')).toBeNull();
    });

    it('omits the entire theme row for single-theme apps', () => {
        render(
            <Wrapper>
                <ThemeProvider theme={theme}>{frame}</ThemeProvider>
            </Wrapper>
        );
        expect(screen.queryByText('Theme')).toBeNull();
        expect(screen.queryByRole('radiogroup')).toBeNull();
        expect(screen.getByText('Logout')).toBeVisible();
    });
});

describe('TopBarFrame', () => {
    const slot = { name: 'RawString', uid: 'content', props: { content: 'Page' } };

    it('keeps the top bar usable without a menu and honours explicit dimensions', () => {
        const setMode = vi.fn();
        render(
            <SwitchableHarness mode="light" setMode={setMode}>
                <TopBarFrame content={slot} theme_switch top_bar_height="80px" top_bar_padding="12px" />
            </SwitchableHarness>
        );
        const logout = screen.getByRole('link', { name: 'Logout' });
        expect(logout).toHaveAttribute('href', '/logout');
        expect(logout.closest('button')).toBeNull();
        expect(logout.parentElement).toHaveStyle({ height: '80px', padding: '12px' });
        fireEvent.click(screen.getByRole('radio', { name: 'System' }));
        expect(setMode).toHaveBeenCalledWith('system');
    });

    it('retains the original bar in a single-theme app', () => {
        render(
            <Wrapper>
                <ThemeProvider theme={theme}>
                    <TopBarFrame
                        content={slot}
                        top_bar={{ name: 'RawString', uid: 'menu', props: { content: 'Menu' } }}
                        theme_switch
                    />
                </ThemeProvider>
            </Wrapper>
        );
        expect(screen.queryByRole('radiogroup')).toBeNull();
        expect(screen.getByText('Menu')).toBeVisible();
        expect(screen.getByText('Logout')).toBeVisible();
    });
});
