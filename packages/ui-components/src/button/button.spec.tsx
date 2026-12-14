import { render } from '@testing-library/react';
import { getContrast } from 'polished';

import { ThemeProvider, darkTheme, theme } from '@darajs/styled-components';

import ButtonBar from '../button-bar/button-bar';
import Button from './button';

const colors = {
    ...theme.colors,
    primaryForeground: '#001122',
    secondaryForeground: '#223344',
    errorForeground: '#445566',
};

describe('button foregrounds', () => {
    it.each(['primary', 'secondary'] as const)('pairs dark %s button bar labels with their backgrounds', (role) => {
        const { getByText } = render(
            <ThemeProvider theme={darkTheme}>
                <ButtonBar
                    styling={role}
                    items={[
                        { label: 'Day', value: 'd' },
                        { label: 'Week', value: 'w' },
                    ]}
                />
            </ThemeProvider>
        );
        expect(getByText('Day')).toHaveStyle({ color: darkTheme.colors[`${role}Foreground`] });
        expect(getByText('Week')).toHaveStyle({ color: darkTheme.colors[`${role}Text`] });
    });

    it('keeps the dark secondary fill distinct from lavender text on neutral surfaces', () => {
        const { getByRole } = render(
            <ThemeProvider theme={darkTheme}>
                <Button styling="secondary">Cancel</Button>
            </ThemeProvider>
        );
        expect(getByRole('button')).toHaveStyle({ backgroundColor: '#4C557C', color: '#FBFCFF' });
        expect(darkTheme.colors.secondaryText).toBe('#BEC5EE');
    });

    it.each(['primary', 'secondary', 'error'] as const)('pairs the %s fill with its own foreground', (role) => {
        const { getByRole } = render(
            <ThemeProvider theme={{ ...theme, colors }}>
                <Button styling={role}>Save</Button>
            </ThemeProvider>
        );
        expect(getByRole('button')).toHaveStyle({ backgroundColor: colors[role], color: colors[`${role}Foreground`] });
    });

    it.each(['primary', 'secondary'] as const)('uses the %s foreground only on the selected item', (role) => {
        const { getByText } = render(
            <ThemeProvider theme={{ ...theme, colors }}>
                <ButtonBar
                    styling={role}
                    items={[
                        { label: 'Day', value: 'd' },
                        { label: 'Week', value: 'w' },
                    ]}
                />
            </ThemeProvider>
        );
        expect(getByText('Day')).toHaveStyle({ color: colors[`${role}Foreground`] });
        expect(getByText('Week')).toHaveStyle({ color: colors[role] });
    });
});

describe('outlined buttons', () => {
    it.each(['primary', 'secondary', 'error'] as const)('uses %s text on a dark outline', (role) => {
        const { getByRole } = render(
            <ThemeProvider theme={darkTheme}>
                <Button styling={role} outline>
                    Action
                </Button>
            </ThemeProvider>
        );
        expect(getByRole('button')).toHaveStyle({ color: darkTheme.colors[`${role}Text`] });
    });

    it.each(['primary', 'secondary', 'error', 'plain'] as const)('gives %s a subtle dark surface', (styling) => {
        const { getByRole } = render(
            <ThemeProvider theme={darkTheme}>
                <Button styling={styling} outline>
                    Action
                </Button>
            </ThemeProvider>
        );
        expect(getByRole('button')).toHaveStyle({
            backgroundColor: 'rgba(255, 255, 255, 0.045)',
            borderColor: 'rgba(255, 255, 255, 0.15)',
        });
    });

    it('keeps light outlines transparent with the action colour', () => {
        const { getByRole } = render(
            <ThemeProvider theme={theme}>
                <Button styling="error" outline>
                    Archive
                </Button>
            </ThemeProvider>
        );
        expect(getByRole('button')).toHaveStyle({ backgroundColor: 'rgba(0, 0, 0, 0)', color: theme.colors.error });
    });
});

describe.each([theme, darkTheme])('disabled buttons in $themeType mode', (palette) => {
    function expectReadable(button: HTMLElement): void {
        expect(button).toBeDisabled();
        const { color, backgroundColor } = getComputedStyle(button);
        expect(getContrast(color, backgroundColor)).toBeGreaterThanOrEqual(4.5);
    }

    it.each(['primary', 'secondary', 'error', 'ghost', 'plain'] as const)(
        'keeps the disabled %s label readable',
        (styling) => {
            const { getByRole } = render(
                <ThemeProvider theme={palette}>
                    <Button styling={styling} disabled>
                        Run
                    </Button>
                </ThemeProvider>
            );
            expectReadable(getByRole('button'));
        }
    );

    it('keeps an outline distinct from a filled button', () => {
        const { getByRole } = render(
            <ThemeProvider theme={palette}>
                <Button outline disabled>
                    Run
                </Button>
            </ThemeProvider>
        );
        const button = getByRole('button');
        expectReadable(button);
        expect(button).toHaveStyle({ borderColor: palette.colors.grey2, backgroundColor: palette.colors.blue1 });
    });

    it('keeps both button bar labels legible and the selection visible', () => {
        const { getAllByRole } = render(
            <ThemeProvider theme={palette}>
                <ButtonBar
                    disabled
                    items={[
                        { label: 'Day', value: 'd' },
                        { label: 'Week', value: 'w' },
                    ]}
                />
            </ThemeProvider>
        );
        const [day, week] = getAllByRole('button');
        expectReadable(day);
        expectReadable(week);
        expect(getComputedStyle(day).backgroundColor).not.toBe(getComputedStyle(week).backgroundColor);
    });
});
