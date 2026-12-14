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
import sortBy from 'lodash/sortBy';
import { readableColor } from 'polished';
import * as React from 'react';

import styled from '@darajs/styled-components';

interface TrackProps {
    multi?: boolean;
    small?: boolean;
}

const Track = styled.div<TrackProps>`
    position: relative;

    overflow: hidden;
    display: flex;

    width: 100%;
    height: ${(props) => (props.small ? '0.5rem' : '1rem')};
    border-radius: ${(props) => (props.small ? '0.25rem' : '0.5rem')};

    background-color: ${(props) => props.theme.colors.grey2};
`;

const defaultRoles = ['primary', 'success', 'warning', 'error'] as const;

interface BarProps extends TrackProps {
    $role: (typeof defaultRoles)[number];
    $color?: string;
}

const Bar = styled.div<BarProps>`
    position: absolute;

    overflow: ${(props) => (props.multi ? 'hidden' : 'visible')};

    height: 100%;
    border-radius: ${(props) => (props.small ? '0.25rem' : '0.5rem')};

    color: ${({ $color, $role, theme }) =>
        theme.themeType === 'dark' && $color && /^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test($color)
            ? readableColor($color)
            : theme.colors[`${$role}Foreground`]};

    background-color: ${({ $color, $role, theme }) => $color ?? theme.colors[$role]};
`;

const Text = styled.span`
    position: absolute;
    right: 0.5rem;
    bottom: 0.05rem;
    left: 0.5rem;

    height: 100%;

    font-size: 0.75rem;
    text-align: end;
`;

export interface ProgressBarProps {
    /** Standard react className property */
    className?: string;
    /** Optional color prop for the progress bar, should be a hex code. Pass an array for multiple values */
    color?: string | string[];
    /** Optional label for the progress bar. If not provided, the progress will be displayed as a percentage. Pass an array for multiple values */
    label?: React.ReactNode | React.ReactNode[];
    /** The current progress as a percentage. Pass an array for multiple values */
    progress: number | number[];
    /** Set the progress bar to view as a smaller strip with no label */
    small?: boolean;
    /** Native react style property, can be used to fine tune the button appearance */
    style?: React.CSSProperties;
}

/**
 * A simple progress bar component, that displays the current progress to 100% as a bar with a small label
 *
 * @param props see interface for details
 */
function ProgressBar(props: ProgressBarProps): JSX.Element {
    const values = Array.isArray(props.progress) ? props.progress : [props.progress];
    const colors = Array.isArray(props.color) ? props.color : [props.color];
    const labels = Array.isArray(props.label) ? props.label : [props.label];
    // Pair each value with its original label and colours before drawing the widest bar first.
    const segments = values.map((value, index) => ({
        index,
        value,
        // Supplying custom colours replaces the default sequence, even for a partial list.
        role: props.color === undefined ? (defaultRoles[index] ?? 'primary') : defaultRoles[0],
        color: colors[index],
        label: props.label === undefined ? `${value}%` : labels[index],
    }));

    return (
        <Track
            className={props.className}
            multi={typeof props.progress !== 'number'}
            small={props.small}
            style={props.style}
        >
            {sortBy(segments, 'value')
                .reverse()
                .map((segment) => (
                    <Bar
                        $role={segment.role}
                        $color={segment.color}
                        key={segment.index}
                        multi={typeof props.progress !== 'number'}
                        small={props.small}
                        style={{ width: `${segment.value}%` }}
                    >
                        {!props.small && <Text>{segment.label}</Text>}
                    </Bar>
                ))}
        </Track>
    );
}

export default ProgressBar;
