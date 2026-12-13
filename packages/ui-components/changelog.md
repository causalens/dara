---
title: Changelog
---

## NEXT

- Improved dark theme contrast for field placeholders, focus rings, tabs, button bars, filter icons and status labels. Active table filters also have a visible outline.
- Outlined buttons in dark mode have a subtle fill and neutral border, with brighter primary and error labels.
- Filled controls, error tooltips and progress bars use the foreground colour for their respective fills. Progress bars follow the active theme and choose a contrasting label for custom hex colours.
- `CodeViewer` follows a dark app theme with a recessed panel and GitHub-dark token colours when no `codeTheme` is set; explicit `codeTheme` values keep their look.

## 1.29.3

- Internal: Upgraded build tooling to Vite 8 for faster builds.

## 1.26.12

- Internal: Hardened JavaScript dependency versions and removed unused build and test tooling dependencies.

## 1.26.5
- Made table sorting case-insensitve

## 1.26.2
- Added row_data_id_column to the table to add a `data-row-id` attribute to the html item to make it easier to test
- Fixed issue where the properties being passed when action is fired is the UI index-based property names instead of the original property names.

## 1.25.1
 - Added fix on table stickiness property
 - Added way to adjust table row height
 - Added functionality to inject actions into the table via dara-components

## 1.21.24

- When there is only a single action in an `ActionCell` we make sure that clicking the whole cell should trigger that action.


## 1.21.8

- Exported markdown component wrapper and code display component

## 1.21.1

- Set the `id_` property as the default id to all components in the library to allow for more precise identification of components


## 1.20.0

- Fixed an issue where `SectionedList` would not update the input value when clicking on an item.
- Updated the `SectionedList` component to support placeholder text.

## 1.19.1

- Added a new `Dropdown` and `DropdownMenu` components which now match the rest of the UI kit
- Visual upgrade to `ContextMenu` to use the new `Dropdown` component
- Added `useContextMenu` hook for non-HOC usage of `ContextMenu`
- Fixed versioning issues with `react-aria-components`
- Pinned `@fortawesome/react-fontawesome` to `0.2.2`

## 1.17.4

- Fixed an issue where `Table`'s filter components would not show when clicking on the filter icon.

## 1.16.23

- Updated `UploadDropzone` to pass file rejection information to improve error handling in wrapper components.

## 1.16.15

- Migrated `Tooltip` component to use Floating UI instead of tippy.js.
- Removed `tippy.js` dependency.

## 1.15.1

- Fixed an issue where `NumericInput` would display a duplicate error message
- Fixed an issue where `Multiselect` would not display error borders

## 1.13.1

-   Fixed an issue with `NumericInput` where in controlled mode if number ended in `.` this could not be erased.

## 1.12.7

-   Fix an issue where body's `line-height` was not consistent across packages.
-   Improve default `Markdown` styling to show borders for tables
-   `Input` and `NumericInput` components now accept all standard HTML element props
-   Remove redundant props from `Input` and `NumericInputProps` interfaces
-   Fix `Textarea` text not being initially aligned in `Chat` component.
-   Fixed an issue where `FilterStatusButton` was not registered as expected.

## 1.12.5

-   Fix an issue where `CodeViewer` component component could overflow its container.

## 1.11.4

-   Updated `Chat` component to support a non "popup" version. This can be set with the `isPopup` flag. It has also gained three other customization props `placeholder`, `chatTitle`, `loadingComponent`.
-   `Chat` component UI improvements according to latest design.
-   Added two new props to `UserData` allowing to set bubble color and content in chat messages for a given user.
-   `Textarea` component now supports `maxHeight` which when set it allows component to grow according to the size of its content.
-   Updated `Chat` component to use `CodeViewer` when rendering code blocks in messages. This is now also supported by default by the `Markdown` component.
-   Added new `CodeViewer` component.


## 1.10.1

-   Fixed an issue where `Switch` appeared off centre when the base font size was changed.

## 1.9.6

-   Increased performance of `Select`, `Multiselect`, `ComboBox`, `ContextMenu`, `DatepickerSelect`, `SectionedList` components in large lists by up to 485x.
-   Fixed a crash when `null` was passed to `MultiSelect`'s `selectedItems` prop.

## 1.9.5

