import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { UserAvatar } from '@/components/UserAvatar';
import { writeCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { DARK_THEME_PALETTES, LIGHT_THEME_PALETTES } from '@/features/theme/tokens';

import {
  buildDiceBearAvatarUrl,
  DEFAULT_DICEBEAR_STYLE,
  DICEBEAR_STYLES,
  extractDisplayInitials,
  generateClientAvatarSeed,
  isStudioDiceBearStyle,
  parseDiceBearAvatarUrl,
  STUDIO_DICEBEAR_STYLES,
} from '../avatar';

describe('DiceBear avatar helpers', () => {
  it('builds canonical DiceBear 9.x PNG URLs for all approved styles', () => {
    expect(DEFAULT_DICEBEAR_STYLE).toBe('bottts-neutral');
    expect(DICEBEAR_STYLES.map((style) => style.id)).toEqual([
      'bottts-neutral',
      'lorelei',
      'pixel-art',
      'thumbs',
      'shapes',
      'identicon',
    ]);

    expect(STUDIO_DICEBEAR_STYLES.map((style) => style.id)).toEqual([
      'bottts-neutral',
      'shapes',
      'identicon',
    ]);
    expect(isStudioDiceBearStyle('bottts-neutral')).toBe(true);
    expect(isStudioDiceBearStyle('shapes')).toBe(true);
    expect(isStudioDiceBearStyle('identicon')).toBe(true);
    expect(isStudioDiceBearStyle('lorelei')).toBe(false);
    expect(isStudioDiceBearStyle('pixel-art')).toBe(false);
    expect(isStudioDiceBearStyle('thumbs')).toBe(false);

    for (const style of DICEBEAR_STYLES) {
      expect(buildDiceBearAvatarUrl(style.id, 'seed_123')).toBe(
        `https://api.dicebear.com/9.x/${style.id}/png?seed=seed_123&size=128`,
      );
    }

    expect(() => buildDiceBearAvatarUrl('adventurer' as never, 'abc')).toThrow();
    expect(() => buildDiceBearAvatarUrl('bottts-neutral', 'bad seed!')).toThrow();
  });

  it('parses valid DiceBear URLs and rejects unsafe or unapproved URLs', () => {
    expect(
      parseDiceBearAvatarUrl('https://api.dicebear.com/9.x/lorelei/png?seed=abc123&size=128'),
    ).toEqual({ style: 'lorelei', seed: 'abc123' });

    expect(
      parseDiceBearAvatarUrl('https://api.dicebear.com/9.x/pixel-art/png?seed=retro_9'),
    ).toEqual({ style: 'pixel-art', seed: 'retro_9' });

    expect(parseDiceBearAvatarUrl('http://api.dicebear.com/9.x/lorelei/png?seed=abc')).toBeNull();
    expect(parseDiceBearAvatarUrl('https://evil.example.com/9.x/lorelei/png?seed=abc')).toBeNull();
    expect(parseDiceBearAvatarUrl('https://api.dicebear.com/9.x/lorelei/svg?seed=abc')).toBeNull();
    expect(parseDiceBearAvatarUrl('https://api.dicebear.com/8.x/lorelei/png?seed=abc')).toBeNull();
    expect(parseDiceBearAvatarUrl('https://api.dicebear.com/9.x/adventurer/png?seed=abc')).toBeNull();
    expect(
      parseDiceBearAvatarUrl('https://api.dicebear.com/9.x/lorelei/png?seed=abc&size=256'),
    ).toBeNull();
    expect(
      parseDiceBearAvatarUrl('https://api.dicebear.com/9.x/lorelei/png?seed=abc&extra=1'),
    ).toBeNull();
    expect(
      parseDiceBearAvatarUrl('https://api.dicebear.com/9.x/lorelei/png?seed=abc#frag'),
    ).toBeNull();
    expect(parseDiceBearAvatarUrl(null)).toBeNull();
    expect(parseDiceBearAvatarUrl('')).toBeNull();
  });

  it('generates opaque 16-char alphanumeric seeds with crypto and Math.random fallback', () => {
    const seed1 = generateClientAvatarSeed();
    expect(seed1).toMatch(/^[0-9a-f]{16}$/);

    const originalCrypto = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
    try {
      const fallbackSeed = generateClientAvatarSeed();
      expect(fallbackSeed).toMatch(/^[0-9a-f]{16}$/);
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: originalCrypto, configurable: true });
    }
  });

  it('extracts Unicode-safe initials for single, multi-word, and blank display names', () => {
    expect(extractDisplayInitials('Ada Lovelace')).toBe('AL');
    expect(extractDisplayInitials('Ada Augusta Lovelace')).toBe('AL');
    expect(extractDisplayInitials('  ada   lovelace  ')).toBe('AL');
    expect(extractDisplayInitials('Ada')).toBe('A');
    expect(extractDisplayInitials('élise')).toBe('É');
    expect(extractDisplayInitials('😀 Ada')).toBe('😀A');
    expect(extractDisplayInitials('   ')).toBe('?');
    expect(extractDisplayInitials(null)).toBe('?');
  });
});

