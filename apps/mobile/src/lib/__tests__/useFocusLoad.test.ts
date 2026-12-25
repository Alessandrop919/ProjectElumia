import { getNutritionDailySummary } from '@elumia/api-client';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useFocusEffect } from 'expo-router';
import { useEffect } from 'react';

import { apiClient } from '@/lib/api';
import { useFocusLoad } from '@/lib/useFocusLoad';

const FALLBACK = 'Unable to load.';

interface Result {
  data?: string;
  error?: unknown;
  response?: { status: number };
}

const ok = (data: string): Result => ({ data, response: { status: 200 } });
const failed = (message: string, status = 500): Result => ({
  error: { error: { message } },
  response: { status },
});

/** A request whose calls stay pending until the test settles them, in any order. */
function deferredRequest() {
  const calls: { resolve: (result: Result) => void; reject: (reason: unknown) => void }[] = [];
  const request = jest.fn(
    () =>
      new Promise<Result>((resolve, reject) => {
        calls.push({ resolve, reject });
      }),
  );
  return { request, calls };
}

let focus: () => void;

beforeEach(() => {
  jest.mocked(useFocusEffect).mockImplementation((effect) => {
    focus = () => void effect();
    useEffect(effect, [effect]);
  });
});

async function setup() {
  const deferred = deferredRequest();
  const hook = await renderHook(() => useFocusLoad(deferred.request, FALLBACK));
  const settle = (index: number, result: Result) =>
    act(async () => deferred.calls[index].resolve(result));
  const fail = (index: number, reason: unknown) =>
    act(async () => deferred.calls[index].reject(reason));
  const refocus = () => act(async () => focus());
  return { ...deferred, ...hook, settle, fail, refocus };
}

describe('useFocusLoad', () => {
  it('loads on first focus', async () => {
    const { request, result, settle } = await setup();

    expect(request).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({ data: null, loading: true, error: null });

    await settle(0, ok('first'));

    expect(result.current).toMatchObject({ data: 'first', loading: false, error: null });
  });

  it('reloads on focus, keeping the data meanwhile', async () => {
    const { request, result, settle, refocus } = await setup();
    await settle(0, ok('first'));

    await refocus();

    expect(request).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({ data: 'first', loading: false });

    await settle(1, ok('second'));

    expect(result.current.data).toBe('second');
  });

  it('ignores an older response that arrives after a newer one', async () => {
    const { result, settle, refocus } = await setup();
    await refocus();

    await settle(1, ok('newer'));
    await settle(0, ok('older'));

    expect(result.current).toMatchObject({ data: 'newer', loading: false, error: null });
  });

  it.each(['response', 'throw'])('ignores an older %s error after a newer success', async (kind) => {
    const { result, settle, fail, refocus } = await setup();
    await refocus();
    await settle(1, ok('newer'));

    if (kind === 'response') {
      await settle(0, failed('stale'));
    } else {
      await fail(0, new Error('stale'));
    }

    expect(result.current).toMatchObject({ data: 'newer', loading: false, error: null });
  });

  it('keeps loading when only an older request has settled', async () => {
    const { result, settle, refocus } = await setup();
    await refocus();

    await settle(0, ok('older'));

    expect(result.current).toMatchObject({ data: null, loading: true, error: null });

    await settle(1, ok('newer'));

    expect(result.current).toMatchObject({ data: 'newer', loading: false });
  });

  it('sets no error on a 401', async () => {
    const { result, settle } = await setup();

    await settle(0, failed('Not authenticated', 401));

    expect(result.current).toMatchObject({ data: null, loading: false, error: null });
  });

  it('reports the message of a failed response', async () => {
    const { result, settle } = await setup();

    await settle(0, failed('Server down'));

    expect(result.current).toMatchObject({ data: null, loading: false, error: 'Server down' });
  });

  it.each([
    [new Error('Network request failed'), 'Network request failed'],
    ['offline', FALLBACK],
  ])('reports a thrown %p', async (reason, message) => {
    const { result, fail } = await setup();

    await fail(0, reason);

    expect(result.current).toMatchObject({ data: null, loading: false, error: message });
  });

  it('keeps the data on a later error and clears the error on the next success', async () => {
    const { result, settle, refocus } = await setup();
    await settle(0, ok('first'));

    await refocus();
    await settle(1, failed('Server down'));

    expect(result.current).toMatchObject({ data: 'first', loading: false, error: 'Server down' });

    await refocus();
    await settle(2, ok('third'));

    expect(result.current).toMatchObject({ data: 'third', error: null });
  });

  it('retries with the error cleared and loading shown', async () => {
    const { request, result, settle } = await setup();
    await settle(0, failed('Server down'));

    await act(async () => result.current.retry());

    expect(request).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({ loading: true, error: null });

    await settle(1, ok('retried'));

    expect(result.current).toMatchObject({ data: 'retried', loading: false, error: null });
  });

  it('applies the response of a request still pending at blur', async () => {
    let blur: void | (() => void);
    jest.mocked(useFocusEffect).mockImplementation((effect) => {
      useEffect(() => {
        blur = effect();
      }, [effect]);
    });
    const { result, settle } = await setup();

    await act(async () => blur?.());
    await settle(0, ok('late'));

    expect(result.current).toMatchObject({ data: 'late', loading: false });
  });

  it('stays quiet when unmounted during a request', async () => {
    const consoleError = jest.spyOn(console, 'error');
    const { unmount, settle } = await setup();

    await unmount();
    await settle(0, ok('late'));

    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('loads again when the request changes, dropping the previous one', async () => {
    const first = deferredRequest();
    const second = deferredRequest();
    const { result, rerender } = await renderHook(
      ({ request }: { request: () => Promise<Result> }) => useFocusLoad(request, FALLBACK),
      { initialProps: { request: first.request } },
    );

    await rerender({ request: first.request });
    expect(first.request).toHaveBeenCalledTimes(1);

    await rerender({ request: second.request });
    await act(async () => second.calls[0].resolve(ok('second')));
    await act(async () => first.calls[0].resolve(ok('first')));

    expect(result.current.data).toBe('second');
  });

  it('accepts a generated client call', async () => {
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('Network request failed'));
    const request = () => getNutritionDailySummary({ client: apiClient });
    const { result } = await renderHook(() => useFocusLoad(request, FALLBACK));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.data).toBeNull();
    // Offline the client resolves with an error and no response; it does not throw.
    expect(result.current.error).toBe('Network request failed');
    expect(fetchSpy).toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
