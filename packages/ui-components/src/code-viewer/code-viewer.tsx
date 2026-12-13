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
import Highlight, { type Language, defaultProps } from 'prism-react-renderer';
import nightOwlLight from 'prism-react-renderer/themes/nightOwlLight';
import vsDark from 'prism-react-renderer/themes/vsDark';
import { useEffect, useState } from 'react';

import styled, { darkTheme, theme, useTheme } from '@darajs/styled-components';
import { Check, Copy } from '@darajs/ui-icons';
import { copyToClipboard } from '@darajs/ui-utils';

import { type InteractiveComponentProps } from '../types';
import githubDark from './github-dark';

/**
 * How the block is drawn: `light` and `dark` are the fixed looks for an explicit `codeTheme`; `app-dark` follows a dark
 * app theme, as a recessed panel in the page's own colours (after Nara) instead of a fixed grey box.
 */
type CodeLook = 'light' | 'dark' | 'app-dark';

const CodeViewerContainer = styled.div<{ $look: CodeLook }>`
    display: flex;
    flex: 1 1 100%;
    flex-direction: column;
    color: ${(props) => props.theme.colors.mutedText};

    ${(props) =>
        props.$look === 'app-dark'
            ? `
        overflow: hidden;
        border: 1px solid ${props.theme.colors.grey1};
        border-radius: 0.25rem;
        background-color: ${props.theme.colors.background};
    `
            : ''}
`;

const TopBar = styled.div<{ $look: CodeLook }>`
    display: flex;
    align-items: center;
    justify-content: space-between;

    padding: 0.5rem 1rem;
    border-radius: 0.25rem 0.25rem 0 0;

    font-size: 0.875rem;

    ${(props) => {
        if (props.$look === 'app-dark') {
            return `border-bottom: 1px solid ${props.theme.colors.grey1};`;
        }
        const palette = props.$look === 'light' ? theme.colors : darkTheme.colors;
        return `
            background-color: ${palette.blue2} !important;
            color: ${props.theme.themeType === 'dark' && props.$look === 'light' ? palette.grey5 : palette.mutedText};
        `;
    }}
`;

const CopyToClipboardContainer = styled.span<{ $look: CodeLook }>`
    :hover {
        color: ${({ $look, theme: appTheme }) => ($look === 'light' ? theme : $look === 'dark' ? darkTheme : appTheme).colors.grey5};
    }

    :active {
        color: ${({ $look, theme: appTheme }) => ($look === 'light' ? theme : $look === 'dark' ? darkTheme : appTheme).colors.grey6};
    }
`;

export enum CodeComponentThemes {
    DARK = 'dark',
    LIGHT = 'light',
}

export interface CodeViewerProps extends InteractiveComponentProps<string> {
    /** the language the code string is written in */
    language: Language;
    /** The code theme to display */
    codeTheme?: CodeComponentThemes;
    /** Optional id property */
    id?: string;
}

const StyledPre = styled.pre<{ $look: CodeLook }>`
    overflow-x: auto;
    margin: 0;
    padding: 1rem;
    border-radius: 0 0 0.25rem 0.25rem;

    ${(props) => {
        if (props.$look === 'app-dark') {
            return 'background-color: transparent !important;';
        }
        return `background-color: ${props.$look === 'light' ? theme.colors.blue1 : darkTheme.colors.blue1} !important;`;
    }}
`;

function CodeViewer(props: CodeViewerProps): JSX.Element {
    const themeCtx = useTheme();
    const [isCopied, setIsCopied] = useState(false);

    useEffect(() => {
        if (isCopied) {
            const timer = setTimeout(() => {
                setIsCopied(false);
            }, 2000);

            return () => clearTimeout(timer);
        }
    }, [isCopied]);

    async function copyCodeToClipboard(code: string): Promise<void> {
        const success = await copyToClipboard(code);

        if (success) {
            setIsCopied(true);
        } else {
            setIsCopied(false);
        }
    }

    // An explicit codeTheme keeps its fixed look; otherwise follow the app's theme
    let look: CodeLook = themeCtx.themeType === 'dark' ? 'app-dark' : 'light';
    if (props.codeTheme) {
        look = props.codeTheme === CodeComponentThemes.LIGHT ? 'light' : 'dark';
    }
    const viewerTheme = { light: nightOwlLight, dark: vsDark, 'app-dark': githubDark }[look];

    return (
        <CodeViewerContainer
            $look={look}
            style={{
                ...props.style,
            }}
            className={props.className}
            id={props.id}
        >
            <TopBar $look={look}>
                <span>{props.language}</span>
                {isCopied ? (
                    <CopyToClipboardContainer $look={look}>
                        <Check /> Copied!
                    </CopyToClipboardContainer>
                ) : (
                    <CopyToClipboardContainer
                        $look={look}
                        tabIndex={0}
                        style={{ cursor: 'pointer' }}
                        onClick={() => copyCodeToClipboard(props.value!)}
                        role="button"
                    >
                        <Copy /> Copy code
                    </CopyToClipboardContainer>
                )}
            </TopBar>
            <Highlight {...defaultProps} code={props.value!} language={props.language} theme={viewerTheme}>
                {({ className, style, tokens, getLineProps, getTokenProps }) => (
                    <StyledPre
                        className={className}
                        $look={look}
                        style={{
                            ...style,
                        }}
                    >
                        {tokens.map((line, i) => (
                            <div key={i} {...getLineProps({ key: i, line })}>
                                {line.map((token, key) => (
                                    <code key={key} {...getTokenProps({ key, token })} />
                                ))}
                            </div>
                        ))}
                    </StyledPre>
                )}
            </Highlight>
        </CodeViewerContainer>
    );
}

export default CodeViewer;
