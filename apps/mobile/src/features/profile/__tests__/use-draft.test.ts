import { act, renderHook } from '@testing-library/react-native';

import { useDraft } from '@/features/profile/useDraft';

describe('useDraft', () => {
  it('drops a draft once the saved value catches up with it', async () => {
    const { result, rerender } = await renderHook(
      ({ saved }: { saved: string }) => useDraft(saved),
      { initialProps: { saved: '4' } },
    );

    await act(() => result.current[1]('6'));
    await rerender({ saved: '5' });
    expect(result.current[0]).toBe('6');

    await rerender({ saved: '6' });
    await rerender({ saved: '8' });
    expect(result.current[0]).toBe('8');
  });
});
