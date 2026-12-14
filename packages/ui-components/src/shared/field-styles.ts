import { css } from '@darajs/styled-components';

/** Apply to the control that paints the field, including wrappers around transparent inputs. */
export const fieldStyles = css`
    ${({ theme }) =>
        theme.themeType === 'dark' &&
        css`
            &:focus-within {
                outline: 2px solid ${theme.colors.primaryText};
                outline-offset: 2px;
            }

            &::placeholder,
            & input::placeholder {
                color: ${theme.colors.mutedText};
                opacity: 1;
            }

            /* The field brightens to grey2 on hover, including over a combo box's chevron. */
            &:hover::placeholder,
            &:hover input::placeholder {
                color: ${theme.colors.grey5};
            }
        `}
`;
