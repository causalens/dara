import { type Language } from 'prism-react-renderer';
import * as React from 'react';
import ReactMarkdown, { type ExtraProps, type Options } from 'react-markdown';
import remarkGfm from 'remark-gfm';

import styled, { useTheme } from '@darajs/styled-components';

import CodeViewer, { CodeComponentThemes } from '../code-viewer/code-viewer';

interface MarkdownProps extends Options {
    /**
     * The markdown string to render
     */
    markdown: string;
    /** Pass through of className property */
    className?: string;
    /** Native react style property, can be used to fine tune the element appearance */
    style?: React.CSSProperties;
    /** Optional id property */
    id?: string;
}

export const CustomMarkdownWrapper = styled.div`
    /*
     * Apply some base styles to the markdown content so it looks good by default
     * Inspired by https://tailwindcss.com/docs/typography-plugin
    */
    code {
        font-size: 0.9rem;
    }

    p {
        margin-top: 1.25rem;
        margin-bottom: 1.25rem;
        line-height: 1.5rem;

        code {
            padding: 0.1rem;
            border: 1px solid ${(props) => props.theme.colors.grey3};
            border-radius: 0.25rem;
            background-color: ${(props) => props.theme.colors.grey1};
        }
    }

    p,
    tr {
        math {
            padding: 0;
            font-size: 1.25rem;
        }
    }

    /* stylelint-disable-next-line */
    math {
        padding: 0.5rem;
        font-size: 1.5rem;
    }

    a {
        color: ${(props) => props.theme.colors.primaryText};
        word-break: normal;
        overflow-wrap: anywhere;
    }

    blockquote {
        quotes: '\\201C' '\\201D' '\\2018' '\\2019';

        margin-top: 1.5rem;
        margin-bottom: 1.5rem;
        padding-left: 1rem;
        border-left: 0.25rem solid ${(props) => props.theme.colors.grey3};

        font-weight: 500;
        font-style: italic;
        color: ${(props) => props.theme.colors.grey6};

        p:first-of-type::before {
            content: open-quote;
        }

        p:last-of-type::after {
            content: close-quote;
        }
    }

    h1 {
        margin-top: 2rem;
        margin-bottom: 1rem;

        font-size: 2.5rem;
        font-weight: 800;
        line-height: 1.1;
    }

    h1 code {
        font-size: 2.5rem;
    }

    h2 {
        margin-top: 2rem;
        margin-bottom: 1rem;

        font-size: 2rem;
        font-weight: 800;
        line-height: 1.3;
    }

    h2 code {
        font-size: 2rem;
    }

    h3 {
        margin-top: 1.6rem;
        margin-bottom: 0.6rem;

        font-size: 1.25rem;
        font-weight: 800;
        line-height: 1.25;
    }

    h3 code {
        font-size: 1.25rem;
    }

    h4 {
        margin-top: 1.5rem;
        margin-bottom: 0.5rem;
        line-height: 1.5;
    }

    img,
    figure,
    video {
        margin-top: 1.5rem;
        margin-bottom: 1.5rem;

        * {
            margin-top: 0;
            margin-bottom: 0;
        }
    }

    figcaption {
        margin-top: 0.875rem;
        font-size: 0.875rem;
        line-height: 1.5rem;
        color: ${(props) => props.theme.colors.grey5};
    }

    pre:first-child {
        margin-top: 0;
    }

    pre:last-child {
        margin-bottom: 0;
    }

    /* don't apply default styles if the pre block has the pretty code display */
    /* stylelint-disable-next-line */
    pre:not(.prism-code, :has(.prism-code)) {
        overflow-x: auto;

        margin-top: 1.7rem;
        margin-bottom: 1.7rem;
        padding: 0 0.5em;
        border: 1px solid ${(props) => props.theme.colors.blue3};
        border-radius: 0.375rem;

        font-size: 0.9rem;
        line-height: 1.7;

        background-color: ${(props) => props.theme.colors.blue2};

        div {
            background-color: ${(props) => props.theme.colors.blue2} !important;

            span {
                background-color: ${(props) => props.theme.colors.blue2};
            }
        }
    }

    hr + *,
    h2 + *,
    h3 + *,
    h4 + * {
        margin-top: 0;
    }

    ol,
    ul {
        margin-top: 1.25rem;
        margin-bottom: 1.25rem;
        padding-left: 1.625rem;

        li {
            margin-top: 0.5rem;
            margin-bottom: 0.5rem;
            padding-left: 0.375rem;
            line-height: 1.5rem;

            code {
                padding: 0.1em;
                border: 1px solid ${(props) => props.theme.colors.grey3};
                border-radius: 0.25rem;
                background-color: ${(props) => props.theme.colors.grey1};
            }

            p {
                margin-top: 0.75rem;
                margin-bottom: 0.75rem;
            }

            *:first-child {
                margin-top: 1.25rem;
            }

            *:last-child {
                margin-bottom: 1.25rem;
            }
        }
    }

    ol > li::marker {
        font-weight: 400;
        color: ${(props) => props.theme.colors.text};
    }

    ul > li::marker {
        color: ${(props) => props.theme.colors.mutedText};
    }

    hr {
        margin-top: 3rem;
        margin-bottom: 3rem;
    }

    table {
        table-layout: auto;
        border-collapse: collapse;

        width: 100%;
        margin-top: 2rem;
        margin-bottom: 2rem;

        font-size: 0.875rem;
        line-height: 1.7;

        thead {
            border-bottom: 1px solid ${(props) => props.theme.colors.grey3};

            th {
                padding-right: 0.5rem;
                padding-bottom: 0.5rem;
                padding-left: 0.5rem;

                font-weight: 600;
                text-align: start;
                vertical-align: bottom;
            }

            th:first-child {
                padding-left: 0;
            }

            th:last-child {
                padding-right: 0;
            }
        }

        tfoot {
            border-top: 1px solid ${(props) => props.theme.colors.grey2};

            td {
                text-align: start;
                vertical-align: top;
            }
        }

        tbody {
            tr {
                border-bottom: 1px solid ${(props) => props.theme.colors.grey2};

                &:last-child {
                    border-bottom: 0;
                }
            }

            td {
                padding: 0.5rem;
                text-align: start;
                vertical-align: baseline;

                &:first-child {
                    padding-left: 0;
                }

                &:last-child {
                    padding-right: 0;
                }
            }
        }
    }

    /* Remove top margin for first-child */
    h1:first-child,
    h2:first-child,
    h3:first-child,
    h4:first-child,
    blockquote:first-child,
    ol:first-child,
    ul:first-child,
    li:first-child,
    p:first-child,
    img:first-child,
    figure:first-child,
    video:first-child,
    hr:first-child {
        margin-top: 0;
    }

    /* Remove bottom margin for last-child */
    h1:last-child,
    h2:last-child,
    h3:last-child,
    h4:last-child,
    blockquote:last-child,
    ol:last-child,
    ul:last-child,
    li:last-child,
    p:last-child,
    img:last-child,
    figure:last-child,
    video:last-child,
    hr:last-child {
        margin-bottom: 0;
    }
`;

