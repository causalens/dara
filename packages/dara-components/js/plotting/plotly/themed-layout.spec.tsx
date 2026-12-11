import { describe, expect, it } from 'vitest';

import { darkTheme, theme } from '@darajs/styled-components';

import { themedLayout } from './themed-layout';

describe('themedLayout', () => {
    it('leaves layouts alone in a light theme', () => {
        const layout = { title: { text: 'Chart' } };
        expect(themedLayout(layout, theme)).toBe(layout);
        expect(themedLayout(undefined, theme)).toBeUndefined();
    });

    it('restyles the template chrome in a dark theme and keeps the rest', () => {
        const layout: any = {
            title: { text: 'Chart' },
            template: {
                data: { bar: [{ marker: { color: '#123456' } }] },
                layout: { font: { color: '#1E244D', family: 'Manrope' }, colorway: ['#111111'] },
            },
        };
        const themed: any = themedLayout(layout, darkTheme);

        expect(themed.title).toEqual({ text: 'Chart' });
        expect(themed.template.data).toBe(layout.template.data);
        expect(themed.template.layout.colorway).toEqual(['#111111']);
        expect(themed.template.layout.font).toEqual({ color: darkTheme.colors.text, family: 'Manrope' });
        expect(themed.template.layout.xaxis.gridcolor).toBe(darkTheme.colors.grey2);
        expect(themed.template.layout.paper_bgcolor).toBe('rgba(0,0,0,0)');
        // The input is not mutated
        expect(layout.template.layout.font.color).toBe('#1E244D');
    });

    it('keeps colours the author set on the layout and its mode bar', () => {
        const themed: any = themedLayout({ paper_bgcolor: 'white', modebar: { color: 'red' } } as any, darkTheme);
        expect(themed.paper_bgcolor).toBe('white');
        expect(themed.modebar.color).toBe('red');
        expect(themed.modebar.bgcolor).toBe('rgba(0,0,0,0)');
    });
});
