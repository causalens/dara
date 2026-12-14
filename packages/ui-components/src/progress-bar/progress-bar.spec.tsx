import { render } from '@testing-library/react';

import { ThemeProvider, darkTheme, theme } from '@darajs/styled-components';

import ProgressBar from './progress-bar';

describe('progress bar foregrounds', () => {
    it('keeps each fill and foreground paired when sorting segments', () => {
        const colors = { ...darkTheme.colors, successForeground: '#123456', warningForeground: '#654321' };
        const { getByText } = render(
            <ThemeProvider theme={{ ...darkTheme, colors }}>
                <ProgressBar progress={[30, 90, 60, 10]} />
            </ThemeProvider>
        );
        const roles = ['primary', 'success', 'warning', 'error'] as const;
        roles.forEach((role, index) => {
            const label = ['30%', '90%', '60%', '10%'][index];
            expect(getByText(label).parentElement).toHaveStyle({
                backgroundColor: colors[role],
                color: colors[`${role}Foreground`],
            });
        });
    });

    it('keeps the light theme label colour on custom hex fills', () => {
        const { getByText } = render(
            <ThemeProvider theme={theme}>
                <ProgressBar progress={50} color="#3796F6" />
            </ThemeProvider>
        );
        expect(getByText('50%').parentElement).toHaveStyle({ backgroundColor: '#3796F6', color: theme.colors.blue1 });
    });

    it.each([{ color: '#123456' }, { color: ['#123456'] }])(
        'uses primary for segments missing from a custom colour selection ($color)',
        ({ color }) => {
            const { getByText } = render(
                <ThemeProvider theme={theme}>
                    <ProgressBar progress={[25, 75]} color={color} />
                </ThemeProvider>
            );
            expect(getByText('25%').parentElement).toHaveStyle({ backgroundColor: '#123456' });
            expect(getByText('75%').parentElement).toHaveStyle({ backgroundColor: theme.colors.primary });
        }
    );

    it('chooses contrasting labels for custom hex fills in dark mode', () => {
        const { getByText } = render(
            <ThemeProvider theme={darkTheme}>
                <ProgressBar progress={[25, 75]} color={['#fff', '#000000']} />
            </ThemeProvider>
        );
        expect(getByText('25%').parentElement).toHaveStyle({ color: '#000' });
        expect(getByText('75%').parentElement).toHaveStyle({ color: '#fff' });
    });
});
