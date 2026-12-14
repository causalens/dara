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
        expect(themed.template.data.bar).toBe(layout.template.data.bar);
        expect(themed.template.layout.colorway).toEqual(['#111111']);
        expect(themed.template.layout.font).toEqual({ color: darkTheme.colors.text, family: 'Manrope' });
        expect(themed.template.layout.xaxis.gridcolor).toBe(darkTheme.colors.grey2);
        expect(themed.template.layout.paper_bgcolor).toBe('rgba(0,0,0,0)');
        // The input is not mutated
        expect(layout.template.layout.font.color).toBe('#1E244D');
    });

    it('supplies dark table defaults when Plotly would otherwise use white cells', () => {
        const themed: any = themedLayout(undefined, darkTheme);
        const { colors } = darkTheme;
        expect(themed.template.layout.font.color).toBe(colors.text);
        expect(themed.template.data.table).toMatchObject([
            {
                header: { fill: { color: colors.grey1 }, line: { color: colors.grey3 } },
                cells: { fill: { color: colors.blue1 }, line: { color: colors.grey3 } },
            },
        ]);
    });

    it('adapts stock Plotly table colours, arrows and shape outlines without mutating the template', () => {
        const table = {
            type: 'table',
            header: { fill: { color: '#C8D4E3' }, line: { color: 'white' }, height: 40 },
            cells: { fill: { color: '#EBF0F8' }, line: { color: 'white' } },
        };
        const layout: any = {
            template: {
                data: { table: [table] },
                layout: {
                    annotationdefaults: { arrowcolor: '#2a3f5f', arrowwidth: 2 },
                    shapedefaults: { line: { color: '#2a3f5f' } },
                },
            },
        };
        const { colors } = darkTheme;
        const themed: any = themedLayout(layout, darkTheme);
        expect(themed.template.data.table[0]).toMatchObject({
            header: { fill: { color: colors.grey1 }, line: { color: colors.grey3 }, height: 40 },
            cells: { fill: { color: colors.blue1 }, line: { color: colors.grey3 } },
        });
        expect(themed.template.layout.annotationdefaults).toMatchObject({ arrowcolor: colors.grey5, arrowwidth: 2 });
        expect(themed.template.layout.shapedefaults.line.color).toBe(colors.grey5);
        expect(table.cells.fill.color).toBe('#EBF0F8');
    });

    it('preserves custom colours and cycles through all table styles in a template', () => {
        const custom = {
            font: { color: '#00AA00' },
            xaxis: { gridcolor: 'cyan' },
            hoverlabel: { bgcolor: 'red' },
            annotationdefaults: { arrowcolor: 'orange' },
            shapedefaults: { line: { color: 'purple' } },
        };
        const cells = { fill: { color: ['red', 'green'] }, font: { color: 'yellow' } };
        const header = { fill: { color: '#123456' }, line: { color: '#abcdef' } };
        const layout: any = { template: { layout: custom, data: { table: [{ cells }, { header }] } } };
        const themed: any = themedLayout(layout, darkTheme);
        expect(themed.template.layout).toMatchObject(custom);
        expect(themed.template.data.table).toMatchObject([
            { cells, header: { fill: { color: darkTheme.colors.grey1 } } },
            { header, cells: { fill: { color: darkTheme.colors.blue1 } } },
        ]);
    });

    it('replaces stock Plotly map colours and Mapbox tiles, keeping custom choices', () => {
        const stock: any = {
            template: {
                layout: {
                    geo: { bgcolor: 'white', landcolor: '#E5ECF6', lakecolor: 'white', subunitcolor: 'white' },
                    mapbox: { style: 'light' },
                },
            },
        };
        const themed: any = themedLayout(stock, darkTheme);
        const line = 'rgba(128,128,128,0.6)';
        expect(themed.template.layout.geo).toEqual({
            bgcolor: 'rgba(0,0,0,0)',
            landcolor: 'rgba(128,128,128,0.2)',
            lakecolor: darkTheme.colors.background,
            subunitcolor: 'rgba(128,128,128,0.5)',
            countrycolor: line,
            coastlinecolor: line,
            framecolor: line,
        });
        expect(themed.template.layout.mapbox).toEqual({ style: 'dark' });
        expect(stock.template.layout.mapbox.style).toBe('light');

        const custom: any = {
            template: { layout: { geo: { landcolor: 'tan' }, mapbox: { style: 'carto-positron' } } },
        };
        const kept: any = themedLayout(custom, darkTheme);
        expect(kept.template.layout.geo.landcolor).toBe('tan');
        expect(kept.template.layout.mapbox.style).toBe('carto-positron');
    });

    it('keeps colours the author set on the layout and its mode bar', () => {
        const themed: any = themedLayout({ paper_bgcolor: 'white', modebar: { color: 'red' } } as any, darkTheme);
        expect(themed.paper_bgcolor).toBe('white');
        expect(themed.modebar.color).toBe('red');
        expect(themed.modebar.bgcolor).toBe('rgba(0,0,0,0)');
    });
});
