export type DiceBearStyle =
  | 'bottts-neutral'
  | 'lorelei'
  | 'pixel-art'
  | 'thumbs'
  | 'shapes'
  | 'identicon';

export interface DiceBearStyleMeta {
  id: DiceBearStyle;
  label: string;
}

export const DICEBEAR_STYLES: readonly DiceBearStyleMeta[] = [
  { id: 'bottts-neutral', label: 'Friendly Robot' },
  { id: 'lorelei', label: 'Portrait' },
  { id: 'pixel-art', label: 'Pixel Art' },
  { id: 'thumbs', label: 'Playful' },
  { id: 'shapes', label: 'Abstract Shapes' },
  { id: 'identicon', label: 'Geometric Grid' },
] as const;

export const STUDIO_DICEBEAR_STYLES: readonly DiceBearStyleMeta[] = [
  { id: 'bottts-neutral', label: 'Friendly Robot' },
  { id: 'shapes', label: 'Abstract Shapes' },
  { id: 'identicon', label: 'Geometric Grid' },
] as const;

export const DEFAULT_DICEBEAR_STYLE: DiceBearStyle = 'bottts-neutral';

const APPROVED_STYLE_SET = new Set<string>(DICEBEAR_STYLES.map((style) => style.id));
const STUDIO_STYLE_SET = new Set<string>(STUDIO_DICEBEAR_STYLES.map((style) => style.id));
const DICEBEAR_PATH_PATTERN = /^\/9\.x\/([a-z0-9-]+)\/png$/;
const DICEBEAR_SEED_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_AVATAR_URL_LENGTH = 200;

export function isDiceBearStyle(value: unknown): value is DiceBearStyle {
  return typeof value === 'string' && APPROVED_STYLE_SET.has(value);
}

export function isStudioDiceBearStyle(value: unknown): value is DiceBearStyle {
  return typeof value === 'string' && STUDIO_STYLE_SET.has(value);
}

export function buildDiceBearAvatarUrl(style: DiceBearStyle, seed: string): string {
  if (!isDiceBearStyle(style)) {
    throw new Error('Avatar style must be an approved DiceBear 9.x style.');
  }
  if (!DICEBEAR_SEED_PATTERN.test(seed)) {
    throw new Error('Avatar seed must be 1 to 64 URL-safe characters.');
  }
  return `https://api.dicebear.com/9.x/${style}/png?seed=${seed}&size=128`;
}

export interface ParsedDiceBearAvatar {
  style: DiceBearStyle;
  seed: string;
}

export function parseDiceBearAvatarUrl(url: string | null | undefined): ParsedDiceBearAvatar | null {
  if (typeof url !== 'string') {
    return null;
  }

  const trimmed = url.trim();
  if (!trimmed || trimmed.length > MAX_AVATAR_URL_LENGTH || trimmed.includes('#')) {
    return null;
  }

  for (let index = 0; index < trimmed.length; index += 1) {
    const code = trimmed.charCodeAt(index);
    if (code < 0x21 || code === 0x7f) {
      return null;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== 'api.dicebear.com' ||
    parsed.port !== '' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.hash !== ''
  ) {
    return null;
  }

  const pathMatch = DICEBEAR_PATH_PATTERN.exec(parsed.pathname);
  if (!pathMatch) {
    return null;
  }

  const style = pathMatch[1];
  if (!isDiceBearStyle(style)) {
    return null;
  }

  const keys = Array.from(new Set(parsed.searchParams.keys()));
  if (keys.some((key) => key !== 'seed' && key !== 'size')) {
    return null;
  }

  const seedValues = parsed.searchParams.getAll('seed');
  if (seedValues.length !== 1 || !DICEBEAR_SEED_PATTERN.test(seedValues[0])) {
    return null;
  }

  const sizeValues = parsed.searchParams.getAll('size');
  if (sizeValues.length > 1 || (sizeValues.length === 1 && sizeValues[0] !== '128')) {
    return null;
  }

  return {
    style,
    seed: seedValues[0],
  };
}

/**
 * Generates an opaque, PII-free 16-character hex seed for DiceBear avatars.
 */
export function generateClientAvatarSeed(): string {
  const bytes = new Uint8Array(8);
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;

  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Extracts Unicode code-point-safe initials for offline avatar fallbacks.
 */
export function extractDisplayInitials(displayName: string | null | undefined): string {
  if (typeof displayName !== 'string') {
    return '?';
  }

  const words = displayName
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);

  if (words.length === 0) {
    return '?';
  }

  if (words.length === 1) {
    const first = Array.from(words[0])[0] ?? '';
    return first ? first.toUpperCase() : '?';
  }

  const first = Array.from(words[0])[0] ?? '';
  const last = Array.from(words[words.length - 1])[0] ?? '';
  const combined = `${first}${last}`.toUpperCase();
  return combined || '?';
}
