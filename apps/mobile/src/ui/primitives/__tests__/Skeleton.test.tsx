import { render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { deriveColors, PALETTES, RADIUS } from '@/ui/tokens';

const HIDDEN = { includeHiddenElements: true };

async function renderSkeleton() {
  return render(
    <ThemeProvider>
      <SkeletonGroup testID="group" label="Loading workout">
        <Skeleton testID="block" width={64} height={64} />
        <Skeleton testID="line" height={14} radius="pill" />
      </SkeletonGroup>
    </ThemeProvider>,
  );
}

const styleOf = (testID: string) =>
  ReactNative.StyleSheet.flatten(screen.getByTestId(testID, HIDDEN).props.style);

describe('Skeleton', () => {
  beforeEach(() => {
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('draws static shapes with the given size and radius in the skeleton color', async () => {
    await renderSkeleton();
    const { skeleton } = deriveColors(PALETTES.aphelion);

    expect(styleOf('block')).toEqual({
      width: 64,
      height: 64,
      borderRadius: RADIUS.control,
      backgroundColor: skeleton,
    });
    expect(styleOf('line')).toEqual({
      width: '100%',
      height: 14,
      borderRadius: RADIUS.pill,
      backgroundColor: skeleton,
    });
  });

  it('hides the shapes from screen readers', async () => {
    await renderSkeleton();

    expect(screen.queryByTestId('block')).toBeNull();
    expect(screen.queryByTestId('line')).toBeNull();
  });

  it('announces the container as busy, with its label', async () => {
    await renderSkeleton();

    const group = screen.getByRole('progressbar', { name: 'Loading workout' });
    expect(group).toHaveProp('testID', 'group');
    expect(group).toBeBusy();
  });
});
