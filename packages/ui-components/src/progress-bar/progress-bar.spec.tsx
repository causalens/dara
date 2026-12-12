import { render } from '@testing-library/react';

import { ThemeProvider, darkTheme } from '@darajs/styled-components';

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

    it('chooses contrasting labels for custom hex fills', () => {
        const { getByText } = render(
            <ThemeProvider theme={darkTheme}>
                <ProgressBar progress={[25, 75]} color={['#fff', '#000000']} />
            </ThemeProvider>
        );
        expect(getByText('25%').parentElement).toHaveStyle({ color: '#000' });
        expect(getByText('75%').parentElement).toHaveStyle({ color: '#fff' });
    });
});
