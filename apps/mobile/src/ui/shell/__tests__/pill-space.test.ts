import { act, renderHook } from '@testing-library/react-native';

import { setPillSpace, usePillSpace } from '@/ui/shell/pill-space';

describe('pill-space', () => {
  afterEach(() => setPillSpace(0));

  it('starts at 0 and follows the latest height', async () => {
    const { result } = await renderHook(() => usePillSpace());
    expect(result.current).toBe(0);

    await act(() => setPillSpace(68));
    expect(result.current).toBe(68);

    await act(() => setPillSpace(120.5));
    expect(result.current).toBe(120.5);

    await act(() => setPillSpace(0));
    expect(result.current).toBe(0);
  });
});
