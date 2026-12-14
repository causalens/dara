import { transparentize } from 'polished';
import { type ReactNode } from 'react';

import styled from '@darajs/styled-components';

import Link, { type LinkProps } from './link';

export const StyledMenuLink = styled(Link)`
    cursor: pointer;

    display: flex;
    gap: 0.5rem;
    align-items: center;

    width: auto;
    height: 3rem;
    padding: 0 1rem;
    border-radius: 1rem;

    font-size: 0.875rem;
    font-weight: 700;
    color: ${(props) => props.theme.colors.secondaryText};
    text-decoration: none;

    :hover {
        background: ${(props) => transparentize(0.9, props.theme.colors.secondary)};
    }

    :active {
        background: ${(props) => transparentize(0.8, props.theme.colors.secondary)};
    }

    svg {
        margin-right: 0.6rem;
        color: inherit;
    }

    &[aria-current] {
        color: ${(props) => props.theme.colors.secondaryForeground};
        background-color: ${(props) => props.theme.colors.secondary};
    }
`;

export default function MenuLink(props: LinkProps): ReactNode {
    return <StyledMenuLink {...props}>{props.children}</StyledMenuLink>;
}
