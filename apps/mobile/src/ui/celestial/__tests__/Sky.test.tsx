import { render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import * as ReactNative from 'react-native';

import { ThemeProvider, useTheme } from '@/features/theme/ThemeProvider';
import { DARK_THEMES, LIGHT_THEMES } from '@/features/theme/tokens';
import { Sky } from '@/ui/celestial/Sky';

// The sky is hidden from screen readers, so queries have to ask for hidden elements.
const HIDDEN = { includeHiddenElements: true };
const stars = () => screen.queryAllByTestId(/^sky-star-/, HIDDEN);
const places = () => stars().map(({ props }) => [props.cx, props.cy, props.r, props.opacity]);

type Appearance = Parameters<ReturnType<typeof useTheme>['previewAppearance']>[0];

function Themed({ appearance }: { appearance: Appearance }) {
  const { previewAppearance } = useTheme();
  useEffect(() => previewAppearance(appearance), [appearance, previewAppearance]);
  return <Sky testID="sky" />;
}

const sky = (appearance: Appearance) => (
  <ThemeProvider>
    <Themed appearance={appearance} />
  </ThemeProvider>
);

const DARK = DARK_THEMES.map(({ id }) => [id, { themeMode: 'dark', darkTheme: id }] as const);
const LIGHT = LIGHT_THEMES.map(({ id }) => [id, { themeMode: 'light', lightTheme: id }] as const);

describe('Sky', () => {
  beforeEach(() => {
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each(DARK)('draws 64 stars in %s', async (_, appearance) => {
    await render(sky(appearance as Appearance));

    expect(stars()).toHaveLength(64);
  });

  it.each(LIGHT)('draws no star in %s', async (_, appearance) => {
    await render(sky(appearance as Appearance));

    expect(screen.getByTestId('sky', HIDDEN)).toBeTruthy();
    expect(stars()).toHaveLength(0);
  });

  it('keeps the stars in place across renders, mounts, and dark themes', async () => {
    const umbra: Appearance = { themeMode: 'dark', darkTheme: 'umbra' };
    await render(sky(umbra));
    const first = places();

    await screen.rerender(sky(umbra));
    expect(places()).toEqual(first);

    await screen.rerender(sky({ themeMode: 'dark', darkTheme: 'europa' }));
    expect(places()).toEqual(first);

    await screen.unmount();
    await render(sky(umbra));
    expect(places()).toEqual(first);
    expect(new Set(first.map(([x, y]) => `${x} ${y}`)).size).toBe(64);
  });

  it('ignores touches and is hidden from screen readers', async () => {
    await render(sky({ themeMode: 'dark', darkTheme: 'umbra' }));

    expect(screen.queryByTestId('sky')).toBeNull();
    const box = screen.getByTestId('sky', HIDDEN);
    expect(box).toHaveStyle({ pointerEvents: 'none', position: 'absolute' });
    expect(box.props['aria-hidden']).toBe(true);
  });
});
