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
import { autoUpdate, flip, shift, useFloating, useInteractions, useRole } from '@floating-ui/react';
import { type UseMultipleSelectionStateChange, useCombobox, useMultipleSelection } from 'downshift';
import { type ChangeEvent, useCallback, useMemo, useState } from 'react';
import ReactDOM from 'react-dom';

import styled from '@darajs/styled-components';
import { Cross } from '@darajs/ui-icons';
import { useIME } from '@darajs/ui-utils';

import ChevronButton from '../shared/chevron-button';
import DropdownList from '../shared/dropdown-list';
import { fieldStyles } from '../shared/field-styles';
import Tooltip from '../tooltip/tooltip';
import { type InteractiveComponentProps, type Item } from '../types';
import { matchWidthToReference } from '../utils';
import { syncKbdHighlightIdx } from '../utils/syncKbdHighlightIdx';

const { stateChangeTypes } = useCombobox;

interface WrapperProps {
    isDisabled?: boolean;
    isOpen: boolean;
    maxRows: number;
    maxWidth?: string;
}

const tagHeight = 2;
const tagTopMargin = 0.5;

const Wrapper = styled.div<WrapperProps>`
    display: inline-flex;
    ${(props) => {
        if (props.isDisabled) {
            return `
                cursor: not-allowed;
            `;
        }
    }}

    width: 100%;
    max-width: ${(props) => props.maxWidth};
    max-height: ${(props) => props.maxRows * (tagHeight + tagTopMargin)}rem;
    border-radius: ${(props) => (props.isOpen ? '0.25rem 0.25rem 0rem 0rem' : '0.25rem')};
`;

interface InputWrapperProps {
    isDisabled?: boolean;
    isErrored?: boolean;
    isOpen?: boolean;
}

const InputWrapper = styled.div<InputWrapperProps>`
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    justify-content: space-between;

    width: 100%;
    min-width: 10rem;
    min-height: 2.5rem;
    margin-right: 0.25rem;
    padding: 0.25rem 0.5rem 0.25rem 1rem;
    border: none;
    border-radius: ${(props) => (props.isOpen ? '0.25rem 0.25rem 0rem 0rem' : '0.25rem')};

    color: ${(props) => (props.isDisabled ? props.theme.colors.grey2 : props.theme.colors.text)};

    background-color: ${(props) => props.theme.colors.grey1};

    :hover {
        background-color: ${(props) => (props.isDisabled ? props.theme.colors.grey1 : props.theme.colors.grey2)};
    }

    svg {
        height: 0.8rem;
    }

    ${(props) => {
        if (props.isDisabled) {
            return `
                border: 1px solid ${props.theme.colors.grey1};

                svg {
                    color: ${props.theme.colors.grey2};
                    cursor: not-allowed;
                }
            `;
        }

        if (props.isErrored) {
            return `border: 1px solid ${props.theme.colors.errorText};`;
        }

        return `
            border: 1px solid ${props.isOpen ? props.theme.colors.grey3 : props.theme.colors.grey1};
            :hover {
                border: 1px solid ${props.theme.colors.grey3};

            }
        `;
    }}

    ${fieldStyles}
`;

interface InputProps {
    size?: number;
}

const Input = styled.input<InputProps>`
    overflow: hidden;
    flex: 1 1 auto;

    margin-right: 0.5rem;
    padding: 0;
    border: none;

    font-size: ${(props) => (props.size ? `${props.size}rem` : props.theme.font.size)};
    font-weight: 300;
    color: ${(props) => props.theme.colors.grey6};
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;

    background-color: transparent;
    outline: 0;

    :disabled {
        cursor: not-allowed;
    }
`;

interface TagWrapperProps {
    maxRows: number;
}

const TagWrapper = styled.div<TagWrapperProps>`
    overflow: auto;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;

    width: 100%;
    height: 100%;
    max-height: ${(props) => props.maxRows * (tagHeight + tagTopMargin) - 0.25}rem;
`;

interface TagProps {
    disabled?: boolean;
}

