import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { useNow } from '@/lib/useNow';

const START = new Date('2026-12-25T12:00:00Z').getTime();

describe('useNow', () => {
  let change: (state: AppStateStatus) => void;
  const remove = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers({ now: START });
    remove.mockClear();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      change = listener as (state: AppStateStatus) => void;
      return { remove };
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('updates each second, not before', async () => {
    const { result } = await renderHook(() => useNow());
    expect(result.current).toBe(START);

    await act(() => jest.advanceTimersByTime(999));
    expect(result.current).toBe(START);
    await act(() => jest.advanceTimersByTime(1));
    expect(result.current).toBe(START + 1000);
    await act(() => jest.advanceTimersByTime(1000));
    expect(result.current).toBe(START + 2000);
  });

  it('updates at once on return from the background', async () => {
    const { result } = await renderHook(() => useNow());

    // The clock moves while no timer runs.
    jest.setSystemTime(START + 600_000);
    await act(() => change('background'));
    expect(result.current).toBe(START);
    await act(() => change('inactive'));
    expect(result.current).toBe(START);
    await act(() => change('active'));
    expect(result.current).toBe(START + 600_000);
  });

  it('stops the timer and the listener on unmount', async () => {
    const start = jest.spyOn(globalThis, 'setInterval');
    const stop = jest.spyOn(globalThis, 'clearInterval');
    const { unmount } = await renderHook(() => useNow());
    const call = start.mock.calls.findIndex(([, delay]) => delay === 1000);
    const timer = start.mock.results[call].value;

    await unmount();

    expect(stop).toHaveBeenCalledWith(timer);
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
