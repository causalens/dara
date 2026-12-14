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
import { type UseComboboxState, type UseComboboxStateChangeTypes, useCombobox } from 'downshift';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import ReactDOM from 'react-dom';

import styled, { type DefaultTheme, useTheme } from '@darajs/styled-components';

import Badge from '../badge/badge';
import { Input, InputWrapper, Wrapper } from '../combo-box/combo-box';
import ChevronButton from '../shared/chevron-button';
import DropdownList from '../shared/dropdown-list';
import { StyledListItem } from '../shared/list-item';
import { type InteractiveComponentProps, type Item } from '../types';
import { matchWidthToReference } from '../utils';
import { syncKbdHighlightIdx } from '../utils/syncKbdHighlightIdx';

const { stateChangeTypes } = useCombobox;

interface ListSpanProps {
    heading?: boolean;
    section?: string;
    isSelected?: boolean;
}

const getTextColor = (heading: boolean | undefined, isSelected: boolean | undefined, theme: DefaultTheme): string => {
    if (heading) {
        return theme.colors.text;
    }
    if (isSelected) {
        return theme.colors.primaryText;
    }
    return theme.colors.text;
};

const ListItemSpan = styled(StyledListItem)<ListSpanProps>`
    cursor: ${(props) => (props?.heading ? 'text' : 'pointer')};
    user-select: ${(props) => (props?.heading ? 'text' : 'none')};

    display: flex;
    align-items: center;
    justify-content: space-between;

    padding: ${(props) => (props?.heading || !props.section ? '0 0.7rem' : '0 1.5rem')};
    padding-right: 0.7rem;

    font-size: ${(props) => (props.size ? `${props.size}rem` : '1rem')};
    font-weight: ${(props) => (props?.heading ? 'bold' : 'normal')};
    color: ${(props) => getTextColor(props?.heading, props.isSelected, props.theme)};

    ${(props) => {
        if (props.heading) {
            return `
                :hover {
                    background-color: ${props.theme.colors.background};
                    color: ${props.theme.colors.text};
                }
            `;
        }
    }}
`;

function instanceOfSectionItem(item: Item | ListSection): item is ListSection {
    return 'items' in item;
}

function unpackSectionedList(listItems: any): Array<ListItem> {
    return listItems.reduce((acc: Array<ListItem>, item: Item | ListSection) => {
        if (instanceOfSectionItem(item)) {
            const sectionHeading = { heading: true, label: item.label, value: item.label };
            const sectionItems = item.items.map((sectionItem: Item) => ({
                ...sectionItem,
                section: item.label,
            }));
            return [...acc, sectionHeading, ...sectionItems];
        }
        return [...acc, item];
    }, []);
}

export interface ListItem extends Item {
    heading?: boolean;
    section?: string;
}

export interface ListSection {
    items: Array<Item>;
    label: string;
}

export interface SectionedListProps extends InteractiveComponentProps<Item> {
    /** An optional id for the component */
    id?: string;
    /** An array of ListItem and/or ListSection objects to render */
    items: Array<ListItem | ListSection>;
    /** An optional onSelect handler for listening to changes in the selected item */
    onSelect?: (item: ListItem) => void | Promise<void>;
    /** Put the component in controlled mode and pass in the selectedItem */
    selectedItem?: ListItem | Item | null;
    /** An optional placeholder for the input field to display when nothing is selected, defaults to '' */
    placeholder?: string;
    /** Pass through of style property to the root element */
    style?: React.CSSProperties;
    /** Font size in rem to show in the Select */
    size?: number;
}

type SectionedListItemProps = {
    item: ListItem;
    index: number;
    getItemProps: (options: { index: number; item: Item }) => any;
    isSelected: boolean;
    isHighlighted?: boolean;
    size?: number;
};

