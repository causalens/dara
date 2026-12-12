import { render } from '@testing-library/react';

import { ThemeProvider, theme } from '@darajs/styled-components';

import ButtonBar from '../button-bar/button-bar';
import Button from './button';

const colors = {
    ...theme.colors,
    primaryForeground: '#001122',
    secondaryForeground: '#223344',
    errorForeground: '#445566',
};

describe('button foregrounds', () => {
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
