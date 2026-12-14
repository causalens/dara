/**
 * Copyright 2023 Impulse Innovations Limited
 *
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { transparentize } from 'polished';
import { type ButtonHTMLAttributes, type ForwardedRef, forwardRef } from 'react';

import styled, { type DefaultTheme, useTheme } from '@darajs/styled-components';

import Spinner from '../spinner/spinner';

interface BaseButtonProps {
    $hasAnchor: boolean;
}

export const BaseButton = styled.button<BaseButtonProps>`
    cursor: ${(props) => (props.disabled ? 'not-allowed' : 'pointer')};
    user-select: none;

    display: flex;
    align-items: center;
    justify-content: center;

    height: 2.5rem;
    padding: ${(props) => (props.$hasAnchor ? 0 : '0 1rem')};
    padding: 0 1rem;
    border: none;
    border-radius: 0.25rem;

    font-size: 1rem;
    font-weight: 600;

    transition-timing-function: cubic-bezier(0.4, 0, 0.2, 1);
    transition-duration: 150ms;
    transition-property: color, background-color, border-color, text-decoration-color, fill, stroke;
`;

type OutlineRole = 'primary' | 'secondary' | 'error' | 'plain';

function getDisabledButtonStyle(theme: DefaultTheme, outline: boolean): string {
    const { colors, themeType } = theme;
    const dark = themeType === 'dark';
    return `
        color: ${dark ? colors.mutedText : colors.grey5};
        background-color: ${outline ? colors.blue1 : dark ? colors.grey1 : colors.grey2};
        ${outline ? `border: 1px solid ${colors.grey2};` : ''}
    `;
}

function getOutlinedButtonStyle(role: OutlineRole, disabled: boolean | undefined, theme: DefaultTheme): string {
    if (disabled) {
        return getDisabledButtonStyle(theme, true);
    }
    const { colors } = theme;
    const accent = role === 'plain' ? colors.grey6 : colors[role];
    if (theme.themeType === 'dark') {
        const foreground = role === 'plain' ? accent : colors[`${role}Text`];
        return `
            color: ${foreground};
            background-color: rgb(255 255 255 / 4.5%);
            border: 1px solid rgb(255 255 255 / 15%);

            :hover:not(:disabled), :focus-visible:not(:disabled) {
                background-color: rgb(255 255 255 / 7.5%);
            }

            :active:not(:disabled) {
                color: color-mix(in srgb, ${foreground}, ${colors.text} 20%);
                background-color: rgb(255 255 255 / 12%);
            }
        `;
    }

    return `
        color: ${accent};
        background-color: transparent;
        border: 1px solid ${accent};

        :hover:not(:disabled) {
            background-color: ${transparentize(0.9, accent)};
        }

        :active:not(:disabled) {
            background-color: ${transparentize(0.8, accent)};
        }
    `;
}

/**
 * Gets style for default button
 *
 * @param buttonColor background color for button
 * @param hoverColor background color when hovering
 * @param clickColor background color when clicking
 * @param disabled whether button is disabled
 * @param theme the current theme being used by the app
 * @param textColor foreground for this fill
 */
function getFilledButtonStyle(
    buttonColor: string,
    hoverColor: string,
    clickColor: string,
    disabled: boolean | undefined,
    theme: DefaultTheme,
    textColor: string
): string {
    if (disabled) {
        return getDisabledButtonStyle(theme, false);
    }
    return `
        color: ${textColor};

        background-color: ${buttonColor};

        :hover:not(:disabled) {
            background-color: ${hoverColor};
        }

        :active:not(:disabled) {
            background-color: ${clickColor};
        }
    `;
}

interface StyledButtonProps {
    outline?: boolean;
}

function filledButton(role: 'primary' | 'secondary' | 'error') {
    return styled(BaseButton)<StyledButtonProps>`
        ${({ theme, disabled, outline }) =>
            outline
                ? getOutlinedButtonStyle(role, disabled, theme)
                : getFilledButtonStyle(
                      theme.colors[role],
                      theme.colors[`${role}Hover`],
                      theme.colors[`${role}Down`],
                      disabled,
                      theme,
                      theme.colors[`${role}Foreground`]
                  )}
    `;
}

