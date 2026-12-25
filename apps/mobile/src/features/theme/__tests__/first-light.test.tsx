import { fireEvent, render, screen } from '@testing-library/react-native';
import { useFonts } from 'expo-font';
import { Pressable, Text, View } from 'react-native';
import * as ReactNative from 'react-native';

import RootLayout from '@/app/_layout';
import { deriveColors, PALETTES, SPECTRUM } from '@/ui/tokens';
import { GEOLOGICA, heroRole, MAX_CAPPED_FONT_SCALE, TYPE_ROLES } from '@/ui/tokens/typography';

import { clearCachedAppearance } from '../appearance-storage';
import { DEFAULT_THEME_CONTEXT_VALUE, ThemeProvider, useTheme } from '../ThemeProvider';
import { DARK_THEME_PALETTES, LIGHT_THEME_PALETTES, type SpaceThemeId } from '../tokens';

function Harness() {
  const { colors, firstLight, previewAppearance } = useTheme();

  return (
    <View>
      <Text testID="tokens">{JSON.stringify(firstLight)}</Text>
      <Text testID="colors">{JSON.stringify(colors)}</Text>
      <Pressable
        testID="dark-kepler"
        onPress={() => previewAppearance({ themeMode: 'dark', darkTheme: 'kepler' })}
      >
        <Text>Dark Kepler</Text>
      </Pressable>
      <Pressable
        testID="light-lyra"
        onPress={() => previewAppearance({ themeMode: 'light', lightTheme: 'lyra' })}
      >
        <Text>Light Lyra</Text>
      </Pressable>
    </View>
  );
}

function expectedTokens(id: SpaceThemeId) {
  const palette = PALETTES[id];
  return JSON.stringify({
    palette,
    derived: deriveColors(palette),
    spectrum: SPECTRUM[palette.scheme],
  });
}

const rendered = (testID: string) => screen.getByTestId(testID).props.children;

describe('First Light type roles and useTheme() tokens', () => {
  beforeEach(async () => {
    await clearCachedAppearance();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['hero', GEOLOGICA.extraLight, 80, 78, -3.6],
    ['display', GEOLOGICA.light, 34, 40, -1.02],
    ['title', GEOLOGICA.regular, 28, 33, -0.84],
    ['heading', GEOLOGICA.medium, 21, 27, -0.315],
    ['value', GEOLOGICA.regular, 19, 25, 0],
    ['body', GEOLOGICA.regular, 16, 23, 0],
    ['label', GEOLOGICA.medium, 16, 23, 0],
    ['caption', GEOLOGICA.regular, 14, 20, 0],
    ['micro', GEOLOGICA.regular, 13, 17, 0],
  ] as const)('defines the %s role', (name, fontFamily, fontSize, lineHeight, letterSpacing) => {
    const style = TYPE_ROLES[name];
    expect(style).toMatchObject({
      fontFamily,
      fontSize,
      lineHeight,
      fontVariant: ['tabular-nums'],
    });
    expect(style.letterSpacing).toBeCloseTo(letterSpacing);
    expect(style.fontWeight).toBeUndefined();
  });

  it.each([
    [959, 80, 78],
    [960, 112, 108],
    [961, 112, 108],
  ])('sizes hero at width %i', (width, fontSize, lineHeight) => {
    const style = heroRole(width);
    expect(style).toMatchObject({ fontSize, lineHeight, fontFamily: GEOLOGICA.extraLight });
    expect(style.letterSpacing).toBeCloseTo(fontSize * -0.045);
  });

  it('caps scaled text at 1.3 times', () => {
    expect(MAX_CAPPED_FONT_SCALE).toBe(1.3);
  });

  it('loads the four Geologica files and keeps the old fonts', async () => {
    (useFonts as jest.Mock).mockReturnValue([false, null]);
    await render(<RootLayout />);

    const fontMap = (useFonts as jest.Mock).mock.calls.at(-1)?.[0];
    expect(Object.keys(fontMap)).toEqual(expect.arrayContaining(Object.values(GEOLOGICA)));
    expect(Object.keys(fontMap)).toHaveLength(10);
  });

  it('gives the default context the aphelion tokens', () => {
    expect(JSON.stringify(DEFAULT_THEME_CONTEXT_VALUE.firstLight)).toBe(expectedTokens('aphelion'));
  });

  it('changes the new tokens on theme switch and leaves the old colors as they were', async () => {
    await render(
      <ThemeProvider>
        <Harness />
      </ThemeProvider>,
    );
    expect(rendered('tokens')).toBe(expectedTokens('aphelion'));
    expect(rendered('colors')).toBe(JSON.stringify(LIGHT_THEME_PALETTES.aphelion));

    await fireEvent.press(screen.getByTestId('dark-kepler'));
    expect(rendered('tokens')).toBe(expectedTokens('kepler'));
    expect(rendered('colors')).toBe(JSON.stringify(DARK_THEME_PALETTES.kepler));

    await fireEvent.press(screen.getByTestId('light-lyra'));
    expect(rendered('tokens')).toBe(expectedTokens('lyra'));
    expect(rendered('colors')).toBe(JSON.stringify(LIGHT_THEME_PALETTES.lyra));
  });
});
