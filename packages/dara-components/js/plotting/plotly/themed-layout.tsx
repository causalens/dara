import mergeWith from 'lodash/mergeWith';
import type { Layout, Template } from 'plotly.js';

import { type DefaultTheme, theme as lightTheme } from '@darajs/styled-components';

const TRANSPARENT = 'rgba(0,0,0,0)';
const NEUTRAL_LINE = 'rgba(128,128,128,0.6)';

// Plotly merges Dara's light template with its own defaults before serialisation.
// Only replace those defaults and missing colours, preserving custom template overrides.
const light = lightTheme.colors;
const layoutDefaults: Record<string, string[]> = {
    color: [light.text, '#2a3f5f'],
    arrowcolor: ['#2a3f5f'],
    bgcolor: [light.grey2, '#E5ECF6', 'white'],
    backgroundcolor: ['#E5ECF6', 'white'],
    bordercolor: [light.grey5],
    gridcolor: [light.grey2, 'white'],
    lakecolor: ['white'],
    landcolor: ['#E5ECF6'],
    subunitcolor: ['white'],
    linecolor: ['white'],
    zerolinecolor: [light.grey3, 'white'],
    paper_bgcolor: ['rgba(255,255,255,0)', 'white'],
    plot_bgcolor: ['rgba(255,255,255,0)', '#E5ECF6', 'white'],
};

function mergeColors<T extends object>(source: T | undefined, dark: object, defaults: Record<string, string[]>): T {
    return mergeWith({}, source, dark, (current: unknown, next: unknown, key: string) => {
        if (typeof next !== 'string' || current == null) {
            return undefined;
        }
        return typeof current === 'string' && defaults[key]?.includes(current) ? next : current;
    });
}

// Table text inherits layout.font, but the table trace defaults to white fills even without a template.
type TableStyles = NonNullable<Template['data']>['table'];

function tableStyles(tables: TableStyles, { colors }: DefaultTheme): TableStyles {
    const line = { color: colors.grey3 };
    const dark = {
        header: { fill: { color: colors.grey1 }, line },
        cells: { fill: { color: colors.blue1 }, line },
    };
    return (tables?.length ? tables : [{}]).map((table) =>
        mergeColors(table, dark, { color: ['#C8D4E3', '#EBF0F8', 'white'] })
    );
}

/**
 * Chart chrome (text, grid, axes, legend, hover labels, background) in the colours of a theme.
 *
 * Trace colours are left alone: they carry meaning the figure's author chose.
 */
function chromeLayout(theme: DefaultTheme): object {
    const { colors } = theme;
    const font = { color: colors.text };
    const axis = {
        color: colors.grey5,
        gridcolor: colors.grey2,
        linecolor: colors.grey3,
        zerolinecolor: colors.grey3,
        tickcolor: colors.grey3,
        title: { font },
    };
    const sceneAxis = { ...axis, backgroundcolor: TRANSPARENT };

    return {
        paper_bgcolor: TRANSPARENT,
        plot_bgcolor: TRANSPARENT,
        font,
        title: { font },
        annotationdefaults: { arrowcolor: colors.grey5 },
        shapedefaults: { line: { color: colors.grey5 } },
        xaxis: axis,
        yaxis: axis,
        legend: { bgcolor: TRANSPARENT, font, title: { font } },
        hoverlabel: { bgcolor: colors.grey1, bordercolor: colors.grey3, font },
        coloraxis: { colorbar: { tickfont: font, title: { font }, outlinecolor: colors.grey3 } },
        scene: { xaxis: sceneAxis, yaxis: sceneAxis, zaxis: sceneAxis },
        polar: { bgcolor: TRANSPARENT, radialaxis: axis, angularaxis: axis },
        ternary: { bgcolor: TRANSPARENT, aaxis: axis, baxis: axis, caxis: axis },
        // Land and borders match the theme-neutral colours of Dara's Python template, for stock
        // Plotly templates. Lakes show the page background, as Plotly's white lakes do in light mode.
        geo: {
            bgcolor: TRANSPARENT,
            landcolor: 'rgba(128,128,128,0.2)',
            lakecolor: colors.background,
            subunitcolor: 'rgba(128,128,128,0.5)',
            countrycolor: NEUTRAL_LINE,
            coastlinecolor: NEUTRAL_LINE,
            framecolor: NEUTRAL_LINE,
        },
    };
}

/**
 * Restyle a Plotly layout for a dark theme.
 *
 * Figures arrive styled for light pages (Dara's Python `Plotly` applies a light template, and Python-side Plotly rejects
 * CSS `light-dark()` colours), so in a dark theme the chrome is rewritten here. It goes into the figure's template, not
 * the layout itself: Plotly applies template axes to every axis (`xaxis2`, ...), and colours the author set explicitly on
 * the layout still win. Light themes get the layout unchanged.
 *
 * @param layout the figure's layout
 * @param theme the theme in effect
 */
export function themedLayout(layout: Partial<Layout> | undefined, theme: DefaultTheme): Partial<Layout> | undefined {
    if (theme.themeType !== 'dark') {
        return layout;
    }

    const current = layout ?? {};
    const template = typeof current.template === 'object' && current.template !== null ? current.template : {};
    const templateLayout = mergeColors(template.layout, chromeLayout(theme), layoutDefaults);
    // Plotly's stock template asks for light Mapbox tiles; only that default is swapped
    if (templateLayout.mapbox?.style === 'light') {
        templateLayout.mapbox = { ...templateLayout.mapbox, style: 'dark' };
    }

    return {
        ...current,
        template: {
            ...template,
            data: { ...template.data, table: tableStyles(template.data?.table, theme) },
            layout: templateLayout,
        },
        // The mode bar is not templated; style it unless the author did
        modebar: {
            bgcolor: TRANSPARENT,
            color: theme.colors.grey4,
            activecolor: theme.colors.text,
            ...current.modebar,
        },
    };
}
