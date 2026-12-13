import { transparentize } from 'polished';

import styled, { useTheme } from '@darajs/styled-components';
import { Button } from '@darajs/ui-components';

import DaraDark from '@/assets/dara-dark.svg';
import DaraLight from '@/assets/dara-light.svg';
import { DirectionCtx, DynamicComponent, Wrapper, getIcon, useConfig, useThemeMode } from '@/shared';
import { type ComponentInstance } from '@/types';
import { prependBaseUrl } from '@/utils';

import { MenuItem } from './menu';
import { StyledMenuLink } from './menu-link';
import PoweredByCausalens from './powered-by-causalens';
import ThemeSwitch from './theme-switch';

interface SideBarProps {
    width?: string;
}

const shouldForwardProp = (prop: any): boolean => !['width'].includes(prop);

function getWidth(width?: string): string {
    if (width) {
        return width;
    }
    return '240px';
}

const SideBarBase = styled.div.withConfig({ shouldForwardProp })<SideBarProps>`
    display: flex;
    flex-direction: column;
    align-items: center;

    width: ${(props) => getWidth(props.width)};
    min-width: 150px;
    max-width: 350px;
    height: 100%;
`;

const ClassicSideBar = styled(SideBarBase)`
    padding: 2rem 1rem 1.5rem;
    color: ${(props) => props.theme.colors.secondary};
    background: ${(props) => {
        return `radial-gradient(circle closest-corner at 10% 50%, ${transparentize(
            0.4,
            props.theme.colors.background
        )} 0%, ${transparentize(
            0.9,
            props.theme.colors.blue4
        )} 100%),radial-gradient(circle closest-corner at 5% 10%, ${transparentize(
            0.8,
            props.theme.colors.error
        )} 0%, ${transparentize(
            0.9,
            props.theme.colors.blue4
        )} 230%),radial-gradient(circle closest-corner at 50% 100%, ${transparentize(
            0.8,
            props.theme.colors.success
        )} 200%, ${transparentize(0.2, props.theme.colors.blue4)} 610%)`;
    }};
    box-shadow:
        rgb(20 20 25 / 15%) 0 4px 16px,
        rgb(20 20 25 / 15%) 0 8px 32px;
`;

const Footer = styled.div`
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    row-gap: 0.25rem;
    align-items: center;

    width: 100%;
    padding-top: 0.5rem;
    border-top: 1px solid color-mix(in srgb, currentcolor 16%, transparent);
`;

const LogoutLink = styled.a`
    flex-grow: 1;
`;

const Credits = styled.div`
    display: flex;
    flex-wrap: wrap;
    column-gap: 1rem;
    justify-content: space-between;

    margin-inline: var(--sidebar-inset);

    color: color-mix(in srgb, currentcolor 78%, transparent);

    /* Two credits share their own row below Logout when space allows. */
    &:has(> a + a) {
        flex-basis: 100%;
    }

    > a {
        flex-wrap: wrap;
        row-gap: 0;
        min-height: 2rem;
    }
`;

const ThemeRow = styled.div`
    flex-wrap: wrap;
    justify-content: space-between;

    > span {
        display: flex;
        gap: inherit;
        align-items: center;
    }

    [role='radiogroup'] {
        border-color: color-mix(in srgb, currentcolor 16%, transparent);
        background: color-mix(in srgb, ${({ theme }) => theme.colors.background} 65%, transparent);
    }

    [aria-checked='true'] {
        color: var(--sidebar-accent);
        background: color-mix(in srgb, var(--sidebar-accent) 18%, transparent);
        box-shadow: none;
    }
`;

// Keep the original frame for apps that haven't opted into the sidebar switch.
const SwitchableSideBar = styled(SideBarBase)`
    --sidebar-inset: min(0.75rem, 5%);
    --sidebar-accent: ${({ theme }) => (theme.themeType === 'dark' ? theme.colors.primaryText : theme.colors.secondary)};

    padding: 1.5rem 0.75rem 0.75rem;
    color: color-mix(in srgb, ${({ theme }) => theme.colors.text} 55%, ${({ theme }) => theme.colors.secondary});
    background: linear-gradient(
        170deg,
        color-mix(in srgb, ${({ theme }) => theme.colors.blue2} 70%, ${({ theme }) => theme.colors.background}),
        color-mix(in srgb, ${({ theme }) => theme.colors.blue1} 50%, ${({ theme }) => theme.colors.background}) 55%,
        color-mix(in srgb, ${({ theme }) => theme.colors.blue2} 50%, ${({ theme }) => theme.colors.background})
    );

    ${StyledMenuLink}, ${MenuItem}, ${ThemeRow} {
        width: 100%;
    }

    ${StyledMenuLink}, ${MenuItem}, ${ThemeRow}, ${LogoutLink} {
        display: flex;
        flex-shrink: 0;
        gap: 0.625rem;
        align-items: center;

        height: auto;
        min-height: 2.625rem;
        padding: 0.375rem var(--sidebar-inset);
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
    }

    ${StyledMenuLink}, ${MenuItem}, ${LogoutLink} {
        &:hover {
            background: color-mix(in srgb, currentcolor 7%, transparent);
        }

        &:focus-visible {
            outline: 2px solid var(--sidebar-accent);
            outline-offset: -2px;
        }

        &[aria-current],
        &:active {
            color: var(--sidebar-accent);
            background: color-mix(in srgb, currentcolor 14%, transparent);
        }
    }

    @media (width >= 48rem) {
        flex-shrink: 0;
    }
`;