const GhostButton = styled(BaseButton)<StyledButtonProps>`
    ${(props) =>
        getFilledButtonStyle(
            'transparent',
            props.theme.colors.grey2,
            props.theme.colors.grey2,
            props.disabled,
            props.theme,
            props.theme.colors.mutedText
        )}

    ${({ theme }) =>
        theme.themeType === 'dark' &&
        `
        :hover:not(:disabled), :active:not(:disabled) {
            color: ${theme.colors.grey5};
        }
    `}
`;

const PlainButton = styled(BaseButton)<StyledButtonProps>`
    ${(props) =>
        props.outline
            ? getOutlinedButtonStyle('plain', props.disabled, props.theme)
            : getFilledButtonStyle(
                  'transparent',
                  props.theme.colors.grey1,
                  props.theme.colors.grey2,
                  props.disabled,
                  props.theme,
                  props.theme.colors.grey6
              )}
`;

const AnchorWrapper = styled.a`
    display: flex;
    align-items: center;
    justify-content: center;

    width: 100%;
    height: 100%;
    padding: 0 1rem;

    color: inherit;

    :hover,
    :active {
        color: inherit;
        text-decoration: none;
    }
`;

const StyledLoading = styled(Spinner)`
    padding: 1rem 2rem;
`;

type Styling = 'primary' | 'secondary' | 'error' | 'ghost' | 'plain';

/** Map of styling -> Button subclass */
const stylingMap = {
    error: filledButton('error'),
    ghost: GhostButton,
    plain: PlainButton,
    primary: filledButton('primary'),
    secondary: filledButton('secondary'),
} as const;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    autoFocus?: boolean;
    /** The label of the button, can be any react node */
    children: React.ReactNode;
    /** Standard react className property */
    className?: string;
    /** Optional property to disable the button */
    disabled?: boolean;
    /** Optional property to set filename to download; should be used together with href for downloads */
    download?: string;
    /** Optional href to navigate to, will swap the button element for an anchor */
    href?: string;
    /** Component id */
    id?: string;
    /** Optional flag to show a loading state - replace the text of the button with a spinner */
    loading?: boolean;
    /** Optional onClick handler, will be called when the button is pressed */
    onClick?: (e?: React.SyntheticEvent<HTMLButtonElement>) => void | Promise<void>;
    /** If true the button will have the outline look, otherwise by default it takes the filled style */
    outline?: boolean;
    /** Native react style property, can be used to fine tune the button appearance */
    style?: React.CSSProperties;
    /** The style of the button, accepts: primary, secondary or error. Defaults to primary */
    styling?: Styling;
}

/**
 * A simple button component, accepts a styling prop to switch between the available styles: primary, secondary,
 * error, success, ghost.
 *
 * @param {ButtonProps} props - the component props
 */
function Button(
    {
        autoFocus,
        children,
        className,
        disabled,
        download,
        href,
        loading,
        id,
        onClick,
        outline = false,
        style,
        styling = 'primary',
        type = 'button',
        ...props
    }: ButtonProps,
    ref: ForwardedRef<HTMLButtonElement>
): JSX.Element {
    const currentTheme = useTheme();
    const Component = stylingMap[styling];
    const spinnerColor =
        currentTheme.themeType === 'dark'
            ? currentTheme.colors.text
            : outline
              ? currentTheme.colors.grey2
              : currentTheme.colors.blue1;
    const content = loading ? <StyledLoading color={spinnerColor} /> : children;
    const wrappedContent = href ? (
        <AnchorWrapper download={download} href={href}>
            {content}
        </AnchorWrapper>
    ) : (
        content
    );

    return (
        <Component
            $hasAnchor={!!href}
            autoFocus={autoFocus}
            className={className}
            disabled={Boolean(disabled) || Boolean(loading)}
            id={id}
            onClick={onClick}
            outline={outline}
            style={style}
            type={type}
            {...props}
            ref={ref}
        >
            {wrappedContent}
        </Component>
    );
}

export default forwardRef(Button);
