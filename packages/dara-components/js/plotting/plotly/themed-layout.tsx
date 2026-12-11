import merge from 'lodash/merge';
import type { Layout } from 'plotly.js';

import { type DefaultTheme } from '@darajs/styled-components';

const TRANSPARENT = 'rgba(0,0,0,0)';

/**
 * Chart chrome (text, grid, axes, legend, hover labels, background) in the colours of a theme.
 *
 * Trace colours are left alone: they carry meaning the figure's author chose.
 */
function chromeLayout(theme: DefaultTheme): Record<string, any> {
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
        xaxis: axis,
        yaxis: axis,
        legend: { bgcolor: TRANSPARENT, font, title: { font } },
        hoverlabel: { bgcolor: colors.grey1, bordercolor: colors.grey3, font },
        coloraxis: { colorbar: { tickfont: font, title: { font }, outlinecolor: colors.grey3 } },
        scene: { xaxis: sceneAxis, yaxis: sceneAxis, zaxis: sceneAxis },
        polar: { bgcolor: TRANSPARENT, radialaxis: axis, angularaxis: axis },
        ternary: { bgcolor: TRANSPARENT, aaxis: axis, baxis: axis, caxis: axis },
        geo: { bgcolor: TRANSPARENT },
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

    const current: Record<string, any> = layout ?? {};
    const template = typeof current.template === 'object' && current.template !== null ? current.template : {};

    return {
        ...(current as Partial<Layout>),
        template: {
            ...template,
            layout: merge({}, template.layout, chromeLayout(theme)),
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
