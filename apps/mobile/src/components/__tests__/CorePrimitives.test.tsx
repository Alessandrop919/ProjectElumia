import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { ElumiaLogo } from '@/components/ElumiaLogo';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { SegmentedControl } from '@/components/SegmentedControl';
import { TelemetryTag } from '@/components/TelemetryTag';
import { UserAvatar } from '@/components/UserAvatar';
import { writeCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { DARK_THEME_PALETTES, FONT_FAMILIES, LIGHT_THEME_PALETTES } from '@/features/theme/tokens';

const INITIAL_SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function hexToSvgPayload(hex: string): number {
  const normalized = hex.replace('#', '');
  return ((0xff << 24) | Number.parseInt(normalized, 16)) >>> 0;
}

function rgbaToSvgPayload(rgba: string): number {
  const match = rgba.match(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/);
  if (!match) {
    throw new Error(`Unexpected rgba string: ${rgba}`);
  }
  const r = Number.parseInt(match[1], 10);
  const g = Number.parseInt(match[2], 10);
  const b = Number.parseInt(match[3], 10);
  const a = Math.round(Number.parseFloat(match[4]) * 255);
  return ((a << 24) | (r << 16) | (g << 8) | b) >>> 0;
}

function renderWithTheme(
  ui: ReactNode,
  appearance: {
    themeMode: 'light' | 'dark';
    darkTheme?: 'umbra' | 'betelgeuse' | 'cassiopeia' | 'europa' | 'kepler';
    lightTheme?: 'aphelion' | 'solstice' | 'lyra' | 'aurora' | 'ares';
  } = { themeMode: 'dark', darkTheme: 'umbra', lightTheme: 'aphelion' },
) {
  writeCachedAppearance({
    themeMode: appearance.themeMode,
    darkTheme: appearance.darkTheme ?? 'umbra',
    lightTheme: appearance.lightTheme ?? 'aphelion',
  });

  return render(
    <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
      <ThemeProvider>{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('Core Design System UI Primitives', () => {
  describe('ElumiaLogo', () => {
    it('renders the 4-point diffraction star SVG geometry in active brandAmber with JetBrains Mono wordmark', async () => {
      await renderWithTheme(<ElumiaLogo size={40} testID="logo" />, {
        themeMode: 'dark',
        darkTheme: 'cassiopeia',
      });

      const palette = DARK_THEME_PALETTES.cassiopeia;
      const svg = screen.getByTestId('logo-svg');
      expect(svg.props.vbWidth).toBe(64);
      expect(svg.props.vbHeight).toBe(64);
      expect(svg.props.bbWidth).toBe(40);
      expect(svg.props.bbHeight).toBe(40);

      for (const sparkId of ['logo-spark-tl', 'logo-spark-tr', 'logo-spark-bl', 'logo-spark-br']) {
        const spark = screen.getByTestId(sparkId);
        expect(spark.props.stroke).toMatchObject({
          type: 0,
          payload: hexToSvgPayload(palette.brandAmber),
        });
        expect(spark.props.strokeWidth).toBe(2.6);
        expect(spark.props.strokeLinecap).toBe(1);
        expect(spark.props.opacity).toBe(0.85);
      }

      const star = screen.getByTestId('logo-star');
      expect(star.props.d).toBe(
        'M32 4 L36.5 27.5 L60 32 L36.5 36.5 L32 60 L27.5 36.5 L4 32 L27.5 27.5 Z',
      );
      expect(star.props.fill).toMatchObject({
        type: 0,
        payload: hexToSvgPayload(palette.brandAmber),
      });

      const cutout = screen.getByTestId('logo-cutout');
      expect(cutout.props.fill).toMatchObject({
        type: 0,
        payload: hexToSvgPayload(palette.void),
      });
      expect(cutout.props.width).toBe(7);
      expect(cutout.props.height).toBe(7);

      const core = screen.getByTestId('logo-core');
      expect(core.props.r).toBe(2.2);
      expect(core.props.fill).toMatchObject({
        type: 0,
        payload: hexToSvgPayload('#FFF8E7'),
      });

      const wordmark = screen.getByTestId('logo-wordmark');
      expect(wordmark.props.children).toBe('Elumia');
      expect(StyleSheet.flatten(wordmark.props.style)).toMatchObject({
        fontFamily: FONT_FAMILIES.monoSemiBold,
        color: palette.inkPrimary,
      });
    });

    it('adapts brandAmber to Light Ephemeris palettes and hides wordmark when showWordmark=false', async () => {
      await renderWithTheme(
        <ElumiaLogo showWordmark={false} testID="icon-only" />,
        { themeMode: 'light', lightTheme: 'aphelion' },
      );

      expect(screen.queryByTestId('icon-only-wordmark')).toBeNull();
      expect(screen.getByTestId('icon-only-star').props.fill).toMatchObject({
        type: 0,
        payload: hexToSvgPayload(LIGHT_THEME_PALETTES.aphelion.brandAmber),
      });
    });
  });

  describe('Button', () => {
    it('renders Group A Instrument Wireframe primary, secondary, and ghost styles', async () => {
      const onPrimary = jest.fn();
      const onSecondary = jest.fn();
      const onGhost = jest.fn();

      await renderWithTheme(
        <>
          <Button label="Launch" onPress={onPrimary} testID="btn-primary" />
          <Button
            label="Inspect"
            variant="secondary"
            onPress={onSecondary}
            testID="btn-secondary"
          />
          <Button label="Abort" variant="ghost" onPress={onGhost} testID="btn-ghost" />
        </>,
        { themeMode: 'dark', darkTheme: 'umbra' },
      );

      const palette = DARK_THEME_PALETTES.umbra;
      const primary = screen.getByTestId('btn-primary');
      expect(StyleSheet.flatten(primary.props.style)).toMatchObject({
        borderRadius: 2,
        borderWidth: 1,
        borderColor: palette.brandAmber,
        backgroundColor: palette.brandAmberTint,
      });
      await fireEvent.press(primary);
      expect(onPrimary).toHaveBeenCalledTimes(1);

      const secondary = screen.getByTestId('btn-secondary');
      expect(StyleSheet.flatten(secondary.props.style)).toMatchObject({
        borderRadius: 2,
        borderColor: palette.accentSecondary,
        backgroundColor: palette.accentSecondaryTint,
      });

      const ghost = screen.getByTestId('btn-ghost');
      expect(StyleSheet.flatten(ghost.props.style)).toMatchObject({
        borderStyle: 'dashed',
        borderColor: palette.borderStrong,
      });
    });

    it('renders Group C Terminal Command buttons and blocks interaction when disabled or loading', async () => {
      const onTerminal = jest.fn();
      const onLoading = jest.fn();

      await renderWithTheme(
        <>
          <Button
            family="terminal"
            variant="secondary"
            label="open profile"
            onPress={onTerminal}
            testID="btn-terminal"
          />
          <Button
            label="Saving"
            loading
            onPress={onLoading}
            testID="btn-loading"
          />
        </>,
        { themeMode: 'dark', darkTheme: 'europa' },
      );

      const palette = DARK_THEME_PALETTES.europa;
      const terminal = screen.getByTestId('btn-terminal');
      expect(StyleSheet.flatten(terminal.props.style)).toMatchObject({
        borderRadius: 0,
        borderLeftWidth: 3,
        borderLeftColor: palette.accentSecondary,
        backgroundColor: palette.surface,
      });
      expect(screen.getByText('>', { includeHiddenElements: true })).toBeTruthy();
      await fireEvent.press(terminal);
      expect(onTerminal).toHaveBeenCalledTimes(1);

      expect(screen.getByTestId('btn-loading-loading')).toBeTruthy();
      await fireEvent.press(screen.getByTestId('btn-loading'));
      expect(onLoading).not.toHaveBeenCalled();
    });
  });

  describe('TelemetryTag', () => {
    it('renders Style A bracketed syntax with luminous 6px star-dot', async () => {
      await renderWithTheme(
        <>
          <TelemetryTag label="status" value="active" tone="amber" testID="tag-status" />
          <TelemetryTag label="streak" value="14d" tone="accent" testID="tag-streak" />
          <TelemetryTag value="nominal" tone="muted" testID="tag-plain" />
        </>,
        { themeMode: 'dark', darkTheme: 'kepler' },
      );

      const palette = DARK_THEME_PALETTES.kepler;

      expect(screen.getByTestId('tag-status-text').props.children).toBe('[status: active]');
      expect(StyleSheet.flatten(screen.getByTestId('tag-status').props.style)).toMatchObject({
        backgroundColor: palette.surface,
        borderColor: palette.hairline,
        borderWidth: 1,
      });
      expect(StyleSheet.flatten(screen.getByTestId('tag-status-dot').props.style)).toMatchObject({
        width: 6,
        height: 6,
        backgroundColor: palette.brandAmber,
      });

      expect(screen.getByTestId('tag-streak-text').props.children).toBe('[streak: 14d]');
      expect(StyleSheet.flatten(screen.getByTestId('tag-streak-dot').props.style)).toMatchObject({
        backgroundColor: palette.accentPrimary,
      });

      expect(screen.getByTestId('tag-plain-text').props.children).toBe('[nominal]');
    });
  });

  describe('ObservatoryCard', () => {
    it('renders Hybrid B+A header bar, recessed body, hairline border, and brandAmber + corner marks', async () => {
      await renderWithTheme(
        <ObservatoryCard
          code="SEC.02 // LOAD"
          telemetry="RA 14:22 · ORB 04"
          testID="obs-card"
        >
          <TelemetryTag label="state" value="ready" />
        </ObservatoryCard>,
        { themeMode: 'dark', darkTheme: 'betelgeuse' },
      );

      const palette = DARK_THEME_PALETTES.betelgeuse;

      expect(screen.getByTestId('obs-card-code').props.children).toBe('SEC.02 // LOAD');
      expect(screen.getByTestId('obs-card-telemetry').props.children).toBe('RA 14:22 · ORB 04');
      expect(StyleSheet.flatten(screen.getByTestId('obs-card').props.style)).toMatchObject({
        backgroundColor: palette.recessed,
        borderColor: palette.hairline,
        borderWidth: 1,
      });
      expect(StyleSheet.flatten(screen.getByTestId('obs-card-header').props.style)).toMatchObject({
        backgroundColor: palette.surface,
        borderBottomColor: palette.hairline,
      });

      const tl = screen.getByTestId('obs-card-corner-tl', { includeHiddenElements: true });
      const br = screen.getByTestId('obs-card-corner-br', { includeHiddenElements: true });
      expect(tl.props.children).toBe('+');
      expect(br.props.children).toBe('+');
      expect(StyleSheet.flatten(tl.props.style)).toMatchObject({ color: palette.brandAmber });
      expect(StyleSheet.flatten(br.props.style)).toMatchObject({ color: palette.brandAmber });
    });
  });

  describe('SegmentedControl', () => {
    it('renders Style A engineering grid and switches selection cleanly', async () => {
      const onChange = jest.fn();

      await renderWithTheme(
        <SegmentedControl
          label="Theme mode"
          value="system"
          onChange={onChange}
          testID="seg-mode"
          options={[
            { value: 'system', label: 'System' },
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
          ]}
        />,
        { themeMode: 'light', lightTheme: 'solstice' },
      );

      const palette = LIGHT_THEME_PALETTES.solstice;
      const activeCell = screen.getByTestId('seg-mode-system');
      expect(activeCell.props.accessibilityState).toMatchObject({ selected: true });
      expect(StyleSheet.flatten(activeCell.props.style)).toMatchObject({
        backgroundColor: palette.brandAmberTint,
        borderBottomColor: palette.brandAmber,
      });

      await fireEvent.press(screen.getByTestId('seg-mode-dark'));
      expect(onChange).toHaveBeenCalledWith('dark');
    });
  });

  describe('FormField', () => {
    it('renders Style B Terminal Underline with brandAmber > prompt and focus/error states', async () => {
      const onChangeText = jest.fn();

      await renderWithTheme(
        <FormField
          label="Display name"
          value="Ada"
          onChangeText={onChangeText}
          helperText="Shown on your observatory card."
          testID="field-name"
        />,
        { themeMode: 'dark', darkTheme: 'umbra' },
      );

      const palette = DARK_THEME_PALETTES.umbra;
      const prompt = screen.getByTestId('field-name-prompt', { includeHiddenElements: true });
      expect(prompt.props.children).toBe('>');
      expect(StyleSheet.flatten(prompt.props.style)).toMatchObject({
        color: palette.brandAmber,
      });
      expect(StyleSheet.flatten(screen.getByTestId('field-name-frame').props.style)).toMatchObject({
        borderBottomWidth: 1,
        borderBottomColor: palette.borderStrong,
      });

      await fireEvent(screen.getByTestId('field-name'), 'focus');
      expect(StyleSheet.flatten(screen.getByTestId('field-name-frame').props.style)).toMatchObject({
        borderBottomColor: palette.brandAmber,
      });

      await fireEvent.changeText(screen.getByTestId('field-name'), 'Ada Lovelace');
      expect(onChangeText).toHaveBeenCalledWith('Ada Lovelace');
    });

    it('renders Style A boxed numeric input with brandAmber unit cell and error alerts', async () => {
      await renderWithTheme(
        <FormField
          variant="boxed"
          label="Target weight"
          unit="kg"
          value="102.5"
          onChangeText={jest.fn()}
          error="Enter a positive value."
          testID="field-weight"
        />,
        { themeMode: 'light', lightTheme: 'ares' },
      );

      const palette = LIGHT_THEME_PALETTES.ares;
      expect(screen.getByTestId('field-weight-unit')).toBeTruthy();
      expect(StyleSheet.flatten(screen.getByTestId('field-weight-unit').props.style)).toMatchObject({
        backgroundColor: palette.brandAmberTint,
      });
      expect(StyleSheet.flatten(screen.getByTestId('field-weight-frame').props.style)).toMatchObject({
        borderWidth: 1,
        borderColor: palette.danger,
      });
      expect(screen.getByTestId('field-weight-error').props.children).toBe(
        'Enter a positive value.',
      );
    });
  });

  describe('ScreenContainer', () => {
    it('renders the 20x20 dot-matrix SVG grid on the active void canvas', async () => {
      const result = await renderWithTheme(
        <ScreenContainer title="Telemetry" subtitle="Live feed" testID="screen">
          <TelemetryTag label="feed" value="online" />
        </ScreenContainer>,
        { themeMode: 'dark', darkTheme: 'europa' },
      );

      const palette = DARK_THEME_PALETTES.europa;
      expect(StyleSheet.flatten(screen.getByTestId('screen').props.style)).toMatchObject({
        backgroundColor: palette.void,
      });

      const dotMatrixLayer = screen.getByTestId('screen-dot-matrix', {
        includeHiddenElements: true,
      });
      expect(dotMatrixLayer).toBeTruthy();

      const serialized = JSON.stringify(result.toJSON());
      expect(serialized).toContain(`"payload":${rgbaToSvgPayload(palette.dotMatrix)}`);
      expect(serialized).toContain('"width":20');
      expect(serialized).toContain('"height":20');
    });
  });

  describe('ErrorBanner & UserAvatar', () => {
    it('renders ErrorBanner with semantic danger tokens, retry/dismiss actions, and parseApiError support', async () => {
      const onRetry = jest.fn();
      const onDismiss = jest.fn();

      const parsed = parseApiError(
        {
          error: {
            code: 'validation_error',
            message: 'Invalid request',
            details: [{ loc: ['body', 'dark_theme'], msg: 'Must be a valid dark space theme' }],
          },
        },
        'Fallback error',
      );
      expect(parsed).toEqual({
        message: 'Invalid request',
        fieldErrors: { dark_theme: 'Must be a valid dark space theme' },
      });

      await renderWithTheme(
        <ErrorBanner
          message={parsed.message}
          onRetry={onRetry}
          onDismiss={onDismiss}
          testID="err"
        />,
        { themeMode: 'dark', darkTheme: 'umbra' },
      );

      expect(screen.getByTestId('err-message').props.children).toBe('Invalid request');
      await fireEvent.press(screen.getByTestId('err-retry'));
      await fireEvent.press(screen.getByTestId('err-dismiss'));
      expect(onRetry).toHaveBeenCalledTimes(1);
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it('renders UserAvatar with Design System tokens and initials fallback', async () => {
      await renderWithTheme(
        <UserAvatar avatarUrl={null} displayName="Ada Lovelace" size={56} testID="avatar" />,
        { themeMode: 'dark', darkTheme: 'umbra' },
      );

      const palette = DARK_THEME_PALETTES.umbra;
      expect(StyleSheet.flatten(screen.getByTestId('avatar').props.style)).toMatchObject({
        backgroundColor: palette.elevated,
        borderColor: palette.borderStrong,
      });
      const fallback = screen.getByTestId('avatar-fallback');
      expect(fallback.props.children).toBe('AL');
      expect(StyleSheet.flatten(fallback.props.style)).toMatchObject({
        fontFamily: FONT_FAMILIES.monoSemiBold,
        color: palette.brandAmber,
      });
    });
  });
});
