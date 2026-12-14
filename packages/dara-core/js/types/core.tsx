import type { Location, NavigateFunction, NavigateOptions, Path, UIMatch } from 'react-router';
import { type CallbackInterface } from 'recoil';
import * as z from 'zod/v4';

import { type DefaultTheme } from '@darajs/styled-components';
import { type NotificationPayload, useNotifications } from '@darajs/ui-notifications';
import { type SortingRule } from '@darajs/ui-utils';

import { type RequestExtras } from '@/api/http';
import { type WebSocketClientInterface } from '@/api/websocket';

export interface NormalizedPayload<T> {
    data: T;
    lookup: Record<string, any>;
}

export interface TaskResponse {
    task_id: string;
}

/** A single theme, optionally swapped at runtime through a Variable */
export interface SingleConfigTheme {
    base?: 'dark' | 'light';
    main: 'dark' | 'light' | DefaultTheme | Variable<'dark' | 'light' | DefaultTheme>;
}

/** What the viewer picked: a fixed colour scheme, or whatever their OS uses */
export type ThemeMode = 'light' | 'dark' | 'system';

/** The colour scheme a page is showing */
export type ColorScheme = 'light' | 'dark';

/**
 * A light and a dark theme the viewer switches between; colours each leaves out come from the default light or dark
 * theme respectively. Partial themes arrive from Python with `null` for the colours they leave out.
 */
export interface ModesConfigTheme {
    main: SingleVariable<ThemeMode, ThemeModeStore> & { default: ThemeMode; store: ThemeModeStore };
    dark: Partial<DefaultTheme>;
    light: Partial<DefaultTheme>;
}

export type ConfigTheme = SingleConfigTheme | ModesConfigTheme;

export function isModesConfigTheme(configTheme: ConfigTheme): configTheme is ModesConfigTheme {
    return 'light' in configTheme;
}

/**
 * Separate from the main component system, since we can't use component registry for this yet
 */
export interface AuthComponent {
    js_module: string;
    js_name: string;
    py_module: string;
}

interface AuthComponents {
    [route: string]: AuthComponent;
    login: AuthComponent;
    logout: AuthComponent;
}

export interface DependencyGraph {
    derived_variables: Record<string, DerivedVariable>;
    py_components: Record<string, PyComponentInstance>;
}

export interface BaseRouteDefinition {
    case_sensitive: boolean;
    id: string;
    full_path: string;
    fallback?: ComponentInstance;
    name?: string;
    on_load?: Action;
    dependency_graph?: DependencyGraph;
}

export interface IndexRouteDefinition extends BaseRouteDefinition {
    index: true;
    __typename: 'IndexRoute';
}

export interface PageRouteDefinition extends BaseRouteDefinition {
    path: string;
    children: Array<RouteDefinition>;
    __typename: 'PageRoute';
}

export interface LayoutRouteDefinition extends BaseRouteDefinition {
    children: Array<RouteDefinition>;
    __typename: 'LayoutRoute';
}

export interface PrefixRouteDefinition extends BaseRouteDefinition {
    path: string;
    children: Array<RouteDefinition>;
    __typename: 'PrefixRoute';
}

export type RouteDefinition =
    | IndexRouteDefinition
    | PageRouteDefinition
    | LayoutRouteDefinition
    | PrefixRouteDefinition;

export interface RouterDefinition {
    children: Array<RouteDefinition>;
    route_matches: SingleVariable<RouteMatch[]>;
    default_path: string | null;
}

/**
 * Route match, as expected by Dara Router.route_matches variable
 */
export interface RouteMatch {
    id: string;
    pathname: string;
    params: Record<string, any>;
    definition: RouteDefinition;
}

/**
 * Create a RouteMatch array from a UIMatch array and a definition map
 *
 * @param uiMatches UI matches
 * @param definitionMap definition map
 */
export function createRouteMatches(uiMatches: UIMatch[], definitionMap: Map<string, RouteDefinition>): RouteMatch[] {
    return uiMatches
        .filter((m) => definitionMap.has(m.id))
        .map((m) => {
            const routeDef = definitionMap.get(m.id)!;

            return {
                id: m.id,
                pathname: m.pathname,
                params: m.params,
                definition: routeDef,
            } satisfies RouteMatch;
        });
}

export interface RouterPath extends Path {
    params: Record<string, any>;
}

type BuildMode = 'AUTO_JS' | 'PRODUCTION';

export interface DaraData {
    auth_components: AuthComponents;
    actions: Record<string, ActionDef>;
    build_mode: BuildMode;
    build_dev: boolean;
    components: Record<string, JsComponent>;
    application_name: string;
    context_components: Array<ComponentInstance<Record<never, any>>>;
    enable_devtools: boolean;
    live_reload: boolean;
    powered_by_causalens: boolean;
    theme: ConfigTheme;
    title: string;
    router: RouterDefinition;
}

