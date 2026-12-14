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
import { faCircleQuestion } from '@fortawesome/free-regular-svg-icons';
import { type IconDefinition, faArrowDown, faArrowUp } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import memoize from 'memoize-one';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useState } from 'react';
import * as React from 'react';
import {
    type Filters,
    type HeaderGroup,
    type SortingRule,
    useFilters,
    useFlexLayout,
    useResizeColumns,
    useSortBy,
    useTable,
} from 'react-table';
import { useSticky } from 'react-table-sticky';
import AutoSizer from 'react-virtualized-auto-sizer';
import { FixedSizeList } from 'react-window';

import styled from '@darajs/styled-components';
import { useDeepCompare, useThrottle, useThrottledState } from '@darajs/ui-utils';

import CategoricalFilter from '../filter/categorical-filter';
import DatetimeFilter from '../filter/datetime-filter';
import NumericFilter from '../filter/numeric-filter';
import Tooltip from '../tooltip/tooltip';
import { type ItemsRenderedPayload } from '../utils/use-infinite-loader';
import { Action, ActionCell, type ActionCol, Actions } from './cells/action-cell';
import DatetimeCell from './cells/datetime-cell';
import EditInputCell from './cells/edit-input-cell';
import EditSelectCell from './cells/edit-select-cell';
import { FilterContainer, HeaderIconWrapper, TextFilter, categorical, datetime, numeric } from './filters';
import SelectHeader from './headers/select-header';
import OptionsMenu from './options-menu';
import RenderRow, { shouldForwardProp } from './render-row';
import { DEFAULT_ROW_HEIGHT, type TableColumn } from './types';

const Wrapper = styled.div<{ $hasMaxRows: boolean }>`
    display: inline-block;
    width: 100%;
    max-width: 100%;
    padding: 1rem;

    ${(props) => !props.$hasMaxRows && `flex: 1 1 auto;`}
    &.sticky {
        [data-sticky-td] {
            position: sticky;
        }

        [data-sticky-last-left-td] {
            box-shadow: 4px 0 4px -3px ${(props) => props.theme.colors.shadowMedium};
        }

        [data-sticky-first-right-td] {
            box-shadow: -4px 0 4px -3px ${(props) => props.theme.colors.shadowMedium};
        }
    }
`;

const StyledFixedSizeList = styled(FixedSizeList)`
    /* this adds a fixed box shadow underneath the header */
    ::before {
        content: '';

        position: sticky;
        z-index: 5;
        inset: calc(2.5rem - 2px) 0 0;

        display: block;

        height: 1px;

        box-shadow: 0 3px 3px ${(props) => props.theme.colors.shadowLight};
    }
`;

const Header = styled.div`
    position: sticky;
    z-index: 4;
    top: 0;

    flex-direction: column;

    width: fit-content;
    min-width: 80px;

    /* needed as before box shadow pushes this dows by 1px */
    margin-top: -1px;
`;

const HeaderRow = styled.div`
    display: flex;
`;

const HeaderCell = styled.div`
    user-select: none;

    display: flex !important;
    align-items: center;
    justify-content: space-between;

    min-width: 80px;
    height: ${DEFAULT_ROW_HEIGHT}px;

    color: ${(props) => props.theme.colors.text};

    background-color: ${(props) => props.theme.colors.blue3};

    :not(:last-child) {
        border-right: 1px solid ${(props) => props.theme.colors.background};
    }

    :hover {
        /* stylelint-disable-next-line -- hard-coded classname */
        .tableSortArrow {
            color: ${({ theme }) => (theme.themeType === 'dark' ? theme.colors.mutedText : theme.colors.grey3)};
        }
    }
`;

interface HeaderContainerProps {
    // whether header is a simple string or a more complex component
    isPrimitiveHeader?: boolean;
}

const HeaderContentWrapper = styled.span<HeaderContainerProps>`
    overflow: hidden;
    flex: 1 1 auto;

    padding-left: ${(props) => (props.isPrimitiveHeader ? '1rem' : undefined)};

    text-overflow: ellipsis;
    white-space: nowrap;
`;