const SectionedListItem = ({
    item,
    index,
    getItemProps,
    isSelected,
    isHighlighted,
    size,
}: SectionedListItemProps): JSX.Element => {
    const theme = useTheme();
    const { itemClassName, ...itemProps } = getItemProps({ index, item });
    if (item.heading) {
        delete itemProps.onClick;
    }
    // Empty CSS values have historically selected the theme default.
    // oxlint-disable-next-line typescript/prefer-nullish-coalescing
    const badgeColor = item.badge?.color || theme.colors.primary;

    return (
        <ListItemSpan
            {...itemProps}
            heading={item.heading}
            section={item.section}
            isSelected={isSelected}
            title={item.label}
            item={item}
            index={index}
            size={size}
            isHighlighted={isHighlighted}
        >
            {item.label || item.section}
            {item.badge && <Badge color={badgeColor}>{item.badge.label}</Badge>}
        </ListItemSpan>
    );
};

/**
 * A component for rendering lists, sectioned and non-sectioned. Takes an array of unpacked  ListItem objects and
 * renders a searchable list.
 *
 * @param {SectionedListProps} props - the component props
 */
function SectionedList(props: SectionedListProps): JSX.Element {
    const unpackedItems = useMemo(() => unpackSectionedList(props.items), [props.items]);

    const [pendingHighlight, setPendingHighlight] = useState<number | null>(null);
    const [items, setItems] = useState(unpackedItems);
    const [inputValue, setInputValue] = useState(
        props.selectedItem?.label && props.selectedItem.label !== 'null'
            ? props.selectedItem.label
            : (props.placeholder ?? '')
    );

    const [kbdHighlightIdx, setKbdHighlightIdx] = React.useState<number | undefined>();
    const {
        selectedItem,
        isOpen,
        getMenuProps,
        getInputProps,
        getToggleButtonProps,
        getItemProps,
        setHighlightedIndex,
    } = useCombobox<ListItem>({
        initialIsOpen: false,
        initialSelectedItem: props.initialValue ?? props.selectedItem,
        itemToString: (item) => (item ? item.label : ''),
        items,
        onInputValueChange: (change) => {
            const shouldUpdateInput = (
                [stateChangeTypes.ItemClick, stateChangeTypes.InputChange] as UseComboboxStateChangeTypes[]
            ).includes(change.type);

            if (shouldUpdateInput) {
                setInputValue(change.inputValue as string);
            }

            if (!change.inputValue) {
                setItems(unpackedItems);
                return;
            }

            const counts: { [k: string]: number } = {};
            const filteredItems = unpackedItems.filter((item: ListItem) => {
                const lowercaseInput = change.inputValue!.toLowerCase();
                const lowercaseLabel = item.label.toLowerCase();

                // Check if search input matches section item
                if (!item.heading && lowercaseLabel.includes(lowercaseInput)) {
                    counts[item.label] = counts[item.label] ? counts[item.label] + 1 : 1;
                    return true;
                }

                if (item.heading) {
                    // search for section headers that contain an item that matches the input
                    const listSections = (props.items as ListSection[]).filter((propItem) =>
                        propItem.items.find((subItem) => subItem.label.toLowerCase().includes(lowercaseInput))
                    );

                    if (listSections.length) {
                        // display section headers that contain a matching item
                        listSections.forEach((section) => {
                            counts[section.label] = counts[section.label] ? counts[section.label] + 1 : 1;
                        });
                        return true;
                    }
                }

                return false;
            });

            setItems(filteredItems.filter((item) => counts[item.label] > 0));
        },
        onSelectedItemChange: (changes) => {
            if (props.onSelect) {
                if (
                    (props.selectedItem && changes.selectedItem?.value !== props.selectedItem?.value) ||
                    !props.selectedItem
                ) {
                    void props.onSelect(changes.selectedItem as ListItem);
                }
            }
        },
        ...syncKbdHighlightIdx(setKbdHighlightIdx),
        stateReducer: (state, { changes, type }): Partial<UseComboboxState<ListItem>> => {
            // When props is forcefully updated then clear the input as well
            if (type === stateChangeTypes.ControlledPropUpdatedSelectedItem) {
                return {
                    ...changes,
                    inputValue: '',
                };
            }

            // This resets the input when the dropdown is opened
            if (
                type === stateChangeTypes.InputFocus ||
                (type === stateChangeTypes.ToggleButtonClick && changes.isOpen)
            ) {
                // This is a hack to change the highlight in the next render cycle so filteredItems had time to update
                setPendingHighlight(
                    changes.selectedItem
                        ? (props.items as ListItem[]).findIndex((i) => i.value === changes.selectedItem!.value)
                        : 0
                );
                return {
                    ...changes,
                    inputValue: '',
                };
            }

            // On item selection make sure the list doesn't filter down to just the selected item
            if (
                (
                    [
                        stateChangeTypes.InputKeyDownEnter,
                        stateChangeTypes.ItemClick,
                        stateChangeTypes.InputBlur,
                        stateChangeTypes.InputKeyDownEscape,
                        stateChangeTypes.ToggleButtonClick,
                    ] as UseComboboxStateChangeTypes[]
                ).includes(type)
            ) {
                return {
                    ...changes,
                    inputValue: changes.selectedItem?.label ?? '',
                };
            }
            // jump section headings when navigating with keys
            if (type === stateChangeTypes.InputKeyDownArrowUp && items[changes.highlightedIndex!]?.heading) {
                return {
                    ...changes,
                    highlightedIndex:
                        changes.highlightedIndex! - 1 < 0 ? items.length - 1 : changes.highlightedIndex! - 1,
                };
            }
            if (type === stateChangeTypes.InputKeyDownArrowDown && items[changes.highlightedIndex!]?.heading) {
                return {
                    ...changes,
                    highlightedIndex:
                        changes.highlightedIndex! + 1 === items.length ? 0 : changes.highlightedIndex! + 1,
                };
            }
            return changes;
        },
        // Only set the selectedItem key if it has been explicitly set in props
        ...('selectedItem' in props && { selectedItem: props.selectedItem }),
    });

    useEffect(() => {
        if (isOpen && pendingHighlight !== null) {
            setHighlightedIndex(pendingHighlight);
            setPendingHighlight(null);
        }
    }, [isOpen, pendingHighlight, setHighlightedIndex]);

    useEffect(() => {
        if (props.selectedItem === null) {
            setInputValue(props.placeholder ?? '');
        }
    }, [props.selectedItem, props.placeholder]);

    const { refs, floatingStyles, context } = useFloating<HTMLElement>({
        open: isOpen,
        placement: 'bottom-start',
        middleware: [flip(), shift(), matchWidthToReference(+2)],
        whileElementsMounted: isOpen ? autoUpdate : undefined,
    });

    const role = useRole(context, { role: 'listbox' });
    const { getReferenceProps, getFloatingProps } = useInteractions([role]);

    const dropdownStyle = React.useMemo(
        () => ({
            ...floatingStyles,
            marginLeft: -1,
        }),
        [floatingStyles]
    );

    const renderListItem = useCallback(
        (item: ListItem, index: number) => (
            <SectionedListItem
                key={`item-${index}-${isOpen && selectedItem?.label === item.label}`}
                item={item}
                index={index}
                getItemProps={getItemProps}
                size={props.size}
                isSelected={selectedItem?.value === item.value}
                isHighlighted={isOpen && kbdHighlightIdx !== undefined && kbdHighlightIdx === index}
            />
        ),
        [getItemProps, selectedItem, isOpen, kbdHighlightIdx, props.size]
    );

    return (
        <Wrapper
            className={props.className}
            isDisabled={props.disabled as boolean}
            isErrored={false}
            isOpen={isOpen}
            style={props.style}
            id={props.id}
        >
            <InputWrapper disabled={props.disabled as boolean} isOpen={isOpen} ref={refs.setReference}>
                <Input {...getInputProps({ value: inputValue })} {...getReferenceProps()} size={props.size} />
                <ChevronButton
                    disabled={props.disabled as boolean}
                    isOpen={isOpen}
                    getToggleButtonProps={getToggleButtonProps}
                />
            </InputWrapper>
            {ReactDOM.createPortal(
                <DropdownList
                    items={items}
                    getItemProps={getItemProps}
                    getFloatingProps={getFloatingProps}
                    style={dropdownStyle}
                    isOpen={isOpen}
                    size={props.size}
                    getMenuProps={getMenuProps}
                    ref={refs.setFloating}
                    kbdHighlightIdx={kbdHighlightIdx}
                >
                    {renderListItem}
                </DropdownList>,
                document.body
            )}
        </Wrapper>
    );
}
export default SectionedList;
