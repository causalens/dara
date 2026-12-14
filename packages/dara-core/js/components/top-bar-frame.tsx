import { transparentize } from 'polished';

import styled, { useTheme } from '@darajs/styled-components';
import { Button } from '@darajs/ui-components';

import DaraDark from '@/assets/dara-dark.svg';
import DaraLight from '@/assets/dara-light.svg';
import { DirectionCtx, DynamicComponent, Wrapper, getIcon, useThemeMode } from '@/shared';
import { type ComponentInstance } from '@/types';
import { prependBaseUrl } from '@/utils';

import { LogoutLink, frameNavigation, frameSwitch } from './frame-navigation';
import { MenuItem } from './menu';
import { StyledMenuLink } from './menu-link';
import ThemeSwitch from './theme-switch';

interface TopBarProps {
    height?: string;
}

const shouldForwardProp = (prop: any): boolean => !['width'].includes(prop);

function getHeight(height?: string): string {
    if (height) {
        return height;
    }
    return '124px';
}

const TopBar = styled.div.withConfig({ shouldForwardProp })<TopBarProps>`
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    align-items: flex-end;

    width: 100%;
    height: ${(props) => getHeight(props.height)};
    min-height: 100px;
    max-height: 350px;
    padding: 2rem 3rem;

    color: ${(props) => props.theme.colors.secondaryText};

    background: ${(props) => {
        return `
        radial-gradient(farthest-side at 50% 0%, ${transparentize(
            0.7,
            props.theme.colors.background
        )} 0%, ${transparentize(0.9, props.theme.colors.blue4)} 50%),
        radial-gradient(at -50% 90%, ${transparentize(0.5, props.theme.colors.error)} 0%, ${transparentize(
            0.7,
            props.theme.colors.blue4
        )} 45%),
        radial-gradient(at 130% 100%, ${transparentize(0.4, props.theme.colors.success)} 0%, ${transparentize(
            0.5,
            props.theme.colors.blue4
        )} 50%)`;
    }};
    box-shadow:
        rgb(20 20 25 / 15%) 0 4px 16px,
        rgb(20 20 25 / 15%) 0 8px 32px;
`;

const TopBarContent = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
`;

const LogoutButton = styled(Button)`
    width: 7rem;
    height: 3rem;
    margin-left: 0.5rem;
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

const RouteButtons = styled(Wrapper)`
    gap: 0.5rem;
    align-items: center;
`;

const BuiltWithSpan = styled.span`
    display: flex;
    gap: 0.2rem;
    align-items: center;
    font-size: 0.75rem;
`;

interface LogoProps {
    width?: string;
}

const LogoImage = styled.img<LogoProps>`
    width: ${(props) => props.width};
    max-width: 200px;
    margin: 0 3rem 0 0;
`;

const CompactTopBar = styled.div`
    --frame-inset: 0.625rem;
    ${frameNavigation}
    ${frameSwitch}

    display: flex;
    flex-shrink: 0;
    gap: 0.75rem;
    align-items: center;

    min-height: min-content;
    padding: 0.75rem clamp(0.875rem, 3.33vw, 3rem);
    border-bottom: 1px solid color-mix(in srgb, currentcolor 10%, transparent);

    background: linear-gradient(
        110deg,
        color-mix(in srgb, ${({ theme }) => theme.colors.blue2} 70%, ${({ theme }) => theme.colors.background}),
        color-mix(in srgb, ${({ theme }) => theme.colors.blue1} 50%, ${({ theme }) => theme.colors.background})
    );

    ${RouteButtons} {
        min-width: 0;
        height: auto;
    }

    ${StyledMenuLink}, ${MenuItem} {
        width: auto;
        white-space: nowrap;
    }

    ${LogoImage} {
        flex-shrink: 0;
        margin-right: 0.75rem;
    }

    ${BuiltWithSpan} {
        flex-shrink: 0;

        height: 1.5rem;
        padding-right: 1rem;
        border-right: 1px solid color-mix(in srgb, currentcolor 18%, transparent);

        color: color-mix(in srgb, currentcolor 78%, transparent);
    }

    @media (width < 40rem) {
        --frame-inset: 0.375rem;

        gap: 0.375rem;

        ${BuiltWithSpan} {
            padding-right: 0.5rem;

            span {
                display: none;
            }
        }
    }

    @media (width < 30rem) {
        ${LogoutLink} {
            justify-content: center;
            width: 2.625rem;

            span {
                display: none;
            }
        }
    }
`;

interface TopBarFrameProps {
    content: ComponentInstance;
    hide_logo?: boolean;
    logo_path?: string;
    logo_width?: string;
    top_bar?: ComponentInstance;
    top_bar_height?: string;
    top_bar_padding?: string;
    theme_switch?: boolean;
}

const LogoutArrow = getIcon('fa-solid fa-arrow-right-from-bracket');

/**
 * The TopBarFrame component is designed as a root component for an app built using the Dara core framework.
 */
function TopBarFrame(props: TopBarFrameProps): JSX.Element {
    const theme = useTheme();
    const { switchable } = useThemeMode();
    const logo = !props.hide_logo && props.logo_path && (
        <LogoImage alt="Logo" src={prependBaseUrl(props.logo_path)} width={props.logo_width} />
    );
    const logoSrc = theme.themeType === 'dark' ? DaraDark : DaraLight;
    const daraLogo = <img alt="Dara" src={logoSrc} />;

    const routes = props.top_bar && (
        <DirectionCtx.Provider value={{ direction: 'row' }}>
            <DynamicComponent component={props.top_bar} />
        </DirectionCtx.Provider>
    );

    return (
        <Wrapper backgroundColor={theme.colors.background} direction="column">
            {switchable && props.theme_switch ? (
                <CompactTopBar style={{ height: props.top_bar_height, padding: props.top_bar_padding }}>
                    <RouteButtons direction="row">
                        {logo}
                        {routes}
                    </RouteButtons>
                    <BuiltWithSpan>
                        <span>Built with</span>
                        {daraLogo}
                    </BuiltWithSpan>
                    <ThemeSwitch />
                    <LogoutLink aria-label="Logout" title="Logout">
                        <LogoutArrow aria-hidden="true" />
                        <span>Logout</span>
                    </LogoutLink>
                </CompactTopBar>
            ) : (
                <TopBar height={props.top_bar_height} style={{ padding: props.top_bar_padding }}>
                    <TopBarContent>
                        {logo}
                        {routes && <RouteButtons direction="row">{routes}</RouteButtons>}
                        <LogoutButton href="/logout" styling="error">
                            <LogoutArrow style={{ marginRight: '0.5rem' }} />
                            Logout
                        </LogoutButton>
                    </TopBarContent>
                    <BuiltWithSpan>Built with {daraLogo}</BuiltWithSpan>
                </TopBar>
            )}

            <Wrapper style={{ padding: '2rem 3rem' }}>
                {props.content && <DynamicComponent component={props.content} />}
            </Wrapper>
        </Wrapper>
    );
}

export default TopBarFrame;