const HeaderTooltipContainer = styled.div<HeaderContainerProps>`
    display: flex;
    gap: 0.5rem;
    align-items: center;
    justify-content: center;

    width: ${(props) => (props.isPrimitiveHeader ? undefined : '100%')};
    max-width: ${(props) => (props.isPrimitiveHeader ? 'calc(100% - 3rem)' : undefined)};
`;

const HeaderCellButtonContainer = styled.div`
    display: flex;
    flex-direction: row;
    height: 100%;
`;

const HeaderIconsWrapper = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    justify-self: flex-end;
`;

const ResizeBorder = styled.div`
    /* prevents from scrolling while dragging on touch devices */
    touch-action: none;
    width: 10px;
    height: 100%;
`;

interface isSortedProp {
    isSorted: boolean;
}

const SortIcon = styled(FontAwesomeIcon).withConfig({ shouldForwardProp })<isSortedProp>`
    color: ${(props) => (props.isSorted ? (props.theme.themeType === 'dark' ? props.theme.colors.mutedText : props.theme.colors.grey3) : props.theme.colors.blue3)};
`;

const TooltipIcon = styled(FontAwesomeIcon)`
    color: ${(props) => props.theme.colors.mutedText};
`;

/**
 * A helper function to get the correct icon for the current column sort
 *
 * @param isSorted - whether the column is sorted or not
 * @param isSortedDesc - whether it is sorted in descending order
 */
const getSortIcon = (isSorted?: boolean, isSortedDesc?: boolean): IconDefinition => {
    if (!isSorted) {
        return faArrowUp;
    }
    return isSortedDesc ? faArrowDown : faArrowUp;
};

/**
 * Quick helper for remapping the sortId of a column to what the backend is expecting. Useful when the parser has
 * remapped they keys or structure of the object
 *
 * @param sortBy the sortBy from the react table state
 * @param columns the tables passed to the column
 */
const getSortKey = (sortBy: Array<SortingRule<string>>, columns: Array<TableColumn>): Array<SortingRule<string>> => {
    return sortBy.map((sort) => ({
        ...sort,
        // An empty sort key has historically used the column accessor.
        // oxlint-disable-next-line typescript/prefer-nullish-coalescing
        id: columns.find((col) => col.accessor === sort.id)?.sortKey || sort.id,
    }));
};

/** Regex for splitting alphanumeric segments - hoisted to avoid recreation per comparison */
const RE_SPLIT_ALPHANUMERIC = /([0-9]+)/g;

/**
 * Case-insensitive alphanumeric sort function for react-table.
 * Overrides the default alphanumeric sort to compare strings without regard to case.
 */
const caseInsensitiveAlphanumeric = (rowA: any, rowB: any, columnId: string): number => {
    const getVal = (row: any): string => {
        const val = row.values[columnId];
        if (val == null) {
            return '';
        }
        if (typeof val === 'number') {
            return Number.isNaN(val) || val === Infinity || val === -Infinity ? '' : String(val);
        }
        return typeof val === 'string' ? val : String(val);
    };
    const a = getVal(rowA).split(RE_SPLIT_ALPHANUMERIC).filter(Boolean);
    const b = getVal(rowB).split(RE_SPLIT_ALPHANUMERIC).filter(Boolean);

    const len = Math.min(a.length, b.length);
    for (let i = 0; i < len; i++) {
        const aa = a[i];
        const bb = b[i];
        const an = parseInt(aa, 10);
        const bn = parseInt(bb, 10);
        const aIsNaN = Number.isNaN(an);
        const bIsNaN = Number.isNaN(bn);

        if (aIsNaN && bIsNaN) {
            const cmp = aa.toLowerCase().localeCompare(bb.toLowerCase());
            if (cmp !== 0) {
                return cmp;
            }
            continue;
        }
        if (aIsNaN) {
            return 1;
        }
        if (bIsNaN) {
            return -1;
        }
        if (an !== bn) {
            return an > bn ? 1 : -1;
        }
    }
    return a.length - b.length;
};

/**
 * Quick helper for reordering the columns to have the left sticky columns first and the right sticky columns
 * in the end.
 *
 * @param columns the columns from the component props
 */
const orderStickyCols = (columns: Array<TableColumn>): Array<TableColumn> => {
    const leftStickyCols: Array<TableColumn> = [];
    const nonStickyCols: Array<TableColumn> = [];
    const rightStickyCols: Array<TableColumn> = [];
    columns.forEach((col) => {
        if (col.sticky === 'left') {
            leftStickyCols.push(col);
        } else if (col.sticky === 'right') {
            rightStickyCols.push(col);
        } else {
            nonStickyCols.push(col);
        }
    });
    return [...leftStickyCols, ...nonStickyCols, ...rightStickyCols];
};

/**
 * Helper to compute left offsets for left-sticky columns based on the widths of
 * all preceding left-sticky columns.
 *
 * This augments the column definitions with a `stickyOffset` property that is then
 * used when rendering headers and cells to correctly position multiple sticky
 * columns next to each other.
 *
 * @param columns - columns after sticky reordering and filter augmentation
 */
const appendStickyOffsets = (columns: Array<TableColumn>): Array<TableColumn> => {
    let leftOffset = 0;
    let rightOffset = 0;

    // Get a list of all the right sticky column widths, without the first one
    const rightStickyColumnWidths = columns
        .filter((col) => col.sticky === 'right')
        .slice(1)
        .map((col) => parseInt(col.width as any, 10) || 150);

    return columns.map((col) => {
        // Handle left-sticky columns: offset increases from left to right
        if (col.sticky === 'left') {
            const nextCol: TableColumn = {
                ...col,
                stickyOffset: leftOffset,
            };

            // Width can be a number or a px string; fall back to 150 if not set
            const width = parseInt(col.width as any, 10) || 150;
            leftOffset += width;

            return nextCol;
        }

        // Handle right-sticky columns: offset decreases from right to left
        if (col.sticky === 'right') {
            // Sum the widths of all the right sticky columns
            rightOffset = rightStickyColumnWidths.reduce((acc, width) => acc + width, 0);

            const nextCol: TableColumn = {
                ...col,
                stickyOffset: rightOffset,
            };

            // Remove the first width from the list
            rightStickyColumnWidths.shift();

            return nextCol;
        }

        return col;
    });
};

// Map of filter name -> filter component
const filterComponentMap: Record<string, React.ComponentType<any>> = {
    categorical: CategoricalFilter,
    datetime: DatetimeFilter,
    numeric: NumericFilter,
    text: TextFilter,
};

/**
 * Helper to append correct filter components to columns based on the filter function chosen
 *
 * @param columns columns to append components to;
 */
const appendFilterComponents = (columns: Array<TableColumn>): Array<TableColumn> => {
    return columns.map((col) => {
        if (!col.filter) {
            return col;
        }

        if (!(col.filter in filterComponentMap)) {
            throw new Error(
                `Invalid filter ${col.filter} encountered in column ${col.id}, only ${Object.keys(
                    filterComponentMap
                ).join(',')} are supported`
            );
        }

        return {
            ...col,
            Filter: filterComponentMap[col.filter],
        };
    });
};

/**
 * Helper function to create an action column
 *
 * @param actions: An array of actions to be added to this column
 * @param accessor: Optional parameter to define a unique accessor property if you have multiple action columns
 * @param sticky: Optional param to sticky the action column to left or right
 * @param disableSelectAll: optional parameter to exclude the select-all header even if SELECT action is added
 */
const createActionColumn = (
    actions: Array<ActionCol>,
    accessor?: string,
    sticky?: string,
    disableSelectAll = false
): TableColumn => {
    // 24 for width of each action and 12 padding either side
    const width = actions.includes(Actions.SELECT) ? 52 : actions.length * 24 + 24;
    return {
        Cell: ActionCell,
        Header: actions.includes(Actions.SELECT) && !disableSelectAll ? SelectHeader : '',
        // An empty accessor has historically used the action-column default.
        // oxlint-disable-next-line typescript/prefer-nullish-coalescing
        accessor: accessor || 'actions',
        actions,
        disableSortBy: true,
        maxWidth: width,
        minWidth: actions.includes(Actions.SELECT) ? 52 : 48,
        // Empty sticky values have historically disabled sticky positioning.
        // oxlint-disable-next-line typescript/prefer-nullish-coalescing
        sticky: (sticky || null) as 'left' | 'right' | undefined,
        width,
    };
};

/** Predefined cells */
const cells = {
    DATETIME: DatetimeCell,
    EDIT_INPUT: EditInputCell,
    EDIT_SELECT: EditSelectCell,
} as const;

/**
 * Handle exposed if attaching a `ref` to the Table
 */
export interface TableHandle {
    resetFilters(): void;
}

/**
 * Extra properties available on the Table function itself
 */
interface TableProperties {
    ActionColumn: (
        actions: Array<ActionCol>,
        accessor?: string,
        sticky?: string,
        disableSelectAll?: boolean
    ) => TableColumn;
    Actions: typeof Actions;
    cells: typeof cells;
}

export interface Props<T extends { [k: string]: any }> {
    /** Optional flag to enable or disable column hiding functionality */
    allowHiding?: boolean;
    /** An optional argument to specify the background color of the table either in hex or rgba format */
    backgroundColor?: string;
    /** Standard react className property */
    className?: string;
    /** An array of column definitions, see react-table docs for all options */
    columns: Array<TableColumn>;
    /** An array of data objects, each object should contain the keys defined as accessors in the column defs */
    data?: Array<T>;
    /** An optional function to retrieve an item from a virtualized dataset, use in conjunction with onItemsRendered */
    getItem?: (index: number) => T | undefined;
    /** An optional initial sort for the table */
    initialSort?: Array<SortingRule<string>>;
    /** The total number of items in the table, required when using the infinite loader */
    itemCount?: number;
    /** The maximum number of rows to display, useful when table is not in a flexed container */
    maxRows?: number;
    /** An optional handler for listening to any action buttons */
    onAction?: (actionId: string, input: any) => void | Promise<void>;
    /**
     * An optional onChange handler for listening to any changes from edit cells, the handler is called with the new
     * value, the rowIdx and the column id passed in as accessor. The Table component will not try and update the data
     * it has, it's up to the consuming component to apply the update and pass data in again.
     */
    onChange?: (value: any, rowIdx: number, colId: string) => void | Promise<void>;
    /** An optional handler for listening to a click on a row, will pass the callback the row that was clicked */
    onClickRow?: (row: T) => void | Promise<void>;
    /**
     * An optional onFilter handler, can be used to draw filtering logic up into the parent component, rather than being
     * done in the table itself
     */
    onFilter?: (filters: Filters<any>) => Promise<void>;
    /** An optional handler for triggering the infinite loader to fetch more data, use alongside getItem */
    onItemsRendered?: (payload: ItemsRenderedPayload) => Promise<void>;
    /**
     * An optional onSort handler, can be used to draw sorting logic up into the parent component, rather than being
     * done in the table itself
     */
    onSort?: (sort: Array<SortingRule<string>>) => void | Promise<void>;
    /** Optional flag to control whether or not to show additional table options */
    showTableOptions?: boolean;
    /** Pass through of the style prop to the root component */
    style?: React.CSSProperties;
    /** Pass through of the style prop to the table options Dropdown */
    tableOptionsStyle?: React.CSSProperties;
    /** Optional row height for the table */
    rowHeight?: number;

    /** Optional actions for the table */
    actions?: Array<ActionCol>;

    /**
     * Optional column(s) to use as the row data id. When an array, values are joined with underscores.
     */
    rowDataIdColumn?: string | string[];
}

type TableType = React.ForwardRefExoticComponent<Props<{ [k: string]: any }> & React.RefAttributes<TableHandle>> &
    TableProperties;

interface ColumnHeader extends HeaderGroup<object> {
    tooltip?: string;
    // Custom properties coming from our column definition
    sticky?: string;
    stickyOffset?: number;
}

// This helper function memoizes incoming props,
// To avoid causing unnecessary re-renders pure Row components.
const createItemData = memoize(
    (
        width,
        currentEditCell,
        headerGroups,
        rows,
        prepareRow,
        getItem,
        totalColumnsWidth,
        onClickRow,
        throttledClickRow,
        backgroundColor,
        mappedColumns,
        rowHeight,
        rowDataIdColumn
    ) => ({
        backgroundColor,
        currentEditCell,
        getItem,
        headerGroups,
        mappedColumns,
        onClickRow,
        prepareRow,
        rows,
        rowHeight,
        rowDataIdColumn,
        throttledClickRow,
        totalColumnsWidth,
        width,
    })
);

/**
 * The Table component builds on top of the thirdparty react-table library and aims to provide a simple outward facing
 * api. A table can be completely defined by passing in an array of columns and an array of data. The columns
 * definitions are the same as that of ReactTable and the data can be any JSON like data. For more info on column
 * definitions check the react table docs and examples:
 *
 * https://react-table.tanstack.com/docs/quick-start
 *
 * @param props - the component props
 */
const Table = forwardRef(
    <T extends { [k: string]: any }>(
        {
            allowHiding,
            actions,
            backgroundColor,
            className,
            columns,
            data,
            getItem,
            initialSort = [],
            itemCount,
            maxRows,
            onAction,
            onChange,
            onClickRow,
            onItemsRendered,
            rowDataIdColumn,
            onFilter,
            onSort,
            rowHeight,
            showTableOptions,
            style,
            tableOptionsStyle,
        }: Props<T>,
        ref: React.ForwardedRef<TableHandle>
    ) => {
        // This state helps in retaining the current sorted column even if the data gets updated
        const [currentSortBy, setCurrentSortBy] = useState<Array<SortingRule<string>>>(initialSort);

        // Zero and NaN have historically selected the default row height.
        // oxlint-disable-next-line typescript/prefer-nullish-coalescing
        const tableRowHeight = rowHeight || DEFAULT_ROW_HEIGHT;
        // Oxlint cannot infer that useDeepCompare returns a stable dependency list.
        // oxlint-disable react-hooks/exhaustive-deps
        useEffect(
            () => {
                setCurrentSortBy(initialSort);
            },
            useDeepCompare([initialSort])
        );
        // oxlint-enable react-hooks/exhaustive-deps

        if (!data && !getItem) {
            throw new Error('One of data and getItem must be passed to the table component');
        }

        if (getItem && (!onItemsRendered || !Number.isFinite(itemCount))) {
            throw new Error('itemCount and onItemsRendered must also be passed when using the table in infinite mode');
        }

        const [currentEditCell, throttledSetEditCell, immediateSetEditCell] = useThrottledState<
            [number, string | number] | undefined
        >(undefined, 500);

        // ClickRow is throttled so multiple or double clicks don't fire multiple events
        const throttledClickRow = useThrottle(onClickRow!, 500);

        const onStopEdit = (): void => {
            throttledSetEditCell(undefined);
        };

        const onStartEdit = (e?: React.MouseEvent<HTMLSpanElement>): void => {
            const cell = e?.currentTarget?.getAttribute('data-cell')?.split(',');
            if (!cell || cell?.length !== 2) {
                throttledSetEditCell(undefined);
                return;
            }
            // This pattern lets clicking on a new cell be instant, but then calls the throttled version as well to
            // overwrite any blur calls that are pending. This allows the blur throttle to be longer without making the UI
            // feel sluggish, which makes the blur much less likely to overwrite the current edit cell.
            immediateSetEditCell([Number(cell[0]), cell[1]]);
            throttledSetEditCell([Number(cell[0]), cell[1]]);
        };

        // If the component is in infinite mode, then the table needs an array of data to work with
        const infiniteData = useMemo(() => Array(itemCount).fill(0), [itemCount]);

        /**
         * Columns with transformations applied:
         * - action column added if actions prop is provided
         * - re-ordered using sticky - to have left sticky columns first and right sticky columns in the end
         * - filter components appended based on filter chosen
         * - sticky offsets calculated for left-sticky columns
         */
        const mappedColumns = useMemo(() => {
            let processedColumns = columns;

            // Add action column if actions prop is provided
            if (actions && actions.length > 0) {
                const actionColumn = createActionColumn(actions);
                processedColumns = [...columns, actionColumn];
            }

            return appendStickyOffsets(appendFilterComponents(orderStickyCols(processedColumns)));
        }, [columns, actions]);

        // Check if the table has fixed columns, then only apply sticky hooks and classes based on this
        const hasFixedColumns = useMemo(() => mappedColumns.some((column) => 'sticky' in column), [mappedColumns]);
        // Calculate table column manually here in case it's passed in with px, useTable version goes to NaN
        const totalColumnsWidth = useMemo(
            () => mappedColumns.reduce((acc, column) => acc + (parseInt(column.width as any, 10) || 150), 0),
            [mappedColumns]
        );

        // Available filters (in addition to the default 'text' filter)
        const filterTypes = useMemo(
            () => ({
                categorical,
                datetime,
                numeric,
            }),
            []
        );

        const {
            getTableProps,
            getTableBodyProps,
            headerGroups,
            rows,
            prepareRow,
            state: { sortBy, filters },
            setAllFilters,
            resetResizing,
            allColumns,
        } = useTable<any>(
            {
                columns: mappedColumns,
                data: data ?? infiniteData,
                filterTypes,
                sortTypes: {
                    alphanumeric: caseInsensitiveAlphanumeric,
                },
                initialState: {
                    sortBy: currentSortBy.map((sort) => ({
                        ...sort,
                        id: mappedColumns.find((col) => [col.sortKey, col.accessor].includes(sort.id))!.accessor,
                    })),
                },
                // In infinite mode, don't filter client-side
                manualFilters: !data,
                manualSortBy: !!onSort,
                onAction,
                onChange,
                onStartEdit,
                onStopEdit,
            },
            useFilters,
            useFlexLayout,
            useSortBy,
            useResizeColumns,
            ...(hasFixedColumns ? [useSticky] : [])
        );

        useImperativeHandle(ref, () => ({
            resetFilters() {
                setAllFilters([]);
            },
        }));

        // If onSort is passed then delegate sorting to parent component
        useEffect(() => {
            if (onSort) {
                void onSort(getSortKey(sortBy, mappedColumns));
            } else {
                setCurrentSortBy(sortBy);
            }
            // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [onSort, sortBy]);

        useEffect(() => {
            if (onFilter) {
                void onFilter(filters);
            }
        }, [onFilter, filters]);

        const tableProps = getTableBodyProps();
        const renderTable = useCallback(
            ({ children, style: tableStyle, ...rest }: any) => {
                return (
                    <div key="table-inner">
                        <Header style={{ width: `max(${totalColumnsWidth}px, 100%)` }}>
                            {headerGroups.map((headerGroup) => {
                                const { key: headerGroupKey, ...headerGroupProps } = headerGroup.getHeaderGroupProps();
                                return (
                                    <HeaderRow key={headerGroupKey} {...headerGroupProps}>
                                        {headerGroup.headers.map((col: ColumnHeader, cidx) => {
                                            const { key: headerCellKey, ...headerProps } = col.getHeaderProps();
                                            const sortProps = col.getSortByToggleProps();
                                            const headerContent = col.render('Header');
                                            const resizerProps = col.getResizerProps();
                                            const numVisibleColumns = allColumns.filter(
                                                (column) => column.isVisible
                                            ).length;
                                            const showSort = !col.disableSortBy;
                                            const showFilter = col.canFilter && col.filter;
                                            const showOptions = cidx === numVisibleColumns - 1 && showTableOptions;
                                            const showHeaderCellButtonContainer =
                                                Boolean(showSort) || Boolean(showFilter) || Boolean(showOptions);
                                            return (
                                                <HeaderCell
                                                    key={headerCellKey}
                                                    {...headerProps}
                                                    style={{
                                                        ...headerProps.style,
                                                        maxWidth: col.maxWidth,
                                                        // If width calc has messed up then use the raw width from the column
                                                        width:
                                                            (headerProps.style as any).width === 'NaNpx'
                                                                ? mappedColumns[cidx].width
                                                                : (headerProps.style as any).width,
                                                        // For left-sticky columns, explicitly set the left offset so
                                                        // multiple sticky columns are positioned correctly next to
                                                        // each other.
                                                        ...(col.sticky === 'left' &&
                                                        typeof col.stickyOffset === 'number'
                                                            ? {
                                                                  left: `${col.stickyOffset}px`,
                                                              }
                                                            : {}),
                                                        ...(col.sticky === 'right' &&
                                                        typeof col.stickyOffset === 'number'
                                                            ? {
                                                                  right: `${col.stickyOffset}px`,
                                                              }
                                                            : {}),
                                                    }}
                                                >
                                                    <HeaderTooltipContainer
                                                        isPrimitiveHeader={typeof headerContent === 'string'}
                                                    >
                                                        <HeaderContentWrapper
                                                            {...sortProps}
                                                            isPrimitiveHeader={typeof headerContent === 'string'}
                                                            title={
                                                                typeof headerContent === 'string' ? headerContent : ''
                                                            }
                                                        >
                                                            {headerContent}
                                                        </HeaderContentWrapper>
                                                        {col.tooltip && (
                                                            <Tooltip content={col.tooltip}>
                                                                <TooltipIcon icon={faCircleQuestion} />
                                                            </Tooltip>
                                                        )}
                                                    </HeaderTooltipContainer>
                                                    {showHeaderCellButtonContainer && (
                                                        <HeaderCellButtonContainer>
                                                            <HeaderIconsWrapper>
                                                                {showSort && (
                                                                    <HeaderIconWrapper>
                                                                        <SortIcon
                                                                            {...sortProps}
                                                                            className="tableSortArrow"
                                                                            icon={getSortIcon(
                                                                                col.isSorted,
                                                                                col.isSortedDesc
                                                                            )}
                                                                            isSorted={col.isSorted}
                                                                        />
                                                                    </HeaderIconWrapper>
                                                                )}
                                                                {showFilter ? <FilterContainer col={col} /> : null}

                                                                {showOptions && (
                                                                    <OptionsMenu
                                                                        allColumns={allColumns}
                                                                        allowColumnHiding={allowHiding}
                                                                        numVisibleColumns={numVisibleColumns}
                                                                        resetResizing={resetResizing}
                                                                        setAllFilters={setAllFilters}
                                                                        style={tableOptionsStyle}
                                                                    />
                                                                )}
                                                            </HeaderIconsWrapper>
                                                            <ResizeBorder {...resizerProps} />
                                                        </HeaderCellButtonContainer>
                                                    )}
                                                </HeaderCell>
                                            );
                                        })}
                                    </HeaderRow>
                                );
                            })}
                        </Header>
                        <div key="table-body-inner" {...tableProps} {...rest} style={tableStyle}>
                            {children}
                        </div>
                    </div>
                );
            },
            // eslint-disable-next-line react-hooks/exhaustive-deps
            useDeepCompare([tableProps, totalColumnsWidth, headerGroups])
        );

        return (
            <Wrapper
                {...getTableProps()}
                $hasMaxRows={!!maxRows}
                className={`${className} ${hasFixedColumns ? 'sticky' : ''}`}
                style={{ height: maxRows ? (Math.min(rows.length, maxRows) + 1) * tableRowHeight : '100%', ...style }}
            >
                <AutoSizer>
                    {({ height, width }) => {
                        return (
                            <StyledFixedSizeList
                                height={height}
                                innerElementType={renderTable}
                                itemCount={itemCount ?? rows.length}
                                itemData={createItemData(
                                    width,
                                    currentEditCell,
                                    headerGroups,
                                    rows,
                                    prepareRow,
                                    getItem,
                                    totalColumnsWidth,
                                    onClickRow,
                                    throttledClickRow,
                                    backgroundColor,
                                    mappedColumns,
                                    tableRowHeight,
                                    rowDataIdColumn
                                )}
                                itemSize={tableRowHeight}
                                key="table-list"
                                onItemsRendered={onItemsRendered}
                                style={{
                                    overflowX: width < totalColumnsWidth ? 'auto' : 'hidden',
                                    overflowY: height < (rows.length + 1) * tableRowHeight ? 'auto' : 'hidden',
                                }}
                                width={width}
                            >
                                {RenderRow as React.ComponentType<any>}
                            </StyledFixedSizeList>
                        );
                    }}
                </AutoSizer>
            </Wrapper>
        );
    }
) as TableType;

Table.displayName = 'Table';

/**
 * A pre-made action column, just pass a list of actions to add them as a column, optional accessor property if you want
 * multiple action columns on a single table
 *
 * @param actions: An array of actions to be added to this column
 * @param accessor: Optional parameter to define a unique accessor property if you have multiple action columns
 * @param sticky: Optional param to sticky the action column to left or right
 * @param disableSelectAll: optional parameter to exclude the select-all header even if SELECT action is added
 */
Table.ActionColumn = createActionColumn;
Table.Actions = Actions;
Table.cells = cells;

export { Action as TableAction };
export default Table;
