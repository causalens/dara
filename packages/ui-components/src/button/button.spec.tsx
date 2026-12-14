import { render } from '@testing-library/react';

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

    it('mutes disabled outlines in dark mode', () => {
        const { getByRole } = render(
            <ThemeProvider theme={darkTheme}>
                <Button styling="primary" outline disabled>
                    Run
                </Button>
            </ThemeProvider>
        );
        expect(getByRole('button')).toHaveStyle({ color: darkTheme.colors.grey3 });
    });
});
