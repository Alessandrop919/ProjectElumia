import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { ElumiaLogo } from '@/components/ElumiaLogo';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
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

  describe('ObservatoryCard', () => {
    it('renders Hybrid B+A header bar, recessed body, hairline border, and brandAmber + corner marks', async () => {
      await renderWithTheme(
        <ObservatoryCard
          code="SEC.02 // LOAD"
          telemetry="RA 14:22 · ORB 04"
          testID="obs-card"
        >
          <Text>ready</Text>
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

  describe('ScreenContainer', () => {
    it('renders the 20x20 dot-matrix SVG grid on the active void canvas', async () => {
      const result = await renderWithTheme(
        <ScreenContainer title="Telemetry" subtitle="Live feed" testID="screen">
          <Text>online</Text>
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
});
