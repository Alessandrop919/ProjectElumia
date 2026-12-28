import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useSegments } from 'expo-router';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import * as motion from '@/ui/motion';
import { PALETTES } from '@/ui/tokens';
import { Dock, dockLayout, dockReservedSpace, type DockProps } from '@/ui/shell/Dock';

jest.mock('expo-router', () => ({ useSegments: jest.fn() }));

const ROUTES = [
  ['home', 'Home'],
  ['workouts', 'Workouts'],
  ['nutrition', 'Nutrition'],
  ['profile', 'Profile'],
];

const emit = jest.fn();
const navigateToTab = jest.fn();
const onQuickLog = jest.fn();
const noInsets = { top: 0, right: 0, bottom: 0, left: 0 };

function dock(index = 0, props: Partial<DockProps> = {}) {
  const base = {
    state: { index, routes: ROUTES.map(([name]) => ({ key: `${name}-key`, name })) },
    descriptors: Object.fromEntries(
      ROUTES.map(([name, title]) => [`${name}-key`, { options: { title } }]),
    ),
    emitter: { emit },
    navigateToTab,
    insets: noInsets,
    onQuickLog,
  } as unknown as DockProps;

  return (
    <ThemeProvider>
      <Dock {...base} {...props} />
    </ThemeProvider>
  );
}

const styleOf = (testID: string) =>
  ReactNative.StyleSheet.flatten(screen.getByTestId(testID).props.style);

const originalWindow = ReactNative.Dimensions.get('window');
const setWindowWidth = (width: number) =>
  ReactNative.Dimensions.set({ window: { ...originalWindow, width } });