// the registries are stored separately as they might get updated
export type Config = Omit<DaraData, 'actions' | 'components'>;

export type QueryCombinator = 'OR' | 'AND';

export interface ClauseQuery {
    clauses: FilterQuery[];
    combinator: QueryCombinator;
}

export type QueryOperator = 'EQ' | 'CONTAINS' | 'LT' | 'GT' | 'BT' | 'NE';

export interface ValueQuery {
    column: string;
    operator: QueryOperator;
    value: any;
}

export type FilterQuery = ClauseQuery | ValueQuery;

export interface Pagination {
    limit?: number;
    offset?: number;
    sort?: SortingRule;
    index?: number;
}

type CacheType = 'session' | 'global' | 'user';

interface CachePolicy {
    /**
     * Cache policy name. Frontend does not use this, but it is used by the backend to determine how to cache the variable.
     */
    policy: string;
    /**
     * Cache type name, i.e. whether to scope the cached results to the current session, user, or globally.
     */
    cache_type: CacheType;
}

export interface PersistenceStore {
    __typename: string;
}

export interface BackendStore extends PersistenceStore {
    __typename: 'BackendStore';
    uid: string;
    scope: 'global' | 'user';
    readonly: boolean;
}

export interface QueryParamStore extends PersistenceStore {
    __typename: 'QueryParamStore';
    query: string;
}

export interface BrowserStore extends PersistenceStore {
    __typename: 'BrowserStore';
}

export interface ThemeModeStore extends PersistenceStore {
    __typename: '_ThemeModeStore';
}

export interface PathParamStore extends PersistenceStore {
    __typename: '_PathParamStore';
    param_name: string;
}

export function isPathParamStore(store: PersistenceStore): store is PathParamStore {
    return store.__typename === '_PathParamStore';
}

export interface RouteMatchStore extends PersistenceStore {
    __typename: '_RouteMatchStore';
}

export function isRouteMatchStore(store: PersistenceStore): store is RouteMatchStore {
    return store.__typename === '_RouteMatchStore';
}

export interface LoopVariable {
    __typename: 'LoopVariable';
    uid: string;
    nested: string[];
}

/**
 * A nested key can be a string or a LoopVariable for dynamic access within a For loop.
 */
export type NestedKey = string | LoopVariable;

export interface SingleVariable<T = any, TStore extends PersistenceStore = PersistenceStore> {
    __typename: 'Variable';
    default: T | DerivedVariable;
    nested: NestedKey[];
    store?: TStore;
    uid: string;
}

export interface DerivedVariable {
    __typename: 'DerivedVariable';
    cache?: null | CachePolicy;
    deps: Array<any>;
    nested: NestedKey[];
    polling_interval?: Variable<number | null> | number | null;
    uid: string;
    variables: Array<any>;
    /**
     * Field injected by loop variable logic, should be treated as a different variable instance
     * and use different client-side cache
     * */
    loop_instance_uid?: string;
}

export interface SwitchVariable<T = any, TCondition = any> {
    __typename: 'SwitchVariable';
    uid: string;
    value: Condition<TCondition> | Variable<TCondition> | TCondition;
    value_map: Variable<Record<string, T>> | Record<string, T>;
    default?: Variable<T> | T;
}

export interface StateVariable {
    __typename: 'StateVariable';
    uid: string;
    parent_variable: DerivedVariable;
    property_name: 'loading' | 'error' | 'hasValue';
}

export type DataFrame = Array<{
    [col: string]: any;
}>;

export interface ServerVariable {
    __typename: 'ServerVariable';
    uid: string;
    scope: 'global' | 'user';
}

export interface StreamVariable {
    __typename: 'StreamVariable';
    uid: string;
    variables: Array<any>;
    key_accessor: string | null;
    nested: NestedKey[];
}

export type AnyVariable<T> =
    | SingleVariable<T>
    | DerivedVariable
    | SwitchVariable<T>
    | StateVariable
    | ServerVariable
    | StreamVariable;
export type Variable<T> = SingleVariable<T> | DerivedVariable | SwitchVariable<T> | StateVariable;

export interface ResolvedDerivedVariable {
    deps: Array<number>;
    force_key?: string | null;
    type: 'derived';
    uid: string;
    values: Array<any>;
    nested: Array<string>;
}

export interface ResolvedServerVariable {
    type: 'server';
    uid: string;
    sequence_number: number;
}

export interface ResolvedSwitchVariable {
    type: 'switch';
    uid: string;
    // either of those can be a variable
    value: any;
    value_map: any;
    default: any;
}

export type ModuleContent = {
    [componentOrActionName: string]: React.ComponentType<any> | ActionHandler<any>;
};