const LogoutButton = styled(Button)`
    width: 80%;
    margin-bottom: 1.5rem;
    padding: 0;
    border-radius: 1rem;

    a {
        color: inherit;
        text-decoration: none;
    }

    svg {
        cursor: pointer;
        margin-right: 1rem;
        color: inherit;
    }
`;

const BuiltWithLink = styled.a`
    display: flex;
    gap: 0.2rem;
    align-items: center;

    font-size: 0.75rem;
    color: inherit;
    text-decoration: none;

    :hover {
        text-decoration: underline;
    }
`;

interface LogoProps {
    width?: string;
}

const LogoImage = styled.img<LogoProps>`
    width: ${(props) => props.width};
    max-width: 200px;
    margin: 1rem 0 2rem;
`;

interface SideBarFrameProps {
    content: ComponentInstance;
    hide_logo?: boolean;
    logo_path?: string;
    logo_position: 'top' | 'bottom';
    logo_width?: string;
    side_bar: ComponentInstance;
    side_bar_padding?: string;
    side_bar_position?: 'left' | 'right';
    side_bar_width?: string;
    powered_by_causalens?: boolean;
    theme_switch?: boolean;
}

const PaletteIcon = getIcon('fa-solid fa-palette');
const LogoutArrow = getIcon('fa-solid fa-arrow-right-from-bracket');

/**
 * Root layout with a scrollable sidebar slot and a separate content slot.
 */
function SideBarFrame(props: SideBarFrameProps): JSX.Element {
    const theme = useTheme();
    const config = useConfig();
    const { switchable } = useThemeMode();
    const showSwitch = switchable && props.theme_switch;
    const SideBar = showSwitch ? SwitchableSideBar : ClassicSideBar;
    const logo = props.logo_path && (
        <LogoImage alt="Logo" src={prependBaseUrl(props.logo_path)} width={props.logo_width} />
    );
    const logoSrc = theme.themeType === 'dark' ? DaraDark : DaraLight;
    const daraLogo = <img alt="Dara Logo" src={logoSrc} />;

    const showPoweredBy = props.powered_by_causalens ?? config.powered_by_causalens;
    const credits = (
        <>
            <BuiltWithLink href="https://github.com/causalens/dara" target="_blank" rel="noopener noreferrer">
                Built with {daraLogo}
            </BuiltWithLink>
            {showPoweredBy && <PoweredByCausalens />}
        </>
    );

    return (
        <Wrapper backgroundColor={theme.colors.background}>
            {props.side_bar_position === 'right' && (
                <Wrapper>{props.content && <DynamicComponent component={props.content} />}</Wrapper>
            )}
            <SideBar style={{ padding: props.side_bar_padding }} width={props.side_bar_width}>
                {!props.hide_logo && props.logo_position !== 'bottom' && logo}
                <Wrapper direction="column">
                    <DirectionCtx.Provider value={{ direction: 'column' }}>
                        {props.side_bar && <DynamicComponent component={props.side_bar} />}
                    </DirectionCtx.Provider>
                </Wrapper>
                {!props.hide_logo && props.logo_position === 'bottom' && logo}
                {showSwitch ? (
                    <Footer>
                        <ThemeRow>
                            <span>
                                <PaletteIcon aria-hidden="true" />
                                Theme
                            </span>
                            <ThemeSwitch />
                        </ThemeRow>
                        <LogoutLink href="/logout">
                            <LogoutArrow aria-hidden="true" />
                            Logout
                        </LogoutLink>
                        <Credits>{credits}</Credits>
                    </Footer>
                ) : (
                    <>
                        <LogoutButton href="/logout" styling="error">
                            <LogoutArrow style={{ marginRight: '0.5rem' }} />
                            Logout
                        </LogoutButton>
                        {credits}
                    </>
                )}
            </SideBar>
            {props.side_bar_position !== 'right' && (
                <Wrapper style={{ padding: '2rem 3rem' }}>
                    {props.content && <DynamicComponent component={props.content} />}
                </Wrapper>
            )}
        </Wrapper>
    );
}

export default SideBarFrame;