describe('UserAvatar', () => {
  const VALID_URL = 'https://api.dicebear.com/9.x/bottts-neutral/png?seed=ada1234567890abc&size=128';

  it('shows initials while loading, unmounts initials on onLoad, and renders fallback on onError', async () => {
    await render(
      <UserAvatar avatarUrl={VALID_URL} displayName="Ada Lovelace" size={64} testID="avatar" />,
    );

    const image = screen.getByTestId('avatar-image');
    expect(image.props.cachePolicy).toBe('memory-disk');
    expect(screen.getByTestId('avatar-initials').props.children).toBe('AL');

    await fireEvent(image, 'load');

    expect(screen.queryByTestId('avatar-initials')).toBeNull();
    expect(screen.queryByTestId('avatar-fallback')).toBeNull();

    await fireEvent(screen.getByTestId('avatar-image'), 'error');

    expect(screen.queryByTestId('avatar-image')).toBeNull();
    expect(screen.getByTestId('avatar-fallback').props.children).toBe('AL');
  });

  it('retries loading when avatarUrl changes after an error and handles missing avatarUrl', async () => {
    const view = await render(
      <UserAvatar avatarUrl={null} displayName="Grace Hopper" testID="avatar" />,
    );

    expect(screen.queryByTestId('avatar-image')).toBeNull();
    expect(screen.getByTestId('avatar-fallback').props.children).toBe('GH');

    await view.rerender(
      <UserAvatar avatarUrl={VALID_URL} displayName="Grace Hopper" testID="avatar" />,
    );

    expect(screen.getByTestId('avatar-image')).toBeTruthy();
    expect(screen.getByTestId('avatar-initials').props.children).toBe('GH');

    await fireEvent(screen.getByTestId('avatar-image'), 'load');
    expect(screen.queryByTestId('avatar-initials')).toBeNull();
  });

  it('uses active space theme tokens for fallback initials in light and dark modes', async () => {
    writeCachedAppearance({
      themeMode: 'light',
      darkTheme: 'umbra',
      lightTheme: 'aphelion',
    });
    const lightRender = await render(
      <ThemeProvider>
        <UserAvatar avatarUrl={null} displayName="Ada Lovelace" testID="avatar-light" />
      </ThemeProvider>,
    );
    expect(StyleSheet.flatten(screen.getByTestId('avatar-light-fallback').props.style)).toMatchObject({
      color: LIGHT_THEME_PALETTES.aphelion.inkPrimary,
    });
    await lightRender.unmount();

    writeCachedAppearance({
      themeMode: 'dark',
      darkTheme: 'kepler',
      lightTheme: 'aphelion',
    });
    await render(
      <ThemeProvider>
        <UserAvatar avatarUrl={null} displayName="Ada Lovelace" testID="avatar-dark" />
      </ThemeProvider>,
    );
    expect(StyleSheet.flatten(screen.getByTestId('avatar-dark-fallback').props.style)).toMatchObject({
      color: DARK_THEME_PALETTES.kepler.brandAmber,
    });
  });
});