describe('Dock', () => {
  beforeEach(() => {
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    (useSegments as jest.Mock).mockReturnValue(['(app)', 'home']);
    emit.mockReset().mockReturnValue({ defaultPrevented: false });
    navigateToTab.mockClear();
    onQuickLog.mockClear();
    setWindowWidth(390);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows four sections as tabs, with home labelled Today', async () => {
    await render(dock());

    expect(screen.getAllByRole('tab').map((tab) => tab.props.testID)).toEqual([
      'tab-home',
      'tab-workouts',
      'tab-nutrition',
      'tab-profile',
    ]);
    expect(
      ['home', 'workouts', 'nutrition', 'profile'].map(
        (name) => screen.getByTestId(`tab-${name}-label`).props.children,
      ),
    ).toEqual(['Today', 'Workouts', 'Nutrition', 'Profile']);
    expect(screen.getByTestId('precision-dock')).toHaveProp('accessibilityRole', 'tablist');
    expect(screen.getByRole('tab', { selected: true })).toHaveProp('testID', 'tab-home');
    expect(screen.getByTestId('tab-home-active-indicator', { includeHiddenElements: true }))
      .toBeTruthy();
    expect(
      screen.queryByTestId('tab-profile-active-indicator', { includeHiddenElements: true }),
    ).toBeNull();
  });

  it('emits tabPress and navigates to another section', async () => {
    await render(dock());

    await fireEvent.press(screen.getByTestId('tab-profile'));

    expect(emit).toHaveBeenCalledWith({
      type: 'tabPress',
      target: 'profile-key',
      canPreventDefault: true,
    });
    expect(navigateToTab).toHaveBeenCalledWith('profile-key');
  });

  it.each([
    ['the active section', 'tab-home', false],
    ['a prevented press', 'tab-profile', true],
  ])('does not navigate on %s', async (_, testID, defaultPrevented) => {
    emit.mockReturnValue({ defaultPrevented });
    await render(dock());

    await fireEvent.press(screen.getByTestId(testID));

    expect(emit).toHaveBeenCalledTimes(1);
    expect(navigateToTab).not.toHaveBeenCalled();
  });

  it('emits tabLongPress', async () => {
    await render(dock());

    await fireEvent(screen.getByTestId('tab-workouts'), 'longPress');

    expect(emit).toHaveBeenCalledWith({ type: 'tabLongPress', target: 'workouts-key' });
  });

  it('runs the central action from a named button that is not a tab', async () => {
    await render(dock());

    await fireEvent.press(screen.getByRole('button', { name: 'Quick log' }));

    expect(onQuickLog).toHaveBeenCalledTimes(1);
    expect(emit).not.toHaveBeenCalled();
    expect(screen.getAllByRole('tab')).toHaveLength(4);
  });

  it.each([
    [0, 'home', '0%'],
    [1, 'workouts', '20%'],
    [2, 'nutrition', '60%'],
    [3, 'profile', '80%'],
  ])('puts the light on section %i, around the central slot', async (index, name, left) => {
    await render(dock(index));

    const testID = `tab-${name}-active-indicator`;
    expect(
      ReactNative.StyleSheet.flatten(
        screen.getByTestId(testID, { includeHiddenElements: true }).props.style,
      ),
    ).toMatchObject({ left, top: 0, width: '20%', height: 2 });
  });

  // Reanimated on web merges animated styles, so only a new light drops the other layout's offset.
  it.each([
    [959, 960, true],
    [960, 959, true],
    [958, 959, false],
    [960, 961, false],
  ])('from width %i to %i mounts a new light: %s', async (from, to, remounted) => {
    const light = () =>
      screen.getByTestId('tab-profile-active-indicator', { includeHiddenElements: true });
    setWindowWidth(from);
    await render(dock(3));
    const before = light();

    await act(() => setWindowWidth(to));

    expect(light() !== before).toBe(remounted);
  });

  it.each<['bottom' | 'left', object]>([
    ['bottom', { width: 14, height: 2 }],
    ['left', { width: 2, height: 14 }],
  ])('centers a short light in its slot in the %s layout', async (layout, size) => {
    await render(dock(0, { layout }));

    expect(
      ReactNative.StyleSheet.flatten(
        screen.getByTestId('tab-home-active-indicator', { includeHiddenElements: true }).props.style,
      ),
    ).toMatchObject({ alignItems: 'center', justifyContent: 'center' });
    expect(
      ReactNative.StyleSheet.flatten(
        screen.getByTestId('precision-dock-light', { includeHiddenElements: true }).props.style,
      ),
    ).toEqual(size);
  });

  it('moves the light with the selection timing', async () => {
    const move = jest.spyOn(motion, 'moveTo');
    await render(dock(0));

    await screen.rerender(dock(3));

    expect(move).toHaveBeenCalledWith(4, 'selection');
  });

  it.each([
    [959, 'bottom'],
    [960, 'left'],
    [961, 'left'],
  ])('uses the layout for width %i', async (width, layout) => {
    setWindowWidth(width);
    await render(dock(3));
    const light = ReactNative.StyleSheet.flatten(
      screen.getByTestId('tab-profile-active-indicator', { includeHiddenElements: true }).props
        .style,
    );

    expect(dockLayout(width)).toBe(layout);
    expect(screen.getByTestId('precision-dock')).toHaveProp(
      'aria-orientation',
      layout === 'left' ? 'vertical' : 'horizontal',
    );
    expect(light).toMatchObject(
      layout === 'left'
        ? { left: 0, top: '80%', width: 2, height: '20%' }
        : { left: '80%', top: 0, width: '20%', height: 2 },
    );
    expect(styleOf('precision-dock-wrapper').width).toBe(layout === 'left' ? 108 : '100%');
  });

  it('lets the layout be forced', async () => {
    await render(dock(0, { layout: 'left' }));

    expect(screen.getByTestId('precision-dock')).toHaveProp('aria-orientation', 'vertical');
  });

  it.each<['bottom' | 'left', boolean]>([
    ['bottom', false],
    ['bottom', true],
    ['left', false],
    ['left', true],
  ])('in the %s layout with sky %s', async (layout, sky) => {
    await render(dock(0, { layout, sky }));

    const backdrop = screen.queryByTestId('precision-dock-sky', { includeHiddenElements: true });
    expect(Boolean(backdrop)).toBe(sky && layout === 'left');
    // Hidden from screen readers.
    expect(screen.queryByTestId('precision-dock-sky')).toBeNull();
    if (backdrop) {
      expect(ReactNative.StyleSheet.flatten(backdrop.props.style).pointerEvents).toBe('none');
      // Same star density as the screen beside it.
      const area = screen.getByTestId('precision-dock-sky-area', { includeHiddenElements: true });
      expect(ReactNative.StyleSheet.flatten(area.props.style).width).toBe(
        ReactNative.Dimensions.get('window').width,
      );
    }
    expect(styleOf('precision-dock-wrapper').backgroundColor).toBe(
      sky && layout === 'bottom' ? PALETTES.aphelion.horizon : undefined,
    );
  });

  it.each([
    [0, 12],
    [11, 12],
    [12, 12],
    [13, 13],
  ])('keeps the pill above a bottom inset of %i', async (bottom, padding) => {
    const insets = { ...noInsets, bottom };
    await render(dock(0, { insets }));

    expect(styleOf('precision-dock-wrapper').paddingBottom).toBe(padding);
    expect(dockReservedSpace('bottom', insets)).toEqual({ bottom: 76 + padding, left: 0 });
  });

  it.each([
    [23, 24],
    [24, 24],
    [25, 25],
  ])('reserves the left bar beside a left inset of %i', async (left, padding) => {
    const insets = { ...noInsets, left };
    await render(dock(0, { insets, layout: 'left' }));

    expect(styleOf('precision-dock-wrapper')).toMatchObject({
      paddingLeft: padding,
      width: padding + 84,
    });
    expect(dockReservedSpace('left', insets)).toEqual({ bottom: 0, left: padding + 84 });
  });

  it.each<[string[], boolean]>([
    [['(app)', 'workouts'], true],
    [['(app)', 'workouts', 'exercises'], true],
    [['(app)', 'workouts', 'new'], false],
    [['(app)', 'workouts', 'live'], false],
    [['(app)', 'workouts', '[id]'], false],
    [['(app)', 'workouts', 'templates', '[id]', 'edit'], false],
    [['(app)', 'workouts', 'templates', '[id]', 'start'], false],
    [['(app)', 'nutrition'], true],
    [['(app)', 'nutrition', 'lookup'], false],
    [['(app)', 'nutrition', 'custom-foods', 'new'], false],
  ])('at %j shows the dock: %s', async (segments, visible) => {
    (useSegments as jest.Mock).mockReturnValue(segments);
    await render(dock());

    expect(Boolean(screen.queryByTestId('precision-dock'))).toBe(visible);
  });
});
