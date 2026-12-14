import styled, { css } from '@darajs/styled-components';

import { MenuItem } from './menu';
import { StyledMenuLink } from './menu-link';

export const LogoutLink = styled.a.attrs({ href: '/logout' })`
    white-space: nowrap;
`;

export const frameSwitch = css`
    > [role='radiogroup'] {
        border-color: color-mix(in srgb, currentcolor 16%, transparent);
        background: color-mix(in srgb, ${({ theme }) => theme.colors.background} 65%, transparent);
    }

    > [role='radiogroup'] [aria-checked='true'] {
        color: var(--frame-accent);
        background: color-mix(in srgb, var(--frame-accent) 18%, transparent);
        box-shadow: none;
    }
`;

export const frameRow = css`
    display: flex;
    flex-shrink: 0;
    gap: 0.625rem;
    align-items: center;

    height: auto;
    min-height: 2.625rem;
    padding: 0.375rem var(--frame-inset);
    border-radius: 0.5rem;

    font-size: 0.875rem;
    font-weight: 400;
    color: inherit;
    text-decoration: none;
    overflow-wrap: anywhere;

    i {
        width: 1rem;
        margin-right: 0;
        text-align: center;
    }
`;

// Scope these defaults to frames with an enabled theme switch.
export const frameNavigation = css`
    --frame-accent: ${({ theme }) => (theme.themeType === 'dark' ? theme.colors.primaryText : theme.colors.secondaryText)};

    color: color-mix(in srgb, ${({ theme }) => theme.colors.text} 55%, ${({ theme }) => theme.colors.secondaryText});

    ${StyledMenuLink}, ${MenuItem}, ${LogoutLink} {
        ${frameRow}
        &:hover {
            background: color-mix(in srgb, currentcolor 7%, transparent);
        }

        &:focus-visible {
            outline: 2px solid var(--frame-accent);
            outline-offset: -2px;
        }

        &[aria-current],
        &:active {
            color: var(--frame-accent);
            background: color-mix(in srgb, currentcolor 14%, transparent);
        }
    }
`;
