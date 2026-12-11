import { createGlobalStyle } from '@darajs/styled-components';

import { THEME_CHANGING_ATTRIBUTE } from './shared/theme/theme-mode';

/**
 * Global theme-dependent styles
 */
export const GlobalStyle = createGlobalStyle`
/* stylelint-disable selector-id-pattern */
html,
body,
#dara_root {
    font-size: ${(props) => props.theme.font.size};
}

/* While the colour scheme changes, stop transitions so the page switches in one frame */
html[${THEME_CHANGING_ATTRIBUTE}] *,
html[${THEME_CHANGING_ATTRIBUTE}] *::before,
html[${THEME_CHANGING_ATTRIBUTE}] *::after {
    transition: none !important;
}
`;
