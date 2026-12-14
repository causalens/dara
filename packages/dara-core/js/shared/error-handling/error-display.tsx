import { transparentize } from 'polished';
import { type FallbackProps } from 'react-error-boundary';

import styled from '@darajs/styled-components';

import { injectCss, parseRawCss } from '@/shared/utils';
import { type ErrorHandlingConfig, UserError } from '@/types/core';

import { useVariable } from '../interactivity';

const StyledErrorDisplay = styled.div`
    display: flex;
    gap: 1rem;
    align-items: center;
    justify-content: space-between;

    height: min-content;
    padding: 1rem;
    border-radius: 0.25rem;

    background-color: ${(props) => transparentize(0.9, props.theme.colors.error)};
`;
const ErrorDisplayWrapper = injectCss(StyledErrorDisplay);

const IconWrapper = styled.div`
    display: flex;
    height: 100%;
`;

const ErrorIcon = styled.i`
    line-height: 21px;
    color: ${(props) => props.theme.colors.errorText};
`;

const ContentWrapper = styled.div`
    display: flex;
    flex-direction: column;
    gap: 1rem;
    align-items: flex-start;
`;

const ErrorContent = styled.div`
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    color: ${(props) => props.theme.colors.errorText};
`;

const ErrorTitle = styled.h3`
    display: flex;
    gap: 0.375rem;

    font-size: 1rem;
    font-weight: bold;
    line-height: 1.375rem;
    color: ${(props) => props.theme.colors.errorText};
`;

const ErrorText = styled.span`
    font-size: 0.875rem;
    line-height: 1.25rem;
`;

const RetryButton = styled.button`
    cursor: pointer;

    display: flex;
    gap: 0.5rem;
    align-items: center;
    justify-content: center;

    width: 40px;
    height: 40px;
    border: 1px solid;
    border-radius: 5px;

    color: ${(props) => props.theme.colors.errorText};

    background-color: inherit;

    transition-timing-function: ease;
    transition-duration: 100ms;
    transition-property: color, border-color;

    i {
        line-height: 21px;
        transition: transform 400ms ease-in-out;
    }

    &:hover {
        color: ${({ theme }) =>
            theme.themeType === 'dark'
                ? `color-mix(in srgb, ${theme.colors.errorText}, ${theme.colors.text} 20%)`
                : theme.colors.errorHover};

        i {
            transform: rotate(180deg);
        }
    }
`;

interface ErrorDisplayProps extends Partial<FallbackProps> {
    config?: ErrorHandlingConfig;
}

function ErrorDisplay(props: ErrorDisplayProps): JSX.Element {
    const [cssValue] = useVariable(props.config?.raw_css);
    const [styles, css] = parseRawCss(cssValue);

    const defaultMessage =
        props.error instanceof UserError ? props.error.message : 'Try again or contact the application owner.';

    return (
        <ErrorDisplayWrapper $rawCss={css} style={styles}>
            <ContentWrapper>
                <ErrorContent>
                    <ErrorTitle>
                        <IconWrapper>
                            <ErrorIcon aria-hidden className="fa-solid fa-circle-xmark fa-lg" />
                        </IconWrapper>
                        {props?.config?.title ?? 'Error'}
                    </ErrorTitle>
                    <ErrorText>{props?.config?.description ?? defaultMessage}</ErrorText>
                </ErrorContent>
            </ContentWrapper>
            {props.resetErrorBoundary && (
                <RetryButton onClick={() => props.resetErrorBoundary!(props.error)} type="button">
                    <i aria-hidden className="fa-solid fa-rotate fa-xl" />
                </RetryButton>
            )}
        </ErrorDisplayWrapper>
    );
}

export default ErrorDisplay;
