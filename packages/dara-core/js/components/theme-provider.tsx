import { useMemo } from 'react';

import { type DefaultTheme, ThemeProvider as StyledThemeProvider, default as styled } from '@darajs/styled-components';

import { injectCss, useComponentStyles } from '@/shared';
import DynamicComponent from '@/shared/dynamic-component/dynamic-component';
import { useVariable } from '@/shared/interactivity';
import resolveTheme from '@/shared/utils/resolve-theme';
import type { ColorScheme, ComponentInstance, StyledComponentProps, Variable } from '@/types';

type Theme = ColorScheme | Partial<DefaultTheme>;

interface ThemeProviderProps extends StyledComponentProps {
    theme: Variable<Theme> | Theme;
    /** Fills colours a partial theme leaves out; matches the Python component's `base` */
    base?: Variable<ColorScheme> | ColorScheme;
    /** @deprecated Use `base`, which the Python component sends. */
    base_theme?: Variable<ColorScheme> | ColorScheme;
    children: ComponentInstance[];
}

const StyledDiv = injectCss(styled.div`
    color-scheme: ${({ theme }) => theme.themeType};
`);

function ThemeProvider(props: ThemeProviderProps): JSX.Element {
    const [style, css] = useComponentStyles(props);
    const [mainTheme] = useVariable(props.theme);
    const [baseTheme] = useVariable(props.base ?? props.base_theme);
    const theme = useMemo(() => resolveTheme(mainTheme, baseTheme), [baseTheme, mainTheme]);

    return (
        <StyledThemeProvider theme={theme}>
            <StyledDiv style={{ fontSize: theme.font.size, ...style }} $rawCss={css}>
                {props.children.map((c) => (
                    <DynamicComponent component={c} key={c.uid} />
                ))}
            </StyledDiv>
        </StyledThemeProvider>
    );
}

export default ThemeProvider;