-   Fixed an issue where select components would sometimes error out with "Maximum update depth..." React error

## 1.9.3

-   Fixed a downshift ref warning in `Select` and `DatepickerSelect` components.


## 1.9.2

-   Removed margin from `Chat` component
-   Fixed an issue where `Select`, `ComboBox`, `ContextMenu`, `DatepickerSelect`, `SectionedList`, `Table.OptionsMenu` components would rerender when scrolling.
-   Migrated `Select`, `ComboBox`, `ContextMenu`, `DatepickerSelect`, `SectionedList`, `Table.OptionsMenu` to use Floating UI instead of Popper.
-   Removed `@popperjs/core` and `react-popper` dependencies.

## 1.9.1

-   Fixed an issue where `MultiSelect` component would rerender when scrolling.
-   Migrated `MultiSelect` to use Floating UI instead of Popper.

## 1.9.0

-   `Chat` component now displays its messages content as `Markdown`.
-   `Chat` component now displays next line breaks.
-   `Textarea` component when `onComplete` prop is passed adds next line with shift + enter.
-   Added a new `Markdown` component.
-   **Breaking** `Chat` now takes a `active_user` prop, and display user info in each message.
-   **Breaking** `Chat` component now only allows users that wrote a message to edit it.

## 1.8.0

-   **Breaking** In `Chat` messages, changed `timestamp` prop to be divided into two `created_at` and `updated_at`.
-   Added "(edited)" indicator to the messages which have been edited in the `Chat` component.
-   `Chat` will now send a message when `Enter` is pressed by the user.
-   `Chat` now shows a disabled state for the `Send` button if the message to be sent is empty.

## 1.7.2

-   Fixed an issue where if a word was too long, such as in an url, the `Chat` message would overflow instead of wrap.
-   Fixed an issue where in `Chat` component if a newline character was added to a comment, on subsequent reloads it would show '/n' in the message.

## 1.7.1

-   Added a new `Chat` component.

## 1.7.0

-   Fixed an issue with `NumericInput` where one could not enter decimal numbers ending in 0.
-   Fixed an issue where one was not able to type a negative number in `NumericInput` in controlled mode unless they started with the number before the sign.

## 1.6.1

-   `UploadDropzone` now has `enablePaste` prop to conditionally activate paste functionality, allowing for more customizable behavior. By default, pasting text directly into the `UploadDropzone` is now disabled, requiring explicit activation via the `enablePaste` prop.

## 1.6.0

-   `ContextMenu` component is now offset a few pixels from the cursor to prevent the first item from being accidentally selected when the context menu is opened.

## 1.5.2

-   Fixed an issue where if selecting the start or end date in a `Datepicker` always resulted in the user selecting the whole range instead of the selected input.
-   Fixed an issue where the filled button in the dark theme was using the wrong color, now it uses `blue1` color.

## 1.4.4

-   Added `onKeyDown` prop to NumericInput to bubble up keydown events
-   Added the `onChange` property to the `onChange` callback dependency

## 1.4.3

-   Pinned fortawesome to `~6.4.0`

## 1.4.1

-   Exposed the Tippyjs delay prop on the `Tooltip` component.

## 1.2.3

-   Fixed an issue where `RadioGroup`'s state was updated twice.

## 1.2.1

-   Fixed an issue where `NumericInput` width could not be changed.
-   Fixed an issue where `NumericInput` overflowed when hovered.
-   Fixed an issue where `NumericInput` input did not take full space available to it.
-   Fixed an issue where `Datepicker` could be overlapped by other components in a horizontal container.
-   Fixed an issue where `Multiselect`'s input took too much space

## 1.1.0

-   Fixed an issue where `Datepicker` in controlled mode would sometimes end up in an infinite loop.
-   Fixed an issue where `Datepicker` if range was given did not show end year in the select.
-   Fixed an issue where `Table` column resizing would not affect cell width.
-   Fixed an issue where `Multiselect` items would overflow when fixed height was given.

## 1.0.1

-   Fixed an issue where `CarouselItem` component could overflow into next component.
-   Fixed an issue where text was not wrapped in `Carousel` component.
-   Fixed an issue where `Switch` component did not respect the root font size

## 1.0.0

-   Initial release
-   Memoize `Table` rows to improve performance.