const Tag = styled.span<TagProps>`
    overflow: hidden;
    display: flex;
    align-items: center;

    height: ${tagHeight}rem;
    padding: 0 0.75rem;
    border: 1px solid ${(props) => props.theme.colors.primary};
    border-radius: 1rem;

    font-size: 0.875rem;
    color: ${(props) => (props.disabled ? props.theme.colors.grey3 : props.theme.colors.text)};

    background-color: ${(props) => (props.disabled ? props.theme.colors.grey3 : props.theme.colors.blue3)};

    svg {
        width: 0.85rem;
        height: 0.85rem;
        margin-left: 0.25rem;
        color: ${(props) => (props.disabled ? props.theme.colors.grey3 : props.theme.colors.text)};

        :hover {
            color: ${(props) => (props.disabled ? props.theme.colors.grey3 : props.theme.colors.primaryText)};
        }
    }
`;

const TagText = styled.span<{ size?: number }>`
    overflow: hidden;
    font-size: ${(props) => (props.size ? `${props.size}rem` : '1rem')};
    text-overflow: ellipsis;
    white-space: nowrap;
`;

export interface MultiSelectProps extends InteractiveComponentProps<Array<Item>> {
    /** An optional id for the component */
    id?: string;
    /** Whether to open the select dropdown on load or not, defaults to false */
    initialIsOpen?: boolean;
    /** The items to pick from the list. Each should have a label and a value */
    items: Array<Item>;
    /** An optional property for the maximum number of rows of items to show. Defaults to 3 */
    maxRows?: number;
    /** An optional max-width property in pixels or a percentage of parent. Defaults to 100% */
    maxWidth?: string;
    /** An optional onSelect handler for listening to changes in the selected item */
    onSelect?: (item: Array<Item>) => void | Promise<void>;
    /** An optional handler when the search term is changed */
    onTermChange?: (term: string) => void | Promise<void>;
    /** An optional placeholder for the input field to display when nothing is selected, defaults to '' */
    placeholder?: string;
    /** Set the selected items to a specific value, will put the component in controlled mode */
    selectedItems?: Item[];
    /** Font size in rem to show in the Select */
    size?: number;
}

/**
 * A multiselect select combobox component, accepts a list of items to select from and an onSelect handler to listen for
 * changes. Renders currently selected items as list of tags which have a cross for removing them. Component will expand
 * vertically to fit all selected items.
 *
 * @param {MultiSelectProps} props - the component props
 */