function childrenToString(children: React.ReactNode): string {
    if (typeof children === 'string') {
        return children;
    }
    if (Array.isArray(children)) {
        return children.join('');
    }
    return '';
}

export function CodeDisplay(
    props: React.ClassAttributes<HTMLElement> & React.HTMLAttributes<HTMLElement> & ExtraProps
): React.ReactElement {
    const theme = useTheme();
    const { children, ...rest } = props;
    const match = /language-(\w+)/.exec(props.className ?? '');

    const parsed = React.useMemo(() => {
        return childrenToString(children).trim().replace(/\n\n/g, '\n');
    }, [children]);

    // if the code block doesn't specify the language, e.g. ``` without lang or inline `code` block
    if (!match) {
        return <code {...rest}>{parsed}</code>;
    }

    // assume language is supported - we could check for grammar support but if unsupported
    // prism will just render without syntax highlighting which is fine
    return (
        <CodeViewer
            value={parsed}
            language={match[1] as Language}
            style={{ border: `1px solid ${theme.colors.grey2}`, borderRadius: '0.25rem' }}
            codeTheme={
                // opposite theme
                theme.themeType === 'dark' ? CodeComponentThemes.DARK : CodeComponentThemes.LIGHT
            }
        />
    );
}

/**
 * A component for rendering markdown
 */
function Markdown(props: MarkdownProps): JSX.Element {
    const { markdown, className, style, ...reactMarkdownProps } = props;

    return (
        <CustomMarkdownWrapper className={className} style={style} id={props.id}>
            <ReactMarkdown
                {...reactMarkdownProps}
                components={{
                    code: CodeDisplay,
                    // let caller override the default components
                    ...reactMarkdownProps.components,
                }}
                remarkPlugins={reactMarkdownProps.remarkPlugins ?? [remarkGfm]}
            >
                {markdown}
            </ReactMarkdown>
        </CustomMarkdownWrapper>
    );
}

export default Markdown;