export enum ComponentType {
    JS = 'js',
    PY = 'py',
}

export interface JsComponent {
    js_component?: string;
    js_module: string;
    name: string;
    py_module: string;
    type: ComponentType.JS;
}

export interface PyComponent {
    name: string;
    type: ComponentType.PY;
}

export type Component = JsComponent | PyComponent;

export interface ErrorHandlingConfig {
    description: string;
    raw_css?: React.CSSProperties | string | Variable<React.CSSProperties | string>;
    title: string;
}

export interface BaseFallbackProps extends BaseComponentProps {
    suspend_render: boolean | number;
}

/**
 * Base props all components have
 */
export interface BaseComponentProps {
    [key: string]: any;
    error_handler?: ErrorHandlingConfig;
    fallback?: ComponentInstance<BaseFallbackProps>;
    raw_css?: React.CSSProperties | string;
    style?: React.CSSProperties;
    track_progress?: boolean;
    id_?: string;
}

/**
 * Base styling props
 */
export interface BaseStylingProps {
    /** How to align component, either itself or children within */
    align?: string;
    /** The background color of the element */
    background?: string;
    /** Apply strong emphasis to text */
    bold?: boolean;
    /** Apply a border around the element */
    border?: string;
    /** Set the radius of an element's corners */
    border_radius?: string;
    /** Component children */
    children?: Array<ComponentInstance | null>;
    /** Unique name of component */
    className?: string;
    /** Set the color of the text */
    color?: string;
    /** Category of component, for styling purposes */
    component_category?: string;
    /** Apply a different font family to the component */
    font?: string;
    /** Apply a different font size to the component */
    font_size?: string;
    /** Height of component, optional */
    height?: string;
    /** Apply weak emphasis to text */
    italic?: boolean;
    /** Apply a margin to the element */
    margin?: string;
    /** Apply a minimum width to the component */
    max_width?: string;
    /** Apply a maximum width to the component */
    min_width?: string;
    /** Apply padding to the element */
    padding?: string;
    /** Define the position of the element */
    position?: string;
    /** Whether to underline text */
    underline?: boolean;
    /** Width of component, optional */
    width?: string;
}

/**
 * Props of a component implementing the base styling props
 */
export type StyledComponentProps = BaseComponentProps & BaseStylingProps;

export interface LayoutComponentProps extends StyledComponentProps {
    justify?: string;
}

export interface ComponentInstance<Props = BaseComponentProps> {
    name: string;
    props: Props;
    uid: string;
    /**
     * Field injected by loop variable logic, should be treated as a different component instance
     * and use different client-side cache
     * */
    loop_instance_uid?: string;
}

export type PyComponentInstance = ComponentInstance<
    BaseComponentProps & {
        func_name: string;
        dynamic_kwargs: Record<string, AnyVariable<any>>;
        js_module: string | null;
        polling_interval: Variable<number | null> | number | null;
    }
>;

export interface RawString extends ComponentInstance<{ content: string }> {
    name: 'RawString';
}

export function isRawString(instance: ComponentInstance): instance is RawString {
    return instance.name === 'RawString';
}

export interface InvalidComponent extends ComponentInstance<{ error: string }> {
    name: 'InvalidComponent';
}

export function isInvalidComponent(instance: ComponentInstance): instance is InvalidComponent {
    return instance.name === 'InvalidComponent';
}

export interface RouteContent {
    content: ComponentInstance;
    name: string;
    /** Action to execute upon visiting the page */
    on_load: Action;
    route: string;
}

export interface RouteLink {
    icon?: string;
    name: string;
    route: string;
}

export interface Task {
    taskId: string;
    varUid: string;
}

export interface Template {
    layout: ComponentInstance;
    name: string;
}

export enum ConditionOperator {
    EQUAL = 'equal',
    GREATER_EQUAL = 'greater_equal',
    GREATER_THAN = 'greater_than',
    LESS_EQUAL = 'less_equal',
    LESS_THAN = 'less_than',
    NOT_EQUAL = 'not_equal',
    TRUTHY = 'truthy',
}

export interface Condition<T> {
    __typename: 'Condition';
    operator: ConditionOperator;
    other: any;
    variable: Variable<T>;
}

/**
 * Map of available global events,
 * format: {eventName: eventData}
 */
export interface DaraEventMap {
    SERVER_COMPONENT_LOADED: { name: string; uid: string; value: ComponentInstance };
    DERIVED_VARIABLE_LOADED: { variable: DerivedVariable; value: any };
    PLAIN_VARIABLE_LOADED: { variable: SingleVariable<any>; value: any };
    STATE_VARIABLE_LOADED: { variable: StateVariable; value: any };
}

/**
 * Event type
 */
export type DaraEventType = keyof DaraEventMap;