function MultiSelect({ maxWidth = '100%', maxRows = 3, ...props }: MultiSelectProps): JSX.Element {
    const [inputValue, setInputValue] = useState('');

    const { getSelectedItemProps, getDropdownProps, addSelectedItem, removeSelectedItem, selectedItems } =
        useMultipleSelection({
            initialSelectedItems: props.initialValue ?? [],
            onSelectedItemsChange: (changes: UseMultipleSelectionStateChange<Item>) => {
                if (props.onSelect) {
                    void props.onSelect(changes.selectedItems as Item[]);
                }
            },
            // Only set the selectedItems key if it has been explicitly set in props
            ...('selectedItems' in props && { selectedItems: props.selectedItems ?? [] }),
        });

    const onTermChange = useCallback(
        (term: string) => {
            setInputValue(term);
            if (props.onTermChange) {
                void props.onTermChange(term);
            }
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [props.onTermChange]
    );

    // If there is a term change function passed in then don't filter locally
    const filteredItems = useMemo(
        () =>
            props.onTermChange
                ? props.items
                : props.items.filter(
                      (item) =>
                          !selectedItems.includes(item) && item.label?.toLowerCase().includes(inputValue.toLowerCase())
                  ),
        [props.onTermChange, props.items, selectedItems, inputValue]
    );

    const [kbdHighlightIdx, setKbdHighlightIdx] = useState<number | undefined>();
    const { isOpen, getMenuProps, getInputProps, getItemProps, getToggleButtonProps } = useCombobox<Item>({
        defaultHighlightedIndex: -1,
        initialIsOpen: props.initialIsOpen,
        inputValue,
        itemToString: (item) => item?.label ?? '',
        items: filteredItems,
        onStateChange: ({ selectedItem, type }: any) => {
            // Note: we're explicitly ignoring InputChange as we're consuming it in a custom onChange handler
            // see comment below
            if (
                [stateChangeTypes.InputKeyDownEnter, stateChangeTypes.ItemClick, stateChangeTypes.InputBlur].includes(
                    type
                )
            ) {
                if (selectedItem) {
                    onTermChange('');
                    addSelectedItem(selectedItem);
                }
            }
        },
        ...syncKbdHighlightIdx(setKbdHighlightIdx),
        selectedItem: null,
        stateReducer: (state, { changes, type }) => {
            if (type === stateChangeTypes.ItemClick || type === stateChangeTypes.InputKeyDownEnter) {
                return { ...changes, isOpen: true };
            }
            return changes;
        },
    });

    const { refs, floatingStyles, context } = useFloating<HTMLElement>({
        open: isOpen,
        middleware: [flip(), shift(), matchWidthToReference()],
        whileElementsMounted: isOpen ? autoUpdate : undefined,
    });

    const role = useRole(context, { role: 'listbox' });
    const { getReferenceProps, getFloatingProps } = useInteractions([role]);

    const inputProps = {
        ...getInputProps(getDropdownProps({ preventKeyAction: isOpen })),
        ...getReferenceProps(),
        // Override the onChange to bypass downshift's handling, this is due to a bug with IME
        // see https://github.com/downshift-js/downshift/issues/1452
        onChange: (ev: ChangeEvent<HTMLInputElement>) => {
            onTermChange(ev.target.value);
        },
    };
    const inputHandlers = useIME({
        onKeyDown: inputProps.onKeyDown,
        onKeyUp: inputProps.onKeyUp,
        onCompositionStart: inputProps.onCompositionStart,
        onCompositionEnd: inputProps.onCompositionEnd,
    });

    return (
        <Wrapper
            className={props.className}
            isDisabled={props.disabled}
            isOpen={isOpen}
            maxRows={maxRows}
            maxWidth={maxWidth}
            style={props.style}
            id={props.id}
        >
            <Tooltip content={props.errorMsg} disabled={!props.errorMsg} styling="error">
                <InputWrapper
                    isDisabled={props.disabled}
                    isOpen={isOpen}
                    ref={refs.setReference}
                    isErrored={!!props.errorMsg}
                >
                    <TagWrapper maxRows={maxRows}>
                        {selectedItems.map((selectedItem, index) => (
                            <Tag
                                disabled={props.disabled}
                                key={selectedItem.value}
                                {...getSelectedItemProps({ index, selectedItem })}
                            >
                                <TagText size={props.size}>{selectedItem.label}</TagText>
                                <Cross
                                    asButton
                                    onClick={(e) => {
                                        // See https://github.com/downshift-js/downshift/issues/1188
                                        e.stopPropagation();
                                        return removeSelectedItem(selectedItem);
                                    }}
                                />
                            </Tag>
                        ))}
                        <Input
                            {...inputProps}
                            {...inputHandlers}
                            disabled={props.disabled}
                            placeholder={props.placeholder}
                            size={props.size}
                            style={{ flex: '1 1 5ch' }}
                        />
                    </TagWrapper>
                    <ChevronButton
                        disabled={props.disabled as boolean}
                        isOpen={isOpen}
                        getToggleButtonProps={getToggleButtonProps}
                    />
                </InputWrapper>
            </Tooltip>
            {ReactDOM.createPortal(
                <DropdownList
                    items={filteredItems}
                    getItemProps={getItemProps}
                    getFloatingProps={getFloatingProps}
                    style={floatingStyles}
                    isOpen={isOpen}
                    getMenuProps={getMenuProps}
                    size={props.size}
                    ref={refs.setFloating}
                    kbdHighlightIdx={kbdHighlightIdx}
                />,
                document.body
            )}
        </Wrapper>
    );
}

export default MultiSelect;
