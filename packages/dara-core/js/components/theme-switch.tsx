import { type KeyboardEvent } from 'react';

import styled from '@darajs/styled-components';

import { injectCss, useComponentStyles, useThemeMode } from '@/shared';
import type { StyledComponentProps, ThemeMode } from '@/types';

const Track = injectCss(styled.div`
    display: inline-flex;
    flex-shrink: 0;
    gap: 2px;

    padding: 2px;
    border: 1px solid ${(props) => props.theme.colors.grey2};
    border-radius: 0.25rem;

    background: ${(props) => props.theme.colors.grey1};
`);

const Segment = styled.button<{ $selected: boolean }>`
    cursor: pointer;

    display: flex;
    align-items: center;
    justify-content: center;

    width: 1.75rem;
    height: 1.5rem;
    padding: 0;
    border: none;
    border-radius: 0.1875rem;

    color: ${(props) => (props.$selected ? props.theme.colors.text : props.theme.colors.mutedText)};

    background: ${(props) => {
        if (!props.$selected) {
            return 'transparent';
        }
        return props.theme.themeType === 'dark' ? props.theme.colors.grey3 : props.theme.colors.blue1;
    }};
    box-shadow: ${(props) => (props.$selected ? `0 1px 2px ${props.theme.colors.shadowMedium}` : 'none')};

    transition:
        background-color 150ms ease,
        color 150ms ease;

    &:hover {
        color: ${(props) => props.theme.colors.text};
    }

    &:focus-visible {
        outline: 2px solid ${(props) => props.theme.colors.primaryText};
        outline-offset: 1px;
    }
`;

const ICON_PROPS = {
    width: 14,
    height: 14,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
} as const;

function SunIcon(): JSX.Element {
    return (
        <svg {...ICON_PROPS}>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
    );
}

function MonitorIcon(): JSX.Element {
    return (
        <svg {...ICON_PROPS}>
            <rect x="2" y="3" width="20" height="14" rx="2" />
            <path d="M8 21h8M12 17v4" />
        </svg>
    );
}

function MoonIcon(): JSX.Element {
    return (
        <svg {...ICON_PROPS}>
            <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" />
        </svg>
    );
}

const OPTIONS: ReadonlyArray<{ icon: () => JSX.Element; label: string; mode: ThemeMode }> = [
    { mode: 'light', label: 'Light', icon: SunIcon },
    { mode: 'system', label: 'System', icon: MonitorIcon },
    { mode: 'dark', label: 'Dark', icon: MoonIcon },
];

/**
 * Light / System / Dark switch for the app's theme mode.
 *
 * The app's root holds the mode, so this only reads and sets it; any number of switches stay in step. In an app with a
 * single theme there is nothing to switch, so it renders nothing.
 */
function ThemeSwitch(props: StyledComponentProps): JSX.Element | null {
    const [style, css] = useComponentStyles(props);
    const themeMode = useThemeMode();

    if (!themeMode.switchable) {
        return null;
    }
    const { mode, setMode } = themeMode;

    // Radio-group keyboard behaviour: one tab stop, arrow keys move the selection
    const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step === undefined) {
            return;
        }
        event.preventDefault();
        const current = OPTIONS.findIndex((option) => option.mode === mode);
        const next = (current + step + OPTIONS.length) % OPTIONS.length;
        setMode(OPTIONS[next]!.mode);
        event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role=radio]')[next]?.focus();
    };

    return (
        <Track id={props.id_} role="radiogroup" aria-label="Appearance" style={style} $rawCss={css}>
            {OPTIONS.map((option) => (
                <Segment
                    key={option.mode}
                    type="button"
                    role="radio"
                    tabIndex={mode === option.mode ? 0 : -1}
                    aria-checked={mode === option.mode}
                    aria-label={option.label}
                    title={option.label}
                    $selected={mode === option.mode}
                    onClick={() => setMode(option.mode)}
                    onKeyDown={onKeyDown}
                >
                    <option.icon />
                </Segment>
            ))}
        </Track>
    );
}

export default ThemeSwitch;
