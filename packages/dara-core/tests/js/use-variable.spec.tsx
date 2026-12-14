/* eslint-disable no-restricted-globals */
import { type Matcher, type MatcherOptions, act, fireEvent, render, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { Suspense, useRef, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { useNavigate, useSearchParams } from 'react-router';
import { useRecoilCallback } from 'recoil';

import { setSessionIdentifier } from '@/auth/session-state';
import { VariableCtx } from '@/shared/context';
import { EventCapturer } from '@/shared/event-bus/event-bus';
import { getSessionKey } from '@/shared/interactivity/persistence';
import { usePollScope } from '@/shared/interactivity/polling';
import { preloadActions } from '@/shared/interactivity/use-action';
import type {
    Action,
    BrowserStore,
    DaraEventMap,
    DerivedVariable,
    QueryParamStore,
    SingleVariable,
    SwitchVariable,
    TriggerVariableImpl,
    Variable,
} from '@/types/core';

import { RequestExtrasProvider, useAction, useVariable } from '../../js/shared';
import {
    atomFamilyMembersRegistry,
    atomFamilyRegistry,
    clearRegistries_TEST,
} from '../../js/shared/interactivity/store';
import { getIdentifier } from '../../js/shared/utils/normalization';
import { Wrapper, server, wrappedRender } from './utils';
import { mockLocalStorage } from './utils/mock-storage';
import { mockActions } from './utils/test-server-handlers';
import { importers, wsClient } from './utils/wrapped-render';

// Mock lodash debounce out so it doesn't cause timing issues in the tests
vi.mock('lodash/debounce', () => ({ default: vi.fn((fn) => fn) }));

mockLocalStorage();

// Mock component to test interaction between multiple variables
const MockComponent = (props: {
    derivedVar: DerivedVariable;
    variableA: Variable<any>;
    variableB: Variable<any>;
}): JSX.Element => {
    const [a, setA] = useVariable(props.variableA);
    const [b, setB] = useVariable(props.variableB);
    const [c] = useVariable(props.derivedVar);

    return (
        <div>
            <input data-testid="a" onChange={(e) => setA(Number(e.target.value))} value={a} />
            <input data-testid="b" onChange={(e) => setB(Number(e.target.value))} value={b} />
            <span data-testid="c">{JSON.stringify(c)}</span>
        </div>
    );
};
// Helper to init the MockComponent and check its initial state
async function initComponent(
    varA: Variable<any>,
    varB: Variable<any>,
    derivedVar: DerivedVariable
): Promise<(id: Matcher, options?: MatcherOptions) => HTMLElement> {
    const { getByTestId } = wrappedRender(<MockComponent derivedVar={derivedVar} variableA={varA} variableB={varB} />);
    await waitFor(() => expect(getByTestId('c')).toBeVisible());
    const result = getByTestId('c').innerHTML;
    expect(JSON.parse(result)).toEqual({
        force_key: null,
        values: {
            data: [{ __ref: getIdentifier(varA) }, { __ref: getIdentifier(varB) }],
            lookup: {
                [getIdentifier(varA)]: 1,
                [getIdentifier(varB)]: 2,
            },
        },
        ws_channel: 'uid',
    });
    return getByTestId;
}
// Helper to update a given input in the component
const updateInput = async (
    inputId: string,
    value: number,
    getter: (_props: any) => HTMLElement,
    resultTestId = 'c'
): Promise<Record<string, any>> => {
    act(() => {
        const input = getter(inputId);
        fireEvent.change(input, { target: { value } });
    });
    await waitFor(() => expect(getter('c')).toBeVisible());
    return JSON.parse(getter(resultTestId).innerHTML);
};

// Dummy variables
const variableA: SingleVariable<number> = {
    __typename: 'Variable',
    default: 1,
    nested: [],
    uid: 'a',
};
const variableB: SingleVariable<number> = {
    __typename: 'Variable',
    default: 2,
    nested: [],
    uid: 'b',
};
const variableC: SingleVariable<number> = {
    __typename: 'Variable',
    default: 3,
    nested: [],
    uid: 'C',
};

const SESSION_TOKEN = 'TEST_TOKEN';

describe('useVariable', () => {
    beforeAll(() => {
        server.listen();
    });

    beforeEach(async () => {
        window.localStorage.clear();
        vi.restoreAllMocks();

        setSessionIdentifier(SESSION_TOKEN);

        // This is necessary to avoid data bleeding between tests
        // Though this causes warnings about duplicate atoms in the test console
        clearRegistries_TEST();

        await preloadActions(importers, Object.values(mockActions));
    });
    afterEach(() => {
        setSessionIdentifier(null);
        vi.clearAllTimers();
        vi.useRealTimers();
        server.resetHandlers();
    });
    afterAll(() => server.close());

    describe('Plain Variable', () => {
        it('should accept a variable as an argument and create a recoil state for it', () => {
            const { result } = renderHook(
                () =>
                    useVariable<string | undefined>({
                        __typename: 'Variable',
                        default: undefined,
                        nested: [],
                        uid: 'test',
                    } satisfies Variable<string | undefined>),
                {
                    wrapper: Wrapper,
                }
            );
            expect(result.current[0]).toBeUndefined();
            expect(result.current[1]).toBeInstanceOf(Function);

            act(() => {
                result.current[1]('test');
            });

            expect(result.current[0]).toBe('test');
        });

        it('should accept a normal value as an argument and create a dummy state for it', () => {
            const { result } = renderHook(() => useVariable<string>('test'), { wrapper: Wrapper });
            expect(result.current[0]).toBe('test');
            expect(result.current[1]).toBeInstanceOf(Function);

            act(() => {
                result.current[1]('test_noop');
            });

            // Value changes even if not a variable
            expect(result.current[0]).toBe('test_noop');
        });

        it('should track primitive values and update when the input changes', () => {
            const { result, rerender } = renderHook((props: { value: string }) => useVariable<string>(props.value), {
                wrapper: Wrapper,
                initialProps: { value: 'test' },
            });
            expect(result.current[0]).toBe('test');
            expect(result.current[1]).toBeInstanceOf(Function);

            // Change it from the outside
            rerender({ value: 'test2' });
            expect(result.current[0]).toBe('test2');

            // change it from the inside
            act(() => {
                result.current[1]('test_noop');
            });
            expect(result.current[0]).toBe('test_noop');

            // Change it from the outside again
            rerender({ value: 'test3' });

            expect(result.current[0]).toBe('test3');
        });

        it('should resolve nested values for Variables', () => {
            const baseNestedVariable = {
                __typename: 'Variable',
                default: {
                    nested: {
                        key1: 'value1',
                        key2: 'value2',
                    },
                },
                nested: [],
                uid: 'nested_variable',
            } as Variable<Record<string, any>>;

            // Two variables pointing to the same UID but with different nested setting should correctly
            // Resolve to the nested respective values
            const variable1 = { ...baseNestedVariable, nested: ['nested', 'key1'] } as Variable<Record<string, any>>;
            const variable2 = { ...baseNestedVariable, nested: ['nested', 'key2'] } as Variable<Record<string, any>>;

            const { result: result1 } = renderHook(() => useVariable<Record<string, any>>(variable1), {
                wrapper: Wrapper,
            });
            const { result: result2 } = renderHook(() => useVariable<Record<string, any>>(variable2), {
                wrapper: Wrapper,
            });

            expect(result1.current[0]).toBe('value1');
            expect(result2.current[0]).toBe('value2');

            // Updating them should also work
            act(() => {
                result1.current[1]('updated_value1' as any);
                result2.current[1]('updated_value2' as any);
            });

            expect(result1.current[0]).toBe('updated_value1');
            expect(result2.current[0]).toBe('updated_value2');
        });

        it('should save values to localStorage for a Variable', () => {
            const setItemSpy = vi.spyOn(window.localStorage, 'setItem');

            // We're using an object to make sure the serialisation works correctly
            const defaultValue = { val: 0 };
            const newValue = { val: 5 };

            const { result } = renderHook(
                () =>
                    useVariable<any>({
                        __typename: 'Variable',
                        default: defaultValue,
                        nested: [],
                        uid: 'session-test-1',
                        store: {
                            __typename: 'BrowserStore',
                        },
                    } as SingleVariable<any, BrowserStore>),
                {
                    wrapper: Wrapper,
                }
            );
            expect(result.current[0]).toEqual(defaultValue);
            expect(result.current[1]).toBeInstanceOf(Function);

            act(() => {
                result.current[1](newValue);
            });

            expect(setItemSpy).toHaveBeenCalledWith(getSessionKey('session-test-1'), JSON.stringify(newValue));
            expect(result.current[0]).toEqual(newValue);
        });

        it('should save values to localStorage for a Variable with nested', () => {
            const setItemSpy = vi.spyOn(window.localStorage, 'setItem');

            // We're using an object to make sure the serialisation works correctly
            const defaultValue = { val: 0 };
            const newValue = { val: 5 };
            const { result } = renderHook(
                () =>
                    useVariable<any>({
                        __typename: 'Variable',
                        default: defaultValue,
                        nested: ['val'],
                        store: {
                            __typename: 'BrowserStore',
                        },
                        uid: 'session-test-2',
                    } as SingleVariable<any, BrowserStore>),
                {
                    wrapper: Wrapper,
                }
            );
            expect(result.current[0]).toEqual(defaultValue.val);
            expect(result.current[1]).toBeInstanceOf(Function);

            act(() => {
                // We call with just the nested value
                result.current[1](newValue.val);
            });

            // The whole object should be stored in localStorage
            expect(setItemSpy).toHaveBeenCalledWith(getSessionKey('session-test-2'), JSON.stringify(newValue));
            expect(result.current[0]).toEqual(newValue.val);
        });

        it('should restore values from localStorage for a Variable', () => {
            const getItemSpy = vi.spyOn(window.localStorage, 'getItem');

            // We're using an object to make sure the serialisation works correctly
            const defaultValue = { val: 0 };
            const storedValue = { val: 1 };

            localStorage.setItem(getSessionKey('session-test-3'), JSON.stringify(storedValue));

            const { result } = renderHook(
                () =>
                    useVariable<any>({
                        __typename: 'Variable',
                        default: defaultValue,
                        nested: [],
                        store: {
                            __typename: 'BrowserStore',
                        },
                        uid: 'session-test-3',
                    } as SingleVariable<any, BrowserStore>),
                {
                    wrapper: Wrapper,
                }
            );

            // Stored value should be used instead of default
            expect(result.current[0]).toEqual(storedValue);
            expect(getItemSpy).toHaveBeenCalledWith(getSessionKey('session-test-3'));
        });

        it('should restore values from localStorage for a Variable with nested', () => {
            const getItemSpy = vi.spyOn(localStorage, 'getItem');

            // We're using an object to make sure the serialisation works correctly
            const defaultValue = { val: 0 };
            const storedValue = { val: 1 };

            localStorage.setItem(getSessionKey('session-test-4'), JSON.stringify(storedValue));

            const { result } = renderHook(
                () =>
                    useVariable<any>({
                        __typename: 'Variable',
                        default: defaultValue,
                        nested: ['val'],
                        store: {
                            __typename: 'BrowserStore',
                        },
                        uid: 'session-test-4',
                    } as SingleVariable<any, BrowserStore>),
                {
                    wrapper: Wrapper,
                }
            );

            // Stored value should be used instead of default
            expect(result.current[0]).toEqual(storedValue.val);
            expect(getItemSpy).toHaveBeenCalledWith(getSessionKey('session-test-4'));
        });

        it('should handle DerivedVariable as the default', async () => {
            const inputVariableDef: SingleVariable<number> = {
                __typename: 'Variable',
                default: 1,
                nested: [],
                uid: 'input-variable',
            };

            const derivedVariableDef: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [inputVariableDef],
                nested: [],
                uid: 'derived-variable',
                variables: [inputVariableDef],
            };

            const variableFromDerived: SingleVariable<string> = {
                __typename: 'Variable',
                default: derivedVariableDef,
                nested: [],
                uid: 'variable-from-derived',
            };

            function TestComponent(): JSX.Element {
                const [inputVar, setInputVar] = useVariable(inputVariableDef);
                const [derivedVar] = useVariable(derivedVariableDef);
                const [varFromDerived, setVarFromDerived] = useVariable(variableFromDerived);

                const resetAtom = useRecoilCallback(({ reset }) => () => {
                    const family = atomFamilyRegistry.get(variableFromDerived.uid)!;
                    // reset first instance
                    const atomInstance = atomFamilyMembersRegistry.get(family)!.values().next().value!;
                    reset(atomInstance);
                });

                return (
                    <div>
                        <button data-testid="set-input" onClick={() => setInputVar(inputVar + 1)} type="button">
                            click
                        </button>
                        <span data-testid="derived">{JSON.stringify(derivedVar)}</span>
                        <span data-testid="var-from-derived">{JSON.stringify(varFromDerived)}</span>
                        <button
                            data-testid="set-var-from-derived"
                            onClick={() => setVarFromDerived('test3')}
                            type="button"
                        >
                            click
                        </button>
                        <button data-testid="reset" onClick={() => resetAtom()} type="button">
                            reset
                        </button>
                    </div>
                );
            }

            const { getByTestId } = wrappedRender(<TestComponent />);

            await waitFor(() => expect(getByTestId('derived')).toBeVisible());

            // Derived and input-from-derived should be the same
            expect(getByTestId('derived').innerHTML).toEqual(getByTestId('var-from-derived').innerHTML);
            const initialDerived = getByTestId('derived').innerHTML;
            // Update the input variable
            act(() => {
                fireEvent.click(getByTestId('set-input'));
            });
            await waitFor(() => expect(getByTestId('derived')).toBeVisible());
            expect(getByTestId('derived').innerHTML).not.toEqual(initialDerived);
            // Derived and input-from-derived should be the same again
            expect(getByTestId('derived').innerHTML).toEqual(getByTestId('var-from-derived').innerHTML);

            const secondDerived = getByTestId('derived').innerHTML;

            // Update the variable from derived
            act(() => {
                fireEvent.click(getByTestId('set-var-from-derived'));
            });

            // var-from-derived should be 'test3'
            expect(getByTestId('var-from-derived').innerHTML).toEqual('"test3"');

            // update derived again
            act(() => {
                fireEvent.click(getByTestId('set-input'));
            });

            await waitFor(() => expect(getByTestId('derived')).toBeVisible());
            // Derived should be updated
            expect(getByTestId('derived').innerHTML).not.toEqual(secondDerived);

            const thirdDerived = getByTestId('derived').innerHTML;

            // input-from-derived should not have been updated
            expect(getByTestId('var-from-derived').innerHTML).toEqual('"test3"');

            // Reset the variable from derived
            act(() => {
                fireEvent.click(getByTestId('reset'));
            });

            // var-from-derived should be back to the previous dv value
            await waitFor(() => expect(getByTestId('var-from-derived').innerHTML).toEqual(thirdDerived));
        });

        it('handles RequestExtras contexts for Variable with default DerivedVariable', async () => {
            /*
             * Here we're testing that the RequestExtras is correctly used for different callsites
             * of the same variable with a default DerivedVariable.
             * Expected behaviour:
             * - all call-sites are kept in-sync with each other
             * - correct 'default' behaviour is preserved (as in previous test)
             * - local extras are sent for initial DV requests
             */

            // keep track of headers received
            const receivedHeaders: Headers[] = [];

            server.use(
                http.post('/api/core/derived-variable/:uid', async (info) => {
                    receivedHeaders.push(info.request.headers);
                    const body = (await info.request.json()) as any;
                    return HttpResponse.json({
                        cache_key: JSON.stringify(body.values),
                        value: body,
                    });
                })
            );

            const inputVariableDef: SingleVariable<number> = {
                __typename: 'Variable',
                default: 1,
                nested: [],
                uid: 'input-variable',
            };

            const derivedVariableDef: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [inputVariableDef],
                nested: [],
                uid: 'derived-variable',
                variables: [inputVariableDef],
            };

            const variableFromDerived: SingleVariable<string> = {
                __typename: 'Variable',
                default: derivedVariableDef,
                nested: [],
                uid: 'variable-from-derived',
            };

            function TestComponent({ dvKey }: { dvKey: string }): JSX.Element {
                const [inputVar, setInputVar] = useVariable(inputVariableDef);
                const [varFromDerived, setVarFromDerived] = useVariable(variableFromDerived);

                const resetAtom = useRecoilCallback(({ reset }) => () => {
                    const family = atomFamilyRegistry.get(variableFromDerived.uid)!;
                    // reset one of them, we don't care which as both should be reset
                    const atomInstance = atomFamilyMembersRegistry.get(family)!.values().next().value!;
                    reset(atomInstance);
                });

                return (
                    <div>
                        <button
                            data-testid={`${dvKey}-set-input`}
                            onClick={() => setInputVar(inputVar + 1)}
                            type="button"
                        >
                            click
                        </button>
                        <span data-testid={`${dvKey}-var-from-derived`}>{JSON.stringify(varFromDerived)}</span>
                        <button
                            data-testid={`${dvKey}-set-var-from-derived`}
                            onClick={() => setVarFromDerived('test3')}
                            type="button"
                        >
                            click
                        </button>
                        <button data-testid={`${dvKey}-reset`} onClick={() => resetAtom()} type="button">
                            reset
                        </button>
                    </div>
                );
            }

            const { getByTestId } = wrappedRender(
                <>
                    <RequestExtrasProvider
                        options={{
                            headers: {
                                'X-Dara-Test': 'test',
                            },
                        }}
                    >
                        <TestComponent dvKey="dv-1" />
                    </RequestExtrasProvider>
                    <RequestExtrasProvider
                        options={{
                            headers: {
                                'X-Dara-Test': 'test2',
                            },
                        }}
                    >
                        <TestComponent dvKey="dv-2" />
                    </RequestExtrasProvider>
                </>
            );

            // wait for both components to be rendered
            await waitFor(() => {
                expect(getByTestId('dv-1-var-from-derived')).toBeVisible();
                expect(getByTestId('dv-2-var-from-derived')).toBeVisible();
            });

            // Check both components have the same initial value
            expect(getByTestId('dv-1-var-from-derived').innerHTML).toEqual(
                getByTestId('dv-2-var-from-derived').innerHTML
            );

            const initialDerived = getByTestId('dv-1-var-from-derived').innerHTML;

            await waitFor(() => expect(receivedHeaders.length).toBe(2));

            // check headers were received and different - order unknown
            expect(new Set(receivedHeaders.map((h) => h.get('X-Dara-Test')))).toEqual(new Set(['test', 'test2']));

            // Clear headers
            receivedHeaders.length = 0;

            // update the input variable for the DV
            fireEvent.click(getByTestId('dv-1-set-input'));

            // wait for both components to be rendered
            await waitFor(() => {
                expect(getByTestId('dv-1-var-from-derived')).toBeVisible();
                expect(getByTestId('dv-2-var-from-derived')).toBeVisible();
            });

            // Check both components have the same updated value but different than before
            expect(getByTestId('dv-1-var-from-derived').innerHTML).not.toEqual(initialDerived);
            expect(getByTestId('dv-1-var-from-derived').innerHTML).toEqual(
                getByTestId('dv-2-var-from-derived').innerHTML
            );

            const dvAfterUpdate = getByTestId('dv-1-var-from-derived').innerHTML;

            // Check we got 2 more headers, one for each component
            expect(receivedHeaders.length).toBe(2);
            expect(new Set(receivedHeaders.map((h) => h.get('X-Dara-Test')))).toEqual(new Set(['test', 'test2']));

            // Clear headers again
            receivedHeaders.length = 0;

            // Update one of the variables directly
            fireEvent.click(getByTestId('dv-1-set-var-from-derived'));

            // wait for both components to be rendered
            await waitFor(() => {
                expect(getByTestId('dv-1-var-from-derived')).toBeVisible();
                expect(getByTestId('dv-2-var-from-derived')).toBeVisible();
            });

            // Both should have updated
            expect(getByTestId('dv-1-var-from-derived').innerHTML).toEqual('"test3"');
            expect(getByTestId('dv-2-var-from-derived').innerHTML).toEqual('"test3"');

            // Reset one of the variables
            fireEvent.click(getByTestId('dv-1-reset'));

            // wait for both components to be rendered
            await waitFor(() => {
                expect(getByTestId('dv-1-var-from-derived')).toBeVisible();
                expect(getByTestId('dv-2-var-from-derived')).toBeVisible();
            });

            // They should go back to the (previous) DV value
            expect(getByTestId('dv-1-var-from-derived').innerHTML).toEqual(dvAfterUpdate);
            expect(getByTestId('dv-2-var-from-derived').innerHTML).toEqual(dvAfterUpdate);

            // No new headers should be received - DV was not recalculated
            expect(receivedHeaders.length).toBe(0);
        });
    });

    describe('Derived Variable', () => {
        it('should create a selector in the background for a DerivedVariable', async () => {
            const { result } = renderHook(
                () =>
                    useVariable<string>({
                        __typename: 'DerivedVariable',
                        default: 'test',
                        deps: [
                            { __typename: 'Variable', default: '1', uid: 'dep1' } as Variable<string>,
                            { __typename: 'Variable', default: '2', uid: 'dep2' } as Variable<string>,
                        ],
                        nested: [],
                        uid: 'uid',
                        variables: [
                            { __typename: 'Variable', default: '1', uid: 'dep1' } as Variable<string>,
                            { __typename: 'Variable', default: '2', uid: 'dep2' } as Variable<string>,
                        ],
                    } as DerivedVariable),
                { wrapper: Wrapper }
            );
            await waitFor(() => {
                expect(result.current[0]).toStrictEqual({
                    force_key: null,
                    values: {
                        data: [{ __ref: 'Variable:dep1' }, { __ref: 'Variable:dep2' }],
                        lookup: { 'Variable:dep1': '1', 'Variable:dep2': '2' },
                    },
                    ws_channel: 'uid',
                });
                expect(result.current[1]).toBeInstanceOf(Function);
            });
        });

        it('should publish EventBus notification on resolution', async () => {
            const variable = {
                __typename: 'DerivedVariable',
                deps: [
                    { __typename: 'Variable', default: '1', uid: 'dep1' } as Variable<string>,
                    { __typename: 'Variable', default: '2', uid: 'dep2' } as Variable<string>,
                ],
                nested: [] as string[],
                uid: 'uid',
                variables: [
                    { __typename: 'Variable', default: '1', uid: 'dep1' } as Variable<string>,
                    { __typename: 'Variable', default: '2', uid: 'dep2' } as Variable<string>,
                ],
            } satisfies DerivedVariable;
            const receivedData: Array<DaraEventMap['DERIVED_VARIABLE_LOADED']> = [];

            const { result } = renderHook(() => useVariable<string>(variable), {
                wrapper: (props) => (
                    <EventCapturer
                        onEvent={(ev) => {
                            if (ev.type === 'DERIVED_VARIABLE_LOADED') {
                                receivedData.push(ev.data);
                            }
                        }}
                    >
                        <Wrapper>{props.children}</Wrapper>
                    </EventCapturer>
                ),
            });
            await waitFor(() => {
                expect(receivedData).toHaveLength(1);
            });
            expect(receivedData[0]!.variable).toEqual(variable);
            expect(receivedData[0]!.value).toEqual(result.current[0]);
        });

        it('should resolve nested value using the selector for a DerivedVariable', async () => {
            const receivedData: any[] = [];

            server.use(
                http.post('/api/core/derived-variable/:uid', async (info) => {
                    const body = (await info.request.json()) as any;
                    receivedData.push(body);
                    return HttpResponse.json({
                        cache_key: JSON.stringify(body.values),
                        value: {
                            top: {
                                nested: {
                                    value: 'test',
                                    value2: 'test2',
                                },
                            },
                        },
                    });
                })
            );

            const variableNested1: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [],
                uid: 'nested-derived-variable',
                variables: [],
                nested: ['top', 'nested', 'value'],
            };
            const variableNested2: DerivedVariable = {
                ...variableNested1,
                nested: ['top', 'nested', 'value2'],
            };

            function TestHarness(): JSX.Element {
                const [value1] = useVariable<string>(variableNested1);
                const [value2] = useVariable<string>(variableNested2);

                return (
                    <div>
                        <span data-testid="value1">{value1}</span>
                        <span data-testid="value2">{value2}</span>
                    </div>
                );
            }

            const { getByTestId } = wrappedRender(<TestHarness />);

            // both nested values should be resolved in parallel correctly
            await waitFor(() => expect(getByTestId('value1')).toHaveTextContent('test'));
            expect(getByTestId('value2')).toHaveTextContent('test2');

            // should only be computed once and then resolved to different nested values
            expect(receivedData).toHaveLength(1);
        });

        it('should keep on updating the derived variable if polling_interval is set', async () => {
            vi.useFakeTimers();
            const { result } = renderHook(
                () =>
                    useVariable<string>({
                        __typename: 'DerivedVariable',
                        default: 'test',
                        deps: [
                            { __typename: 'Variable', default: '1', uid: 'dep1' } as Variable<string>,
                            { __typename: 'Variable', default: '2', uid: 'dep2' } as Variable<string>,
                        ],
                        nested: [],
                        polling_interval: 2,
                        uid: 'uid',
                        variables: [
                            { __typename: 'Variable', default: '1', uid: 'dep1' } as Variable<string>,
                            { __typename: 'Variable', default: '2', uid: 'dep2' } as Variable<string>,
                        ],
                    } as DerivedVariable),
                { wrapper: Wrapper }
            );
            await waitFor(() => {
                expect(result.current[0]).toStrictEqual({
                    force_key: null,
                    values: {
                        data: [
                            {
                                __ref: 'Variable:dep1',
                            },
                            {
                                __ref: 'Variable:dep2',
                            },
                        ],
                        lookup: {
                            'Variable:dep1': '1',
                            'Variable:dep2': '2',
                        },
                    },
                    ws_channel: 'uid',
                });
                expect(result.current[1]).toBeInstanceOf(Function);
            });

            act(() => {
                vi.advanceTimersByTime(2500);
            });

            await waitFor(() => {
                expect(result.current[0]).toStrictEqual({
                    // force_key is set
                    force_key: expect.any(String),
                    values: {
                        data: [
                            {
                                __ref: 'Variable:dep1',
                            },
                            {
                                __ref: 'Variable:dep2',
                            },
                        ],
                        lookup: {
                            'Variable:dep1': '1',
                            'Variable:dep2': '2',
                        },
                    },
                    ws_channel: 'uid',
                });
                expect(result.current[1]).toBeInstanceOf(Function);
            });
        });

        it('keeps slow DerivedVariable polling at one request in flight and aborts on unmount', async () => {
            vi.useFakeTimers();
            let requestCount = 0;
            let activeRequests = 0;
            let peakRequests = 0;
            let slowPollSignal: AbortSignal | undefined;

            server.use(
                http.post('/api/core/derived-variable/slow-polling-derived', async ({ request }) => {
                    requestCount++;
                    activeRequests++;
                    peakRequests = Math.max(peakRequests, activeRequests);

                    if (requestCount > 1) {
                        slowPollSignal = request.signal;
                        await new Promise<void>((resolve) => {
                            request.signal.addEventListener('abort', () => resolve(), { once: true });
                        });
                    }

                    activeRequests--;
                    return HttpResponse.json({
                        cache_key: String(requestCount),
                        value: requestCount,
                    });
                })
            );

            const variable: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [],
                nested: [],
                polling_interval: 1,
                uid: 'slow-polling-derived',
                variables: [],
            };
            const rendered = renderHook(() => useVariable<number>(variable), { wrapper: Wrapper });

            await waitFor(() => expect(rendered.result.current[0]).toBe(1));
            // Let React commit suspended renders before advancing past Recoil's snapshot cleanup.
            await act(async () => vi.advanceTimersByTimeAsync(1200));
            expect(requestCount).toBe(2);

            await act(async () => vi.advanceTimersByTimeAsync(10_000));
            expect(requestCount).toBe(2);
            expect(peakRequests).toBe(1);

            rendered.unmount();
            await act(async () => vi.advanceTimersByTimeAsync(0));
            expect(slowPollSignal?.aborted).toBe(true);
        });

        it('aborts the first DerivedVariable request when its suspended owner unmounts', async () => {
            vi.useFakeTimers();
            let firstSignal: AbortSignal | undefined;
            server.use(
                http.post('/api/core/derived-variable/suspended-derived', async ({ request }) => {
                    firstSignal = request.signal;
                    await new Promise<void>((resolve) => {
                        if (request.signal.aborted) {
                            resolve();
                        } else {
                            request.signal.addEventListener('abort', () => resolve(), { once: true });
                        }
                    });
                    return HttpResponse.json({ cache_key: 'aborted', value: 'old' });
                })
            );

            const variable: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [],
                nested: [],
                polling_interval: 1,
                uid: 'suspended-derived',
                variables: [],
            };
            const rendered = renderHook(() => useVariable<string>(variable), { wrapper: Wrapper });

            await act(async () => vi.advanceTimersByTimeAsync(20));
            await vi.waitFor(() => expect(firstSignal).toBeDefined());
            rendered.unmount();
            act(() => vi.advanceTimersByTime(0));

            expect(firstSignal?.aborted).toBe(true);
        });

        it('aborts a later mounted suspended request when its owner unmounts', async () => {
            vi.useFakeTimers();
            let finishRequest!: () => void;
            const requestGate = new Promise<void>((resolve) => {
                finishRequest = resolve;
            });
            let requestSignal: AbortSignal | undefined;
            server.use(
                http.post('/api/core/derived-variable/later-suspended-derived', async ({ request }) => {
                    requestSignal = request.signal;
                    await requestGate;
                    return HttpResponse.json({ cache_key: 'late', value: 'late' });
                })
            );

            const variable: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [],
                nested: [],
                uid: 'later-suspended-derived',
                variables: [],
            };

            function Consumer(): JSX.Element {
                const [value] = useVariable<string>(variable);
                return <span>{value}</span>;
            }

            function Host(): JSX.Element {
                const [shown, setShown] = useState(false);
                return (
                    <>
                        <button onClick={() => setShown(true)} type="button">
                            show
                        </button>
                        {shown && <Consumer />}
                    </>
                );
            }

            const rendered = render(<Host />, { wrapper: Wrapper });
            fireEvent.click(rendered.getByText('show'));
            await act(async () => vi.advanceTimersByTimeAsync(20));
            await vi.waitFor(() => expect(requestSignal).toBeDefined());

            rendered.unmount();
            act(() => vi.advanceTimersByTime(0));
            const aborted = requestSignal?.aborted;
            finishRequest();

            expect(aborted).toBe(true);
        });

        function DerivedConsumer({ variable }: { variable: DerivedVariable }): JSX.Element {
            const [value] = useVariable<string>(variable);
            return <span>value: {String(value)}</span>;
        }

        /** Give the consumer its own poll owner, as each DynamicComponent does in an app. */
        function PollOwner({ children }: { children: JSX.Element }): JSX.Element {
            const pollScope = usePollScope();
            const variables = useRef<Set<string>>(new Set());
            return <VariableCtx.Provider value={{ pollScope, variables }}>{children}</VariableCtx.Provider>;
        }

        /**
         * Mount and unmount a DerivedVariable consumer on demand.
         *
         * The consumer has its own Suspense and error boundaries so a thrown request
         * error renders as text instead of failing the test render.
         */
        function ToggledConsumer({ variable }: { variable: DerivedVariable }): JSX.Element {
            const [shown, setShown] = useState(true);
            return (
                <>
                    <button onClick={() => setShown((current) => !current)} type="button">
                        toggle
                    </button>
                    {shown && (
                        <ErrorBoundary fallbackRender={({ error }) => <span>error: {String(error)}</span>}>
                            <PollOwner>
                                <Suspense fallback={<span>loading</span>}>
                                    <DerivedConsumer variable={variable} />
                                </Suspense>
                            </PollOwner>
                        </ErrorBoundary>
                    )}
                </>
            );
        }

        it('renders a remounted DerivedVariable after its first request was aborted', async () => {
            vi.useFakeTimers();
            let requestCount = 0;
            let firstSignal: AbortSignal | undefined;
            server.use(
                http.post('/api/core/derived-variable/remounted-derived', async ({ request }) => {
                    const currentRequest = ++requestCount;
                    if (currentRequest === 1) {
                        firstSignal = request.signal;
                        await new Promise<void>((resolve) => {
                            request.signal.addEventListener('abort', () => resolve(), { once: true });
                        });
                    }
                    return HttpResponse.json({ cache_key: String(currentRequest), value: `request-${currentRequest}` });
                })
            );

            const variable: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [],
                nested: [],
                uid: 'remounted-derived',
                variables: [],
            };

            const rendered = render(<ToggledConsumer variable={variable} />, { wrapper: Wrapper });
            await act(async () => vi.advanceTimersByTimeAsync(20));
            await vi.waitFor(() => expect(firstSignal).toBeDefined());

            // Unmount while the first request is in flight and let the poller release its owner
            fireEvent.click(rendered.getByText('toggle'));
            act(() => vi.advanceTimersByTime(0));
            expect(firstSignal?.aborted).toBe(true);

            fireEvent.click(rendered.getByText('toggle'));
            await act(async () => vi.advanceTimersByTimeAsync(20));

            await vi.waitFor(() => expect(rendered.getByText('value: request-2')).toBeInTheDocument());
            expect(rendered.queryByText(/^error:/)).not.toBeInTheDocument();
        });

        it('refetches a remounted DerivedVariable after its dependency request was aborted', async () => {
            vi.useFakeTimers();
            const dependency: Variable<number> = {
                __typename: 'Variable',
                default: 1,
                nested: [],
                uid: 'remounted-dependency',
            };
            const variable: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [dependency],
                nested: [],
                uid: 'remounted-dependency-derived',
                variables: [dependency],
            };
            let requestCount = 0;
            let dependencySignal: AbortSignal | undefined;
            server.use(
                http.post('/api/core/derived-variable/remounted-dependency-derived', async ({ request }) => {
                    const currentRequest = ++requestCount;
                    if (currentRequest === 2) {
                        dependencySignal = request.signal;
                        await new Promise<void>((resolve) => {
                            request.signal.addEventListener('abort', () => resolve(), { once: true });
                        });
                    }
                    return HttpResponse.json({ cache_key: String(currentRequest), value: `request-${currentRequest}` });
                })
            );

            function Host(): JSX.Element {
                const [, setDependency] = useVariable<number>(dependency);
                return (
                    <>
                        <button onClick={() => setDependency(2)} type="button">
                            update
                        </button>
                        <ToggledConsumer variable={variable} />
                    </>
                );
            }

            const rendered = render(<Host />, { wrapper: Wrapper });
            await vi.waitFor(() => expect(rendered.getByText('value: request-1')).toBeInTheDocument());

            // Change the input, then unmount while that request is in flight
            fireEvent.click(rendered.getByText('update'));
            await act(async () => vi.advanceTimersByTimeAsync(20));
            await vi.waitFor(() => expect(dependencySignal).toBeDefined());
            fireEvent.click(rendered.getByText('toggle'));
            act(() => vi.advanceTimersByTime(0));
            expect(dependencySignal?.aborted).toBe(true);

            fireEvent.click(rendered.getByText('toggle'));
            await act(async () => vi.advanceTimersByTimeAsync(20));

            // The value must be fetched for the current input, not the result for the previous one
            await vi.waitFor(() => expect(rendered.getByText('value: request-3')).toBeInTheDocument());
            expect(rendered.queryByText(/^error:/)).not.toBeInTheDocument();
        });

        it('refetches a DerivedVariable for a reader that does not own it after its owner aborted the request', async () => {
            vi.useFakeTimers();
            let requestCount = 0;
            let firstSignal: AbortSignal | undefined;
            server.use(
                http.post('/api/core/derived-variable/unowned-reader-derived', async ({ request }) => {
                    const currentRequest = ++requestCount;
                    if (currentRequest === 1) {
                        firstSignal = request.signal;
                        await new Promise<void>((resolve) => {
                            request.signal.addEventListener('abort', () => resolve(), { once: true });
                        });
                    }
                    return HttpResponse.json({ cache_key: String(currentRequest), value: `request-${currentRequest}` });
                })
            );

            const derived: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [],
                nested: [],
                uid: 'unowned-reader-derived',
                variables: [],
            };
            // Reading a Variable with a DerivedVariable default does not claim the DerivedVariable's request
            const withDerivedDefault: SingleVariable<any> = {
                __typename: 'Variable',
                default: derived,
                nested: [],
                uid: 'unowned-reader-variable',
            };

            function VariableConsumer(): JSX.Element {
                const [value] = useVariable<string>(withDerivedDefault);
                return <span>variable: {String(value)}</span>;
            }

            function Host(): JSX.Element {
                const [showReader, setShowReader] = useState(false);
                return (
                    <>
                        <button onClick={() => setShowReader(true)} type="button">
                            show reader
                        </button>
                        <ToggledConsumer variable={derived} />
                        {showReader && (
                            <ErrorBoundary fallbackRender={({ error }) => <span>error: {String(error)}</span>}>
                                <Suspense fallback={<span>reader loading</span>}>
                                    <VariableConsumer />
                                </Suspense>
                            </ErrorBoundary>
                        )}
                    </>
                );
            }

            const rendered = render(<Host />, { wrapper: Wrapper });
            await act(async () => vi.advanceTimersByTimeAsync(20));
            await vi.waitFor(() => expect(firstSignal).toBeDefined());

            // The owner unmounts while the first request is in flight, then a reader without ownership mounts
            fireEvent.click(rendered.getByText('toggle'));
            act(() => vi.advanceTimersByTime(0));
            expect(firstSignal?.aborted).toBe(true);

            fireEvent.click(rendered.getByText('show reader'));
            await act(async () => vi.advanceTimersByTimeAsync(20));

            await vi.waitFor(() => expect(rendered.getByText('variable: request-2')).toBeInTheDocument());
            expect(rendered.queryByText(/^error:/)).not.toBeInTheDocument();
        });

        it('keeps a Variable with a DerivedVariable default on the value for the current input', async () => {
            vi.useFakeTimers();
            const requested: number[] = [];
            const held: Array<() => void> = [];
            const answerAll = (): void => held.splice(0).forEach((answer) => answer());
            const dependency: Variable<number> = {
                __typename: 'Variable',
                default: 1,
                nested: [],
                uid: 'derived-default-dependency',
            };
            const derived: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [dependency],
                nested: [],
                uid: 'derived-default-derived',
                variables: [dependency],
            };
            const withDerivedDefault: SingleVariable<any> = {
                __typename: 'Variable',
                default: derived,
                nested: [],
                uid: 'derived-default-variable',
            };
            server.use(
                http.post('/api/core/derived-variable/derived-default-derived', async ({ request }) => {
                    const body = await request.json();
                    const input = Object.values((body as any).values.lookup)[0] as number;
                    requested.push(input);
                    // Hold each request until the test answers it, so input changes overlap requests
                    await new Promise<void>((resolve) => {
                        held.push(resolve);
                        request.signal.addEventListener('abort', () => resolve(), { once: true });
                    });
                    return HttpResponse.json({ cache_key: `${input}-${requested.length}`, value: `dv-${input}` });
                })
            );

            const rendered = renderHook(
                () => {
                    const [value] = useVariable<string>(withDerivedDefault);
                    const [, setDependency] = useVariable<number>(dependency);
                    return { setDependency, value };
                },
                { wrapper: Wrapper }
            );
            await act(async () => vi.advanceTimersByTimeAsync(50));
            answerAll();
            await vi.waitFor(() => expect(rendered.result.current.value).toBe('dv-1'));

            act(() => rendered.result.current.setDependency(2));
            await act(async () => vi.advanceTimersByTimeAsync(20));
            act(() => rendered.result.current.setDependency(3));
            for (let round = 0; round < 10; round++) {
                await act(async () => vi.advanceTimersByTimeAsync(20));
                answerAll();
            }

            await vi.waitFor(() => expect(rendered.result.current.value).toBe('dv-3'));

            // Once settled it stops requesting: before the fix, every answer started another request
            const settledCount = requested.length;
            for (let round = 0; round < 5; round++) {
                await act(async () => vi.advanceTimersByTimeAsync(20));
                answerAll();
            }
            expect(requested).toHaveLength(settledCount);
        });

        it('sends one request per input when the input changes while a request is in flight', async () => {
            vi.useFakeTimers();
            const requested: number[] = [];
            const held: Array<() => void> = [];
            const answerAll = (): void => held.splice(0).forEach((answer) => answer());
            const dependency: Variable<number> = {
                __typename: 'Variable',
                default: 1,
                nested: [],
                uid: 'one-request-dependency',
            };
            const derived: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [dependency],
                nested: [],
                uid: 'one-request-derived',
                variables: [dependency],
            };
            server.use(
                http.post('/api/core/derived-variable/one-request-derived', async ({ request }) => {
                    const body = await request.json();
                    const input = Object.values((body as any).values.lookup)[0] as number;
                    requested.push(input);
                    // Hold each request until the test answers it, so input changes overlap requests
                    await new Promise<void>((resolve) => {
                        held.push(resolve);
                        request.signal.addEventListener('abort', () => resolve(), { once: true });
                    });
                    return HttpResponse.json({ cache_key: `${input}-${requested.length}`, value: `dv-${input}` });
                })
            );

            const rendered = renderHook(
                () => {
                    const [value] = useVariable<string>(derived);
                    const [, setDependency] = useVariable<number>(dependency);
                    return { setDependency, value };
                },
                { wrapper: Wrapper }
            );
            await act(async () => vi.advanceTimersByTimeAsync(50));
            answerAll();
            await vi.waitFor(() => expect(rendered.result.current.value).toBe('dv-1'));

            act(() => rendered.result.current.setDependency(2));
            await act(async () => vi.advanceTimersByTimeAsync(20));
            act(() => rendered.result.current.setDependency(3));
            for (let round = 0; round < 10; round++) {
                await act(async () => vi.advanceTimersByTimeAsync(20));
                answerAll();
            }

            await vi.waitFor(() => expect(rendered.result.current.value).toBe('dv-3'));

            for (let round = 0; round < 5; round++) {
                await act(async () => vi.advanceTimersByTimeAsync(20));
                answerAll();
            }
            // The superseded request for 2 is aborted; the current input is requested once
            expect(requested).toEqual([1, 2, 3]);
        });

        it('refetches after a polling subscriber without an owner scope released a dependency request', async () => {
            vi.useFakeTimers();
            const dependency: Variable<number> = {
                __typename: 'Variable',
                default: 1,
                nested: [],
                uid: 'scopeless-polling-dependency',
            };
            const variable: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [dependency],
                nested: [],
                polling_interval: 60,
                uid: 'scopeless-polling-derived',
                variables: [dependency],
            };
            let requestCount = 0;
            let dependencySignal: AbortSignal | undefined;
            server.use(
                http.post('/api/core/derived-variable/scopeless-polling-derived', async ({ request }) => {
                    const currentRequest = ++requestCount;
                    const body = (await request.json()) as { values: { lookup: Record<string, number> } };
                    const input = Object.values(body.values.lookup)[0];
                    if (currentRequest === 2) {
                        dependencySignal = request.signal;
                        await new Promise<void>((resolve) => {
                            request.signal.addEventListener('abort', () => resolve(), { once: true });
                        });
                    }
                    return HttpResponse.json({ cache_key: String(currentRequest), value: `dv-${input}` });
                })
            );

            let pollingEnabled = true;
            function Consumer(): JSX.Element {
                const [value] = useVariable<string>({
                    ...variable,
                    polling_interval: pollingEnabled ? 60 : undefined,
                });
                return <span>value: {String(value)}</span>;
            }

            function Host(): JSX.Element {
                const [shown, setShown] = useState(true);
                const [, setDependency] = useVariable<number>(dependency);
                // No poll scope: only the polling subscription holds the request
                return (
                    <VariableCtx.Provider value={null}>
                        <button onClick={() => setDependency(2)} type="button">
                            update
                        </button>
                        <button onClick={() => setShown((current) => !current)} type="button">
                            toggle
                        </button>
                        {shown && (
                            <ErrorBoundary fallbackRender={({ error }) => <span>error: {String(error)}</span>}>
                                <Suspense fallback={<span>loading</span>}>
                                    <Consumer />
                                </Suspense>
                            </ErrorBoundary>
                        )}
                    </VariableCtx.Provider>
                );
            }

            const rendered = render(<Host />, { wrapper: Wrapper });
            await vi.waitFor(() => expect(rendered.getByText('value: dv-1')).toBeInTheDocument());

            fireEvent.click(rendered.getByText('update'));
            await act(async () => vi.advanceTimersByTimeAsync(100));
            await vi.waitFor(() => expect(dependencySignal).toBeDefined());
            fireEvent.click(rendered.getByText('toggle'));
            await act(async () => vi.advanceTimersByTimeAsync(20));
            expect(dependencySignal?.aborted).toBe(true);

            // Remount without polling, so only the invalidation can bring the value up to date
            pollingEnabled = false;
            fireEvent.click(rendered.getByText('toggle'));
            await act(async () => vi.advanceTimersByTimeAsync(200));

            await vi.waitFor(() => expect(rendered.getByText('value: dv-2')).toBeInTheDocument());
        });

        it('keeps a dependency request owned while Suspense hides its consumer', async () => {
            vi.useFakeTimers();
            const dependency: Variable<number> = {
                __typename: 'Variable',
                default: 1,
                nested: [],
                uid: 'suspended-refresh-dependency',
            };
            const variable: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [dependency],
                nested: [],
                uid: 'suspended-refresh-derived',
                variables: [dependency],
            };
            let finishRequest!: () => void;
            const requestGate = new Promise<void>((resolve) => {
                finishRequest = resolve;
            });
            let requestCount = 0;
            let refreshSignal: AbortSignal | undefined;

            server.use(
                http.post('/api/core/derived-variable/suspended-refresh-derived', async ({ request }) => {
                    requestCount++;
                    if (requestCount === 2) {
                        refreshSignal = request.signal;
                        await requestGate;
                    }
                    return HttpResponse.json({
                        cache_key: String(requestCount),
                        value: requestCount,
                    });
                })
            );

            const rendered = renderHook(
                () => {
                    const [value] = useVariable<number>(variable);
                    const [, setDependency] = useVariable<number>(dependency);
                    return { setDependency, value };
                },
                { wrapper: Wrapper }
            );

            await waitFor(() => expect(rendered.result.current.value).toBe(1));
            act(() => rendered.result.current.setDependency(2));
            await vi.waitFor(() => expect(refreshSignal).toBeDefined());

            act(() => vi.advanceTimersByTime(0));
            expect(refreshSignal?.aborted).toBe(false);

            finishRequest();
            await vi.waitFor(() => expect(rendered.result.current.value).toBe(2));
        });

        it('aborts a slow poll for a dependency change and does not publish its stale result', async () => {
            vi.useFakeTimers();
            const dependency: Variable<number> = {
                __typename: 'Variable',
                default: 1,
                nested: [],
                uid: 'poll-freshness-dependency',
            };
            const variable: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [dependency],
                nested: [],
                polling_interval: 1,
                uid: 'poll-freshness-derived',
                variables: [dependency],
            };

            let requestCount = 0;
            let stalePollSignal: AbortSignal | undefined;
            server.use(
                http.post('/api/core/derived-variable/poll-freshness-derived', async ({ request }) => {
                    requestCount++;
                    if (requestCount === 2) {
                        stalePollSignal = request.signal;
                        await new Promise<void>((resolve) => {
                            request.signal.addEventListener('abort', () => resolve(), { once: true });
                        });
                        return HttpResponse.json({ cache_key: 'stale', value: 'stale-poll' });
                    }
                    return HttpResponse.json({
                        cache_key: String(requestCount),
                        value: requestCount === 1 ? 'initial' : 'fresh-dependency',
                    });
                })
            );

            const rendered = renderHook(
                () => {
                    const [value] = useVariable<string>(variable);
                    const [, setDependency] = useVariable<number>(dependency);
                    return { setDependency, value };
                },
                { wrapper: Wrapper }
            );

            await waitFor(() => expect(rendered.result.current.value).toBe('initial'));
            act(() => vi.advanceTimersByTime(1200));
            await vi.waitFor(() => expect(requestCount).toBe(2));

            act(() => rendered.result.current.setDependency(2));
            await vi.waitFor(() => expect(requestCount).toBe(3));
            await vi.waitFor(() => expect(rendered.result.current.value).toBe('fresh-dependency'));

            expect(stalePollSignal?.aborted).toBe(true);
            expect(rendered.result.current.value).not.toBe('stale-poll');
        });

        it('does not let a superseded debounced read handle the current task', async () => {
            vi.useFakeTimers();
            const dependency: Variable<number> = {
                __typename: 'Variable',
                default: 1,
                nested: [],
                uid: 'debounced-task-dependency',
            };
            const variable: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [dependency],
                nested: [],
                uid: 'debounced-task-derived',
                variables: [dependency],
            };
            let requestCount = 0;
            let finishTask!: () => void;
            const taskDone = new Promise<void>((resolve) => {
                finishTask = resolve;
            });
            const waitForTask = vi.spyOn(wsClient, 'waitForTask').mockReturnValue(taskDone);
            const cancelTask = vi.fn(() => new HttpResponse(null, { status: 200 }));

            server.use(
                http.post('/api/core/derived-variable/debounced-task-derived', () => {
                    requestCount++;
                    if (requestCount === 1) {
                        return HttpResponse.json({ cache_key: 'initial', value: 'initial' });
                    }
                    if (requestCount === 2) {
                        return HttpResponse.json({ cache_key: 'latest-task', task_id: 'latest-task' });
                    }
                    return HttpResponse.json({ cache_key: 'latest', value: 'latest' });
                }),
                http.delete('/api/core/tasks/latest-task', cancelTask),
                http.get('/api/core/tasks/latest-task', () => HttpResponse.json('latest'))
            );

            const rendered = renderHook(
                () => {
                    const [value] = useVariable<string>(variable);
                    const [, setDependency] = useVariable<number>(dependency);
                    return { setDependency, value };
                },
                { wrapper: Wrapper }
            );

            await act(async () => vi.advanceTimersByTimeAsync(20));
            await vi.waitFor(() => expect(rendered.result.current.value).toBe('initial'));
            act(() => rendered.result.current.setDependency(2));
            await act(async () => Promise.resolve());
            act(() => rendered.result.current.setDependency(3));
            await act(async () => vi.advanceTimersByTimeAsync(20));
            await vi.waitFor(() => expect(waitForTask).toHaveBeenCalled());

            expect(waitForTask).toHaveBeenCalledTimes(1);
            expect(cancelTask).not.toHaveBeenCalled();

            await act(async () => finishTask());
            await vi.waitFor(() => expect(rendered.result.current.value).toBe('latest'));

            rendered.unmount();
            await act(async () => vi.advanceTimersByTimeAsync(0));
        });

        it('deduplicates shared polling consumers within each RequestExtras identity', async () => {
            vi.useFakeTimers();
            const variable: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [],
                nested: [],
                polling_interval: 1,
                uid: 'polling-extras-derived',
                variables: [],
            };
            const requestsByExtras = new Map<string, number>();
            server.use(
                http.post('/api/core/derived-variable/polling-extras-derived', ({ request }) => {
                    const extras = request.headers.get('X-Dara-Test')!;
                    requestsByExtras.set(extras, (requestsByExtras.get(extras) ?? 0) + 1);
                    return HttpResponse.json({
                        cache_key: extras,
                        value: requestsByExtras.get(extras),
                    });
                })
            );

            function Consumer({ testId }: { testId: string }): JSX.Element {
                const [value] = useVariable<number>(variable);
                return <span data-testid={testId}>{value}</span>;
            }

            wrappedRender(
                <>
                    <RequestExtrasProvider options={{ headers: { 'X-Dara-Test': 'shared' } }}>
                        <Consumer testId="shared-a" />
                        <Consumer testId="shared-b" />
                    </RequestExtrasProvider>
                    <RequestExtrasProvider options={{ headers: { 'X-Dara-Test': 'other' } }}>
                        <Consumer testId="other" />
                    </RequestExtrasProvider>
                </>
            );

            await vi.waitFor(() => {
                expect(requestsByExtras.get('shared')).toBe(1);
                expect(requestsByExtras.get('other')).toBe(1);
            });

            act(() => vi.advanceTimersByTime(1200));
            await vi.waitFor(() => {
                expect(requestsByExtras.get('shared')).toBe(2);
                expect(requestsByExtras.get('other')).toBe(2);
            });
        });

        it('keeps requests with different external signals independent', async () => {
            const variable: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [],
                nested: [],
                uid: 'signal-scoped-derived',
                variables: [],
            };
            const firstNavigation = new AbortController();
            const secondNavigation = new AbortController();
            const requestSignals: AbortSignal[] = [];
            const releases: Array<() => void> = [];

            server.use(
                http.post('/api/core/derived-variable/signal-scoped-derived', async ({ request }) => {
                    const requestNumber = requestSignals.push(request.signal);
                    await new Promise<void>((resolve) => releases.push(resolve));
                    return HttpResponse.json({
                        cache_key: String(requestNumber),
                        value: `value-${requestNumber}`,
                    });
                })
            );

            function Consumer({ testId }: { testId: string }): JSX.Element {
                const [value] = useVariable<string>(variable);
                return <span data-testid={testId}>{value}</span>;
            }

            function Consumers({ showFirst }: { showFirst: boolean }): JSX.Element {
                return (
                    <>
                        {showFirst && (
                            <RequestExtrasProvider options={{ signal: firstNavigation.signal }}>
                                <Consumer testId="first" />
                            </RequestExtrasProvider>
                        )}
                        <RequestExtrasProvider options={{ signal: secondNavigation.signal }}>
                            <Consumer testId="second" />
                        </RequestExtrasProvider>
                    </>
                );
            }

            const rendered = wrappedRender(<Consumers showFirst />);
            await vi.waitFor(() => expect(requestSignals).toHaveLength(2));
            act(() => {
                firstNavigation.abort();
                rendered.rerender(<Consumers showFirst={false} />);
            });

            await vi.waitFor(() => expect(requestSignals.filter((signal) => signal.aborted)).toHaveLength(1));
            expect(requestSignals.filter((signal) => !signal.aborted)).toHaveLength(1);

            await act(async () => {
                for (const release of releases) {
                    release();
                }
            });
            await vi.waitFor(() => expect(rendered.getByTestId('second')).toHaveTextContent(/^value-/));
        });

        it('keeps a shared nested poll alive until its last consumer unmounts', async () => {
            vi.useFakeTimers();
            const firstView: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [],
                nested: ['first'],
                polling_interval: 1,
                uid: 'shared-nested-poll',
                variables: [],
            };
            const secondView: DerivedVariable = {
                ...firstView,
                nested: ['second'],
            };
            let requestCount = 0;
            let pollSignal: AbortSignal | undefined;
            server.use(
                http.post('/api/core/derived-variable/shared-nested-poll', async ({ request }) => {
                    requestCount++;
                    if (requestCount === 2) {
                        pollSignal = request.signal;
                        await new Promise<void>((resolve) => {
                            request.signal.addEventListener('abort', () => resolve(), { once: true });
                        });
                    }
                    return HttpResponse.json({
                        cache_key: String(requestCount),
                        value: {
                            first: `first-${requestCount}`,
                            second: `second-${requestCount}`,
                        },
                    });
                })
            );

            function NestedConsumer({ testId, variable }: { testId: string; variable: DerivedVariable }): JSX.Element {
                const [value] = useVariable<string>(variable);
                return <span data-testid={testId}>{value}</span>;
            }

            function Consumers({ showFirst, showSecond }: { showFirst: boolean; showSecond: boolean }): JSX.Element {
                return (
                    <>
                        {showFirst && <NestedConsumer testId="first" variable={firstView} />}
                        {showSecond && <NestedConsumer testId="second" variable={secondView} />}
                    </>
                );
            }

            const rendered = wrappedRender(<Consumers showFirst showSecond />);
            await act(async () => vi.advanceTimersByTimeAsync(20));
            await vi.waitFor(() => expect(rendered.getByTestId('first')).toHaveTextContent('first-1'));
            expect(rendered.getByTestId('second')).toHaveTextContent('second-1');

            act(() => vi.advanceTimersByTime(1200));
            await vi.waitFor(() => expect(pollSignal).toBeDefined());

            rendered.rerender(<Consumers showFirst={false} showSecond />);
            act(() => vi.advanceTimersByTime(0));
            expect(pollSignal?.aborted).toBe(false);

            rendered.rerender(<Consumers showFirst={false} showSecond={false} />);
            act(() => vi.advanceTimersByTime(0));
            expect(pollSignal?.aborted).toBe(true);
        });

        it('honors Retry-After returned by a DerivedVariable poll', async () => {
            vi.useFakeTimers();
            const variable: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [],
                nested: [],
                polling_interval: 1,
                uid: 'retry-after-derived',
                variables: [],
            };
            let requestCount = 0;
            server.use(
                http.post('/api/core/derived-variable/retry-after-derived', () => {
                    requestCount++;
                    if (requestCount === 2) {
                        return new HttpResponse(null, {
                            headers: { 'Retry-After': '5' },
                            status: 503,
                        });
                    }
                    return HttpResponse.json({ cache_key: String(requestCount), value: requestCount });
                })
            );

            const rendered = renderHook(() => useVariable<number>(variable), { wrapper: Wrapper });
            await act(async () => vi.advanceTimersByTimeAsync(20));
            await vi.waitFor(() => expect(rendered.result.current[0]).toBe(1));

            act(() => vi.advanceTimersByTime(1200));
            await vi.waitFor(() => expect(requestCount).toBe(2));
            await act(async () => vi.advanceTimersByTimeAsync(4800));
            expect(requestCount).toBe(2);
            await act(async () => vi.advanceTimersByTimeAsync(500));
            await vi.waitFor(() => expect(requestCount).toBe(3));
        });

        it('should support SwitchVariable as polling_interval and stop polling when disabled', async () => {
            vi.useFakeTimers();
            const pollingEnabled: Variable<boolean> = {
                __typename: 'Variable',
                default: true,
                uid: 'polling-enabled',
                nested: [],
            };
            const pollingInterval: SwitchVariable<number | null> = {
                __typename: 'SwitchVariable',
                uid: 'polling-switch',
                value: pollingEnabled,
                value_map: {
                    true: 2,
                    false: null,
                },
                default: null,
            };

            const { result } = renderHook(
                () => {
                    const [derivedValue] = useVariable<any>({
                        __typename: 'DerivedVariable',
                        default: 'test',
                        deps: [
                            { __typename: 'Variable', default: '1', uid: 'dep1' } as Variable<string>,
                            { __typename: 'Variable', default: '2', uid: 'dep2' } as Variable<string>,
                        ],
                        nested: [],
                        polling_interval: pollingInterval,
                        uid: 'uid-polling-switch',
                        variables: [
                            { __typename: 'Variable', default: '1', uid: 'dep1' } as Variable<string>,
                            { __typename: 'Variable', default: '2', uid: 'dep2' } as Variable<string>,
                        ],
                    } as DerivedVariable);
                    const [, setPollingEnabled] = useVariable<boolean>(pollingEnabled);

                    return { derivedValue, setPollingEnabled };
                },
                { wrapper: Wrapper }
            );

            await waitFor(() => {
                expect(result.current.derivedValue.force_key).toBeNull();
            });

            act(() => {
                vi.advanceTimersByTime(2500);
            });

            await waitFor(() => {
                expect(result.current.derivedValue.force_key).toEqual(expect.any(String));
            });

            const forceKeyAfterPolling = result.current.derivedValue.force_key;

            act(() => {
                result.current.setPollingEnabled(false);
            });

            act(() => {
                vi.advanceTimersByTime(3000);
            });

            await waitFor(() => {
                expect(result.current.derivedValue.force_key).toEqual(forceKeyAfterPolling);
            });
        });

        it('should always update DerivedVariable when deps is not defined', async () => {
            const variableNone: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [variableA, variableB],
                nested: [],
                uid: 'none',
                variables: [variableA, variableB],
            };

            const getter = await initComponent(variableA, variableB, variableNone);

            // Updating both inputs should update the derived var
            let result = await updateInput('a', 2, getter);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [{ __ref: 'Variable:a' }, { __ref: 'Variable:b' }],
                    lookup: { 'Variable:a': 2, 'Variable:b': 2 },
                },
                ws_channel: 'uid',
            });
            result = await updateInput('b', 3, getter);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [{ __ref: 'Variable:a' }, { __ref: 'Variable:b' }],
                    lookup: { 'Variable:a': 2, 'Variable:b': 3 },
                },
                ws_channel: 'uid',
            });
        });

        it('should only update DerivedVariable once if deps is empty array', async () => {
            const variableEmpty: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [],
                nested: [],
                uid: 'empty',
                variables: [variableA, variableB],
            };

            const getter = await initComponent(variableA, variableB, variableEmpty);

            // Updating either of the inputs should NOT update the derived var
            let result = await updateInput('a', 5, getter);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [{ __ref: 'Variable:a' }, { __ref: 'Variable:b' }],
                    lookup: { 'Variable:a': 1, 'Variable:b': 2 },
                },
                ws_channel: 'uid',
            });
            result = await updateInput('b', 5, getter);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [{ __ref: 'Variable:a' }, { __ref: 'Variable:b' }],
                    lookup: { 'Variable:a': 1, 'Variable:b': 2 },
                },
                ws_channel: 'uid',
            });
        });

        it('should only update DerivedVariable if a variable included in deps is updated', async () => {
            const variablePartial: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [variableA],
                nested: [],
                uid: 'partial',
                variables: [variableA, variableB],
            };

            const getter = await initComponent(variableA, variableB, variablePartial);

            // Updating b should not update the result
            let result = await updateInput('b', 5, getter);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [{ __ref: 'Variable:a' }, { __ref: 'Variable:b' }],
                    lookup: { 'Variable:a': 1, 'Variable:b': 2 },
                },
                ws_channel: 'uid',
            });

            // Updating a should update the result
            result = await updateInput('a', 5, getter);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [{ __ref: 'Variable:a' }, { __ref: 'Variable:b' }],
                    lookup: { 'Variable:a': 5, 'Variable:b': 5 },
                },
                ws_channel: 'uid',
            });
        });

        it('should only update DerivedVariable when a nested part of variable in deps is updated', async () => {
            const variableObject: SingleVariable<{ first: number; second: number }> = {
                __typename: 'Variable',
                default: {
                    first: 1,
                    second: 2,
                },
                nested: [],
                uid: 'd',
            };

            const variableObjectNestedFirst = { ...variableObject, nested: ['first'] };
            const variableObjectNestedSecond = { ...variableObject, nested: ['second'] };

            const variableDerived: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [variableObjectNestedFirst],
                nested: [],
                uid: 'derived',
                variables: [variableA, variableObject, variableObjectNestedFirst],
            };

            // Custom version of the MockComponent for the nested variable test
            const MockComponentNested = (props: {
                derivedVar: DerivedVariable;
                variableA: Variable<any>;
                variableNestedFirst: Variable<any>;
                variableNestedSecond: Variable<any>;
            }): JSX.Element => {
                const [a, setA] = useVariable(props.variableA);
                const [nestedFirst, setNestedFirst] = useVariable(props.variableNestedFirst);
                const [nestedSecond, setNestedSecond] = useVariable(props.variableNestedSecond);
                const [c] = useVariable(props.derivedVar);

                return (
                    <div>
                        <input data-testid="a" onChange={(e) => setA(Number(e.target.value))} value={a} />
                        <input
                            data-testid="b.first"
                            onChange={(e) => setNestedFirst(Number(e.target.value))}
                            value={nestedFirst.first}
                        />
                        <input
                            data-testid="b.second"
                            onChange={(e) => setNestedSecond(Number(e.target.value))}
                            value={nestedSecond.second}
                        />
                        <span data-testid="c">{JSON.stringify(c)}</span>
                    </div>
                );
            };

            const { getByTestId } = wrappedRender(
                <MockComponentNested
                    derivedVar={variableDerived}
                    variableA={variableA}
                    variableNestedFirst={variableObjectNestedFirst}
                    variableNestedSecond={variableObjectNestedSecond}
                />
            );
            await waitFor(() => expect(getByTestId('c')).toBeVisible());
            let result = JSON.parse(getByTestId('c').innerHTML);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [{ __ref: 'Variable:a' }, { __ref: 'Variable:d' }, { __ref: 'Variable:d:first' }],
                    lookup: { 'Variable:a': 1, 'Variable:d': { first: 1, second: 2 }, 'Variable:d:first': 1 },
                },
                ws_channel: 'uid',
            });

            // Updating A should not update result
            result = await updateInput('a', 5, getByTestId);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [{ __ref: 'Variable:a' }, { __ref: 'Variable:d' }, { __ref: 'Variable:d:first' }],
                    lookup: { 'Variable:a': 1, 'Variable:d': { first: 1, second: 2 }, 'Variable:d:first': 1 },
                },
                ws_channel: 'uid',
            });

            // Updating nested.second should not update result
            result = await updateInput('b.second', 5, getByTestId);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [{ __ref: 'Variable:a' }, { __ref: 'Variable:d' }, { __ref: 'Variable:d:first' }],
                    lookup: { 'Variable:a': 1, 'Variable:d': { first: 1, second: 2 }, 'Variable:d:first': 1 },
                },
                ws_channel: 'uid',
            });

            // Updating nested.first should update result
            result = await updateInput('b.first', 5, getByTestId);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [{ __ref: 'Variable:a' }, { __ref: 'Variable:d' }, { __ref: 'Variable:d:first' }],
                    lookup: { 'Variable:a': 5, 'Variable:d': { first: 5, second: 5 }, 'Variable:d:first': 5 },
                },
                ws_channel: 'uid',
            });
        });

        it('should update when a dependency of a nested DerivedVariable updates if present in deps', async () => {
            const intermediateVariable: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [variableA],
                nested: [],
                uid: 'intermediate',
                variables: [variableA, variableB],
            };

            const finalResult: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [intermediateVariable],
                nested: [],
                uid: 'final',
                variables: [intermediateVariable, variableC],
            };

            // Custom mock component version to test nested derived variables
            const MockComponentNested = (props: {
                resultVariable: Variable<any>;
                variableA: Variable<any>;
                variableB: Variable<any>;
                variableC: Variable<any>;
            }): JSX.Element => {
                const [a, setA] = useVariable(props.variableA);
                const [b, setB] = useVariable(props.variableB);
                const [c, setC] = useVariable(props.variableC);
                const [result] = useVariable(props.resultVariable);

                return (
                    <div>
                        <input data-testid="a" onChange={(e) => setA(Number(e.target.value))} value={a} />
                        <input data-testid="b" onChange={(e) => setB(Number(e.target.value))} value={b} />
                        <input data-testid="c" onChange={(e) => setC(Number(e.target.value))} value={c} />
                        <span data-testid="result">{JSON.stringify(result)}</span>
                    </div>
                );
            };

            const { getByTestId } = wrappedRender(
                <MockComponentNested
                    resultVariable={finalResult}
                    variableA={variableA}
                    variableB={variableB}
                    variableC={variableC}
                />
            );

            await waitFor(() => expect(getByTestId('result')).toBeVisible());
            let result = JSON.parse(getByTestId('result').innerHTML);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [
                        {
                            force_key: null,
                            nested: [],
                            type: 'derived',
                            uid: 'intermediate',
                            values: [{ __ref: 'Variable:a' }, { __ref: 'Variable:b' }],
                        },
                        { __ref: 'Variable:C' },
                    ],
                    lookup: { 'Variable:C': 3, 'Variable:a': 1, 'Variable:b': 2 },
                },
                ws_channel: 'uid',
            });

            // Updating C should not update result
            result = await updateInput('c', 5, getByTestId, 'result');
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [
                        {
                            force_key: null,
                            nested: [],
                            type: 'derived',
                            uid: 'intermediate',
                            values: [{ __ref: 'Variable:a' }, { __ref: 'Variable:b' }],
                        },
                        { __ref: 'Variable:C' },
                    ],
                    lookup: { 'Variable:C': 3, 'Variable:a': 1, 'Variable:b': 2 },
                },
                ws_channel: 'uid',
            });

            // Updating B should not update result
            result = await updateInput('b', 5, getByTestId, 'result');
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [
                        {
                            force_key: null,
                            nested: [],
                            type: 'derived',
                            uid: 'intermediate',
                            values: [{ __ref: 'Variable:a' }, { __ref: 'Variable:b' }],
                        },
                        { __ref: 'Variable:C' },
                    ],
                    lookup: { 'Variable:C': 3, 'Variable:a': 1, 'Variable:b': 2 },
                },
                ws_channel: 'uid',
            });

            // Updating A should update result as it's a dependency of intermediateVariable which is in deps
            result = await updateInput('a', 5, getByTestId, 'result');
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [
                        {
                            force_key: null,
                            nested: [],
                            type: 'derived',
                            uid: 'intermediate',
                            values: [{ __ref: 'Variable:a' }, { __ref: 'Variable:b' }],
                        },
                        { __ref: 'Variable:C' },
                    ],
                    lookup: { 'Variable:C': 5, 'Variable:a': 5, 'Variable:b': 5 },
                },
                ws_channel: 'uid',
            });
        });

        it('should recalculate DerivedVariable when trigger is used', async () => {
            const variableEmpty: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [],
                nested: [],
                uid: 'empty',
                variables: [variableA, variableB],
            };

            const triggerAction: TriggerVariableImpl = {
                __typename: 'ActionImpl',
                force: true,
                name: 'TriggerVariable',
                variable: variableEmpty,
            };

            // Custom mock component version to test trigger
            const MockComponentTrigger = (props: {
                action: Action;
                derivedVar: DerivedVariable;
                variableA: Variable<any>;
                variableB: Variable<any>;
            }): JSX.Element => {
                const [a, setA] = useVariable(props.variableA);
                const [b, setB] = useVariable(props.variableB);
                const [c] = useVariable(props.derivedVar);
                const callAction = useAction(props.action);

                return (
                    <div>
                        <input data-testid="a" onChange={(e) => setA(Number(e.target.value))} value={a} />
                        <input data-testid="b" onChange={(e) => setB(Number(e.target.value))} value={b} />
                        <span data-testid="c">{JSON.stringify(c)}</span>
                        <button
                            data-testid="trigger"
                            onClick={(e) => {
                                void callAction(e);
                            }}
                            type="button"
                        >
                            recalculate
                        </button>
                    </div>
                );
            };

            const { getByTestId } = wrappedRender(
                <MockComponentTrigger
                    action={triggerAction}
                    derivedVar={variableEmpty}
                    variableA={variableA}
                    variableB={variableB}
                />
            );
            await waitFor(() => expect(getByTestId('c')).toBeVisible());
            let result = JSON.parse(getByTestId('c').innerHTML);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [{ __ref: 'Variable:a' }, { __ref: 'Variable:b' }],
                    lookup: { 'Variable:a': 1, 'Variable:b': 2 },
                },
                ws_channel: 'uid',
            });

            // Update both inputs; output should not change
            await updateInput('a', 6, getByTestId);
            await updateInput('b', 7, getByTestId);
            result = JSON.parse(getByTestId('c').innerHTML);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [{ __ref: 'Variable:a' }, { __ref: 'Variable:b' }],
                    lookup: { 'Variable:a': 1, 'Variable:b': 2 },
                },
                ws_channel: 'uid',
            });

            // Fire the trigger button, output should update
            act(() => {
                fireEvent.click(getByTestId('trigger'));
            });
            await waitFor(() =>
                expect(JSON.parse(getByTestId('c').innerHTML)).toEqual({
                    force_key: expect.any(String),
                    values: {
                        data: [{ __ref: 'Variable:a' }, { __ref: 'Variable:b' }],
                        lookup: { 'Variable:a': 6, 'Variable:b': 7 },
                    },
                    ws_channel: 'uid',
                })
            );
        });

        it('should update when nested derived variable is triggered', async () => {
            const variable: Variable<number> = {
                __typename: 'Variable',
                default: 5,
                nested: [],
                uid: 'base_variable',
            };

            const intermediateVariable: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [],
                nested: [],
                uid: 'intermediate_variable',
                variables: [variable],
            };

            const finalResult: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [intermediateVariable],
                nested: [],
                uid: 'final_variable',
                variables: [intermediateVariable],
            };

            const triggerAction: TriggerVariableImpl = {
                __typename: 'ActionImpl',
                force: true,
                name: 'TriggerVariable',
                variable: intermediateVariable,
            };

            // Custom mock component version
            const MockComponentTrigger = (props: {
                action: Action;
                derivedVar: DerivedVariable;
                variableA: Variable<any>;
            }): JSX.Element => {
                const [a, setA] = useVariable(props.variableA);
                const callAction = useAction(props.action);
                const [c] = useVariable(props.derivedVar);

                return (
                    <div>
                        <input data-testid="a" onChange={(e) => setA(Number(e.target.value))} value={a} />
                        <span data-testid="c">{JSON.stringify(c)}</span>
                        <button
                            data-testid="trigger"
                            onClick={(e) => {
                                void callAction(e);
                            }}
                            type="button"
                        >
                            recalculate
                        </button>
                    </div>
                );
            };

            const { getByTestId } = wrappedRender(
                <MockComponentTrigger action={triggerAction} derivedVar={finalResult} variableA={variable} />
            );

            await waitFor(() => expect(getByTestId('c')).toBeVisible());
            let result = JSON.parse(getByTestId('c').innerHTML);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [
                        {
                            force_key: null,
                            nested: [],
                            type: 'derived',
                            uid: 'intermediate_variable',
                            values: [{ __ref: 'Variable:base_variable' }],
                        },
                    ],
                    lookup: { 'Variable:base_variable': 5 },
                },
                ws_channel: 'uid',
            });

            // Update nested variable; final variable shouldn't change because intermediate_variable  has deps=[]
            await updateInput('a', 6, getByTestId);
            result = JSON.parse(getByTestId('c').innerHTML);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [
                        {
                            force_key: null,
                            nested: [],
                            type: 'derived',
                            uid: 'intermediate_variable',
                            values: [{ __ref: 'Variable:base_variable' }],
                        },
                    ],
                    lookup: { 'Variable:base_variable': 5 },
                },
                ws_channel: 'uid',
            });

            // Fire the trigger button, output should update
            act(() => {
                fireEvent.click(getByTestId('trigger'));
            });
            await waitFor(() =>
                expect(JSON.parse(getByTestId('c').innerHTML)).toEqual({
                    force_key: null,
                    values: {
                        data: [
                            {
                                // Nested variable is forced, not top-level
                                force_key: expect.any(String),
                                nested: [],
                                type: 'derived',
                                uid: 'intermediate_variable',
                                values: [{ __ref: 'Variable:base_variable' }],
                            },
                        ],
                        lookup: { 'Variable:base_variable': 6 },
                    },
                    ws_channel: 'uid',
                })
            );
        });

        it('should embed force key only in triggered variable, not parent derived variable', async () => {
            const baseVariable: Variable<number> = {
                __typename: 'Variable',
                default: 10,
                nested: [],
                uid: 'base_variable',
            };

            const intermediateVariable: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [],
                nested: [],
                uid: 'intermediate_variable',
                variables: [baseVariable],
            };

            const finalVariable: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [intermediateVariable],
                nested: [],
                uid: 'final_variable',
                variables: [intermediateVariable],
            };

            // Trigger action that forces the intermediate variable
            const triggerAction: TriggerVariableImpl = {
                __typename: 'ActionImpl',
                force: true,
                name: 'TriggerVariable',
                variable: intermediateVariable,
            };

            const MockComponentForceKeyTest = (props: {
                action: Action;
                finalVar: DerivedVariable;
                baseVar: Variable<any>;
            }): JSX.Element => {
                const [base, setBase] = useVariable(props.baseVar);
                const [final] = useVariable(props.finalVar);
                const callAction = useAction(props.action);

                return (
                    <div>
                        <input data-testid="base" onChange={(e) => setBase(Number(e.target.value))} value={base} />
                        <span data-testid="final">{JSON.stringify(final)}</span>
                        <button
                            data-testid="trigger"
                            onClick={(e) => {
                                void callAction(e);
                            }}
                            type="button"
                        >
                            trigger intermediate
                        </button>
                    </div>
                );
            };

            const { getByTestId } = render(
                <MockComponentForceKeyTest action={triggerAction} finalVar={finalVariable} baseVar={baseVariable} />,
                { wrapper: Wrapper }
            );

            // Wait for initial render
            await waitFor(() => expect(getByTestId('final')).toBeVisible());

            // Verify initial state - no force keys
            const result = JSON.parse(getByTestId('final').innerHTML);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [
                        {
                            force_key: null, // Initially no force key
                            nested: [],
                            type: 'derived',
                            uid: 'intermediate_variable',
                            values: [{ __ref: 'Variable:base_variable' }],
                        },
                    ],
                    lookup: { 'Variable:base_variable': 10 },
                },
                ws_channel: 'uid',
            });

            // Trigger the intermediate variable with force=true
            fireEvent.click(getByTestId('trigger'));

            // Wait for the update and verify force key embedding
            await waitFor(() => {
                const updatedResult = JSON.parse(getByTestId('final').innerHTML);

                // The key insight: intermediate variable should have force_key, but final variable should NOT
                expect(updatedResult).toEqual({
                    force_key: null,
                    values: {
                        data: [
                            {
                                force_key: expect.any(String), // intermediate variable gets force key
                                nested: [],
                                type: 'derived',
                                uid: 'intermediate_variable',
                                values: [{ __ref: 'Variable:base_variable' }],
                            },
                        ],
                        lookup: { 'Variable:base_variable': 10 },
                    },
                    ws_channel: 'uid',
                });
            });
        });

        it('should respect `nested` inside deps array', async () => {
            const variableNestedA: Variable<Record<string, number>> = {
                __typename: 'Variable',
                default: {
                    a: 1,
                    b: 2,
                },
                nested: ['a'],
                uid: 'nested-variable',
            };

            const variableNestedB = {
                ...variableNestedA,
                nested: ['b'],
            };

            const derivedVariable: DerivedVariable = {
                __typename: 'DerivedVariable',
                deps: [variableNestedA],
                nested: [],
                uid: 'derived-variable',
                variables: [variableNestedA, variableNestedB],
            };

            const getter = await initComponent(variableNestedA, variableNestedB, derivedVariable);

            // Updating B should not update derived variable
            let result = await updateInput('b', 5, getter);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [{ __ref: 'Variable:nested-variable:a' }, { __ref: 'Variable:nested-variable:b' }],
                    lookup: { 'Variable:nested-variable:a': 1, 'Variable:nested-variable:b': 2 },
                },
                ws_channel: 'uid',
            });

            // Updating A should update derived variable
            result = await updateInput('a', 5, getter);
            expect(result).toEqual({
                force_key: null,
                values: {
                    data: [{ __ref: 'Variable:nested-variable:a' }, { __ref: 'Variable:nested-variable:b' }],
                    lookup: { 'Variable:nested-variable:a': 5, 'Variable:nested-variable:b': 5 },
                },
                ws_channel: 'uid',
            });
        });

        it('should respect RequestExtras at call site', async () => {
            const inputVariableDef: SingleVariable<string> = {
                __typename: 'Variable',
                default: 'test',
                nested: [],
                uid: 'input-variable',
            };
            function TestComponent({ dvKey }: { dvKey: string }): JSX.Element {
                const [, setInputVar] = useVariable(inputVariableDef);
                const [derivedVar] = useVariable({
                    __typename: 'DerivedVariable',
                    deps: [inputVariableDef],
                    nested: [],
                    uid: 'derived-variable',
                    variables: [inputVariableDef],
                });

                return (
                    <div>
                        <button onClick={() => setInputVar('test2')} type="button">
                            click
                        </button>
                        <span data-testid={dvKey}>{JSON.stringify(derivedVar)}</span>
                    </div>
                );
            }

            const receivedHeaders: Headers[] = [];

            server.use(
                http.post('/api/core/derived-variable/:uid', async (info) => {
                    receivedHeaders.push(info.request.headers);
                    const body = await info.request.json();
                    return HttpResponse.json({
                        cache_key: JSON.stringify((body as any).values),
                        value: body,
                    });
                })
            );

            const { getByTestId } = wrappedRender(
                <>
                    <RequestExtrasProvider
                        options={{
                            headers: {
                                'X-Dara-Test': 'test',
                            },
                        }}
                    >
                        <TestComponent dvKey="dv-1" />
                    </RequestExtrasProvider>
                    <RequestExtrasProvider
                        options={{
                            headers: {
                                'X-Dara-Test': 'test2',
                            },
                        }}
                    >
                        <TestComponent dvKey="dv-2" />
                    </RequestExtrasProvider>
                </>
            );

            await waitFor(() => {
                expect(getByTestId('dv-1')).toBeVisible();
                expect(getByTestId('dv-2')).toBeVisible();
            });

            await waitFor(() => expect(receivedHeaders.length).toBe(2));
            // check headers were received and different - order unknown
            expect(new Set(receivedHeaders.map((h) => h.get('X-Dara-Test')))).toEqual(new Set(['test', 'test2']));

            // Trigger the click so it recalculates
            act(() => {
                // find button next to dv-2
                fireEvent.click(getByTestId('dv-2').previousSibling as HTMLElement);
            });

            await waitFor(() => expect(receivedHeaders.length).toBe(4));

            // check headers were sent again
            expect(new Set(receivedHeaders.slice(2).map((h) => h.get('X-Dara-Test')))).toEqual(
                new Set(['test', 'test2'])
            );
        });
    });

    describe('Variable with QueryParamStore', () => {
        it('should manage the state of a Variable with QueryParamStore by using the history api', async () => {
            const variable = {
                __typename: 'Variable',
                default: 'test',
                store: {
                    __typename: 'QueryParamStore',
                    query: 'q',
                },
                uid: 'uid',
                nested: [],
            } as SingleVariable<string, QueryParamStore>;

            // Custom harness component for this test
            const QueryParamHarness = (): React.ReactNode => {
                const navigate = useNavigate();
                const [searchParams, setSearchParams] = useSearchParams();
                const [value, setValue] = useVariable<string>(variable);

                const handleNavigateToTarget = (): void => {
                    void navigate('/target');
                };

                const handleUpdateUrlParam = (): void => {
                    const newParams = new URLSearchParams(searchParams);
                    newParams.set('q', 'test_push');
                    setSearchParams(newParams);
                };

                const handleUpdateValue = (): void => {
                    setValue('test_update');
                };

                return (
                    <div>
                        <div data-testid="current-value">{value}</div>
                        <div data-testid="current-url">{window.location.search}</div>
                        <button data-testid="navigate-to-target" onClick={handleNavigateToTarget} type="button">
                            Navigate to Target
                        </button>
                        <button data-testid="update-url-param" onClick={handleUpdateUrlParam} type="button">
                            Update URL Param
                        </button>
                        <button data-testid="update-value" onClick={handleUpdateValue} type="button">
                            Update Value
                        </button>
                    </div>
                );
            };

            const { getByTestId } = render(
                <Wrapper>
                    <QueryParamHarness />
                </Wrapper>
            );

            // Navigate to target route initially
            fireEvent.click(getByTestId('navigate-to-target'));

            await waitFor(() => {
                expect(getByTestId('current-value')).toHaveTextContent('test');
            });

            // Test updating URL updates the component
            fireEvent.click(getByTestId('update-url-param'));

            await waitFor(() => {
                expect(getByTestId('current-value')).toHaveTextContent('test_push');
            });

            // Test updating via the hook updates the URL
            fireEvent.click(getByTestId('update-value'));

            await waitFor(() => {
                expect(window.location.search).toBe('?q=test_update');
            });
        });

        it('should pick up the state of the url by first render of a Variable with QueryParamStore', () => {
            act(() => {
                history.pushState(null, '', '/target?q=initial');
            });
            const { result } = renderHook(
                () =>
                    useVariable<string>({
                        __typename: 'Variable',
                        default: 'test',
                        store: {
                            __typename: 'QueryParamStore',
                            query: 'q',
                        },
                        uid: 'uid',
                        nested: [],
                    } as SingleVariable<string, QueryParamStore>),
                { wrapper: ({ children }) => <Wrapper>{children}</Wrapper> }
            );
            expect(result.current[0]).toBe('initial');
        });

        it('should publish EventBus notification on change', async () => {
            const receivedData: Array<DaraEventMap['PLAIN_VARIABLE_LOADED']> = [];

            const variable = {
                __typename: 'Variable',
                default: 'test',
                store: {
                    __typename: 'QueryParamStore',
                    query: 'q',
                },
                uid: 'uid',
                nested: [],
            } satisfies SingleVariable<string, QueryParamStore>;

            // Custom harness component that uses proper React Router v7 hooks
            const VariableHarness = (): React.ReactNode => {
                const navigate = useNavigate();
                const [searchParams, setSearchParams] = useSearchParams();
                const [value, setValue] = useVariable<string>(variable);

                const handleNavigateToTarget = (): void => {
                    void navigate('/target');
                };

                const handleUpdateValue = (): void => {
                    setValue('test_update');
                };

                const handleUpdateSearchParam = (): void => {
                    const newParams = new URLSearchParams(searchParams);
                    newParams.set('q', 'test_push');
                    setSearchParams(newParams);
                };

                return (
                    <div>
                        <div data-testid="current-value">{value}</div>
                        <button data-testid="navigate-to-target" onClick={handleNavigateToTarget} type="button">
                            Navigate to Target
                        </button>
                        <button data-testid="update-value" onClick={handleUpdateValue} type="button">
                            Update Value
                        </button>
                        <button data-testid="update-search-param" onClick={handleUpdateSearchParam} type="button">
                            Update Search Param
                        </button>
                    </div>
                );
            };

            const { getByTestId } = render(
                <EventCapturer
                    onEvent={(ev) => {
                        if (ev.type === 'PLAIN_VARIABLE_LOADED') {
                            receivedData.push(ev.data);
                        }
                    }}
                >
                    <Wrapper>
                        <VariableHarness />
                    </Wrapper>
                </EventCapturer>
            );

            // Navigate to target route initially
            fireEvent.click(getByTestId('navigate-to-target'));

            await waitFor(() => {
                expect(getByTestId('current-value')).toHaveTextContent('test');
            });

            // Clear any initial events that might have fired during setup
            receivedData.length = 0;

            // Test updating via the hook updates the URL
            fireEvent.click(getByTestId('update-value'));

            await waitFor(() => {
                expect(getByTestId('current-value')).toHaveTextContent('test_update');
                expect(receivedData.length).toBeGreaterThan(0);
                expect(receivedData[receivedData.length - 1]).toEqual({
                    variable,
                    value: 'test_update',
                });
            });

            // Update via URL search params
            fireEvent.click(getByTestId('update-search-param'));

            await waitFor(() => {
                expect(getByTestId('current-value')).toHaveTextContent('test_push');
                expect(receivedData[receivedData.length - 1]).toEqual({
                    variable,
                    value: 'test_push',
                });
            });
        });
    });
});