/** Discriminated union of all available events */
export type DaraEvent = {
    [K in DaraEventType]: { type: K; data: DaraEventMap[K] };
}[DaraEventType];

export type EventMap = Record<string, any>;
export type UnionFromMap<M extends EventMap> = {
    [K in keyof M]: { type: K; data: M[K] };
}[keyof M];

export interface IEventBus<MapT extends EventMap> {
    publish<T extends keyof MapT>(type: T, data: MapT[T]): void;
    subscribe(callback: (event: UnionFromMap<MapT>) => void): () => void;
}

export interface ActionDef {
    /**
     * Action name
     */
    name: string;
    /**
     * Name of the JS module containing the action implementation
     */
    js_module: string;
    /**
     * Name of the Python module containing the action implementation
     */
    py_module: string;
}

export const ActionImpl = z.looseObject({
    name: z.string(),
    __typename: z.literal('ActionImpl'),
});
export type ActionImpl = z.infer<typeof ActionImpl>;

export interface UpdateVariableImpl extends ActionImpl {
    variable: SingleVariable<any>;
    value: any;
}

export interface TriggerVariableImpl extends ActionImpl {
    variable: DerivedVariable;
    force: boolean;
}

export interface NavigateToImpl extends ActionImpl {
    url: string | Partial<RouterPath>;
    new_tab: boolean;
    options?: NavigateOptions;
}

export interface ResetVariablesImpl extends ActionImpl {
    variables: Array<AnyVariable<any>>;
}

export interface DownloadVariableImpl extends ActionImpl {
    variable: SingleVariable<any> | DerivedVariable | ServerVariable;
    file_name?: string;
    type: 'csv' | 'json' | 'xlsx';
}

export interface CopyToClipboardImpl extends ActionImpl {
    value: string;
    success_message: string | null;
    error_message: string | null;
}

export type NotifyImpl = ActionImpl & NotificationPayload;

export interface GlobalTaskContext {
    /**
     * Cleanup tasks related to the given variables
     */
    cleanupRunningTasks: (...variableIds: string[]) => void;

    /**
     * Remove a task from registered running tasks
     */
    endTask: (taskId: string) => void;

    /**
     * Get tasks related to given variables
     */
    getVariableTasks: (...variableIds: string[]) => string[];

    /**
     * Check if there are any tasks currently running
     */
    hasRunningTasks: () => boolean;

    /**
     * Register a task being started
     */
    startTask: (taskId: string, variableId?: string, triggerKey?: string) => void;
}

/**
 * Object injected into actions
 */
export interface ActionContext extends CallbackInterface {
    /** Event Bus instance **/
    eventBus: IEventBus<DaraEventMap>;
    /**
     * Request extras to be passed into requests made
     */
    extras: RequestExtras;
    /**
     * Websocket Client instance
     */
    wsClient: WebSocketClientInterface;
    /**
     * Navigate function
     */
    navigate: NavigateFunction;
    /**
     * Location object
     */
    location: Location;
    /**
     * Input value passed from the invoking component
     */
    input: any;
    /**
     * Task context
     */
    taskCtx: GlobalTaskContext;
    /**
     * Notification context
     */
    notificationCtx: ReturnType<typeof useNotifications>;
    /**
     * Callback invoked for any unhandled action
     */
    onUnhandledAction?: ActionHandler;
}

/**
 * Signature of an ActionHandler
 */
export interface ActionHandler<ActionImplType extends ActionImpl = ActionImpl> {
    (actionContext: ActionContext, action: ActionImplType): void | Promise<void>;
}

/**
 * Serialized representation of an invoked @action-annotated function
 */
export interface AnnotatedAction {
    /**
     * Uid of the action instance - a specific usage of the annotated function
     */
    uid: string;
    /**
     * Uid of the action definition - a particular @action-annotated function
     */
    definition_uid: string;
    /**
     * Dynamic kwargs passed to the action
     */
    dynamic_kwargs: Record<string, AnyVariable<any>>;
    /**
     * Loading Variable instance so we can update listening components when the action is running.
     */
    loading: SingleVariable<boolean>;
}

export type Action = AnnotatedAction | ActionImpl | Array<AnnotatedAction | ActionImpl>;

/**
 * User-visible error.
 * When thrown, our built-in error boundary will display its `message` property rather than a default blurb.
 */
export class UserError extends Error {}

export interface LoaderErrorPayload {
    error: string;
    stacktrace: string;
    path: string;
    action_name: string;
}

/**
 * Error thrown when a page loader throws an error.
 * Usually caused by on_load action errors.
 */
export class LoaderError extends Error {
    payload: LoaderErrorPayload;

    constructor(payload: LoaderErrorPayload) {
        super(payload.stacktrace);
        this.name = 'LoaderError';
        this.payload = payload;
    }
}
