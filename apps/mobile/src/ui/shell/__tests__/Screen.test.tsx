import { render, screen } from '@testing-library/react-native';
import { useSegments } from 'expo-router';
import * as ReactNative from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { Screen } from '@/ui/shell/Screen';

jest.mock('expo-router', () => ({ useSegments: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: jest.fn() }));

const noInsets = { top: 0, right: 0, bottom: 0, left: 0 };

const originalWindow = ReactNative.Dimensions.get('window');
const setWindowWidth = (width: number) =>
  ReactNative.Dimensions.set({ window: { ...originalWindow, width } });

const setInsets = (insets: Partial<typeof noInsets>) =>
  (useSafeAreaInsets as jest.Mock).mockReturnValue({ ...noInsets, ...insets });
const setSegments = (...segments: string[]) =>
  (useSegments as jest.Mock).mockReturnValue(segments);

function tree(side: boolean) {
  return (
    <ThemeProvider>
      <Screen side={side ? <ReactNative.Text>Side</ReactNative.Text> : undefined}>
        <ReactNative.TextInput testID="field" />
      </Screen>
    </ThemeProvider>
  );
}

const styleOf = (testID: string) =>
  ReactNative.StyleSheet.flatten(screen.getByTestId(testID).props.style);
const contentStyle = () =>
  ReactNative.StyleSheet.flatten(
    screen.getByTestId('screen-scroll').props.contentContainerStyle,
  );

describe('Screen', () => {
  beforeEach(() => {
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    setWindowWidth(390);
    setInsets({});
    setSegments('(app)', 'home');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('draws its own sky, hidden from screen readers, behind one scroll', async () => {
    await render(tree(false));

    expect(screen.getByTestId('screen-sky', { includeHiddenElements: true })).toHaveProp(
      'aria-hidden',
      true,
    );
    expect(screen.getByTestId('screen-scroll')).toHaveProp('keyboardShouldPersistTaps', 'handled');
  });

  it.each([
    [959, true, undefined],
    [960, true, 'center'],
    [960, false, undefined],
  ])('at width %i with centered=%s justifies the content %s', async (width, centered, justify) => {
    setWindowWidth(width);
    await render(
      <ThemeProvider>
        <Screen centered={centered}>
          <ReactNative.Text>Main</ReactNative.Text>
        </Screen>
      </ThemeProvider>,
    );

    expect(contentStyle().justifyContent).toBe(justify);
  });

  it.each([
    [959, false, 20],
    [960, true, 48],
    [961, true, 48],
  ])('lays out width %i with a side', async (width, wide, margin) => {
    setWindowWidth(width);
    await render(tree(true));

    expect(contentStyle()).toMatchObject({ paddingLeft: margin, paddingRight: margin });
    expect(styleOf('screen-columns').maxWidth).toBe(wide ? 1240 : 560);
    expect(styleOf('screen-columns').flexDirection).toBe(wide ? 'row' : undefined);
    expect(styleOf('screen-main').flex).toBe(wide ? 1.35 : undefined);
    expect(styleOf('screen-side').flex).toBe(wide ? 1 : undefined);
    expect(screen.getByText('Side')).toBeOnTheScreen();
  });

  it.each([
    [959, 20],
    [960, 48],
    [961, 48],
  ])('keeps one column at width %i without a side', async (width, margin) => {
    setWindowWidth(width);
    await render(tree(false));

    expect(contentStyle()).toMatchObject({ paddingLeft: margin, paddingRight: margin });
    expect(styleOf('screen-columns').maxWidth).toBe(560);
    expect(styleOf('screen-columns').flexDirection).toBeUndefined();
    expect(screen.queryByTestId('screen-side')).toBeNull();
  });

  it('puts the side after the children', async () => {
    await render(tree(true));
    const json = JSON.stringify(screen.toJSON());

    expect(json.indexOf('screen-main')).toBeLessThan(json.indexOf('screen-side'));
  });

  it('keeps typed content mounted when the window becomes wide', async () => {
    await render(tree(true));
    const field = screen.getByTestId('field');

    setWindowWidth(960);
    await screen.rerender(tree(true));

    expect(styleOf('screen-columns').flexDirection).toBe('row');
    expect(screen.getByTestId('field')).toBe(field);
  });

  it.each([
    [390, ['(app)', 'home'], 0],
    [390, ['(app)', 'workouts', 'new'], 34],
    [390, ['(auth)', 'login'], 34],
    // The left dock reserves nothing at the bottom.
    [960, ['(app)', 'home'], 34],
  ])('at width %i on %j pads the bottom by %i', async (width, segments, bottom) => {
    setWindowWidth(width);
    setSegments(...segments);
    setInsets({ top: 47, bottom: 34 });
    await render(tree(false));

    expect(styleOf('screen-safe-area')).toMatchObject({ paddingTop: 47, paddingBottom: bottom });
  });

  it.each([
    ['left', 390, 19, 20],
    ['left', 390, 20, 20],
    ['left', 390, 21, 21],
    ['right', 390, 19, 20],
    ['right', 390, 20, 20],
    ['right', 390, 21, 21],
    ['right', 960, 47, 48],
    ['right', 960, 48, 48],
    ['right', 960, 49, 49],
    // Beside the left dock, which already covers the left inset.
    ['left', 960, 49, 48],
  ])('with a %s inset at width %i of %i pads %i', async (edge, width, inset, padding) => {
    setWindowWidth(width);
    setInsets({ [edge]: inset });
    await render(tree(false));

    expect(contentStyle()[edge === 'left' ? 'paddingLeft' : 'paddingRight']).toBe(padding);
  });

  it.each([
    [47, 48],
    [49, 49],
  ])('without a dock, a left inset of %i pads %i when wide', async (inset, padding) => {
    setWindowWidth(960);
    setSegments('(auth)', 'login');
    setInsets({ left: inset });
    await render(tree(false));

    expect(contentStyle().paddingLeft).toBe(padding);
  });
});
