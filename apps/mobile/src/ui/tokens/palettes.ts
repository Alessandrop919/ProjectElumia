// First Light color values: DESIGN_SYSTEM.md Sections 2.1, 2.2, and 3. Frozen, do not tune here.
import type {
  DarkThemeId,
  LightThemeId,
  ResolvedColorScheme,
  SpaceThemeId,
} from '@/features/theme/tokens';

export interface Palette {
  scheme: ResolvedColorScheme;
  zenith: string;
  sky: string;
  horizon: string;
  sheet: string;
  raised: string;
  ink: string;
  inkSecondary: string;
  controlBorder: string;
  cta: string;
  onCta: string;
  lit0: string;
  lit1: string;
  lit2: string;
  night0: string;
  night1: string;
  halo: string;
}

export interface Spectrum {
  protein: string;
  carbs: string;
  fat: string;
  effort: string;
  recovery: string;
  danger: string;
  onDanger: string;
  dangerText: string;
}

/** Vertical sky gradient, top to bottom. */
export const SKY_GRADIENT = [
  { color: 'zenith', offset: 0 },
  { color: 'sky', offset: 0.48 },
  { color: 'sky', offset: 0.7 },
  { color: 'horizon', offset: 1 },
] as const satisfies readonly { color: keyof Palette; offset: number }[];

const DARK_PALETTES: Record<DarkThemeId, Palette> = {
  umbra: {
    scheme: 'dark',
    zenith: '#05060A',
    sky: '#0B0D13',
    horizon: '#1C1614',
    sheet: '#12141B',
    raised: '#171A22',
    ink: '#F4F0E6',
    inkSecondary: '#B4B4B8',
    controlBorder: '#85868F',
    cta: '#F7F1E1',
    onCta: '#0B0D13',
    lit0: '#FFFDF6',
    lit1: '#F5ECD8',
    lit2: '#BFAF98',
    night0: '#1B1D26',
    night1: '#0A0B10',
    halo: '#E9D9BC',
  },
  betelgeuse: {
    scheme: 'dark',
    zenith: '#090504',
    sky: '#130B09',
    horizon: '#2E140C',
    sheet: '#1A110F',
    raised: '#211714',
    ink: '#F7EDE7',
    inkSecondary: '#BFB0A9',
    controlBorder: '#928079',
    cta: '#FCEADF',
    onCta: '#130B09',
    lit0: '#FFF8F2',
    lit1: '#F9DCC9',
    lit2: '#C8967A',
    night0: '#2A1A16',
    night1: '#110A08',
    halo: '#F2B092',
  },
  cassiopeia: {
    scheme: 'dark',
    zenith: '#070510',
    sky: '#0E0B1A',
    horizon: '#25142C',
    sheet: '#151122',
    raised: '#1B162B',
    ink: '#F1EDF9',
    inkSecondary: '#B6AFC6',
    controlBorder: '#878099',
    cta: '#F2E9FC',
    onCta: '#0E0B1A',
    lit0: '#FDFAFF',
    lit1: '#EBDDF8',
    lit2: '#AC94C6',
    night0: '#211B33',
    night1: '#0C0916',
    halo: '#D2B6EE',
  },
  europa: {
    scheme: 'dark',
    zenith: '#04080D',
    sky: '#0A1118',
    horizon: '#12242F',
    sheet: '#101922',
    raised: '#15202B',
    ink: '#EEF4F8',
    inkSecondary: '#AAB8C3',
    controlBorder: '#7B8A97',
    cta: '#E6F1F9',
    onCta: '#0A1118',
    lit0: '#FAFDFF',
    lit1: '#DCEAF5',
    lit2: '#8FA8BD',
    night0: '#182632',
    night1: '#080E14',
    halo: '#B5D5EE',
  },
  kepler: {
    scheme: 'dark',
    zenith: '#040806',
    sky: '#0A110E',
    horizon: '#13251A',
    sheet: '#101815',
    raised: '#151F1B',
    ink: '#EDF4EE',
    inkSecondary: '#AABAB0',
    controlBorder: '#7A8B81',
    cta: '#E7F4E6',
    onCta: '#0A110E',
    lit0: '#FBFFF9',
    lit1: '#DFF0DC',
    lit2: '#93AF94',
    night0: '#18261F',
    night1: '#080E0B',
    halo: '#BCE2BE',
  },
};

const LIGHT_PALETTES: Record<LightThemeId, Palette> = {
  aphelion: {
    scheme: 'light',
    zenith: '#A5C5EE',
    sky: '#D3E3F5',
    horizon: '#FBE5D3',
    sheet: '#FCFBFA',
    raised: '#FCFBFA',
    ink: '#0C1A30',
    inkSecondary: '#33435C',
    controlBorder: '#5C6B82',
    cta: '#0C1A30',
    onCta: '#FFFFFF',
    lit0: '#FFFFFF',
    lit1: '#FFFCF6',
    lit2: '#F3E3D2',
    night0: '#A3C1E8',
    night1: '#8FB2DF',
    halo: '#FFFFFF',
  },
  solstice: {
    scheme: 'light',
    zenith: '#E8CF9C',
    sky: '#F4E8CF',
    horizon: '#FBDDC6',
    sheet: '#FDFBF7',
    raised: '#FDFBF7',
    ink: '#231A0C',
    inkSecondary: '#51442D',
    controlBorder: '#75674C',
    cta: '#231A0C',
    onCta: '#FFFFFF',
    lit0: '#FFFFFF',
    lit1: '#FFFBEF',
    lit2: '#F6E2BC',
    night0: '#E3C993',
    night1: '#D5B87C',
    halo: '#FFFFFF',
  },
  lyra: {
    scheme: 'light',
    zenith: '#C8BAEC',
    sky: '#E4DCF6',
    horizon: '#FAE1E4',
    sheet: '#FCFAFD',
    raised: '#FCFAFD',
    ink: '#1B1333',
    inkSecondary: '#463B63',
    controlBorder: '#6A5F87',
    cta: '#1B1333',
    onCta: '#FFFFFF',
    lit0: '#FFFFFF',
    lit1: '#FFFBFD',
    lit2: '#F1DFEE',
    night0: '#C3B4E8',
    night1: '#AF9EDB',
    halo: '#FFFFFF',
  },
  aurora: {
    scheme: 'light',
    zenith: '#9FD6C8',
    sky: '#D0EBE3',
    horizon: '#F2ECCF',
    sheet: '#FAFCFA',
    raised: '#FAFCFA',
    ink: '#0A201C',
    inkSecondary: '#2C4943',
    controlBorder: '#53706A',
    cta: '#0A201C',
    onCta: '#FFFFFF',
    lit0: '#FFFFFF',
    lit1: '#FDFFF8',
    lit2: '#E6EBD0',
    night0: '#9AD1C3',
    night1: '#84C1B1',
    halo: '#FFFFFF',
  },
  ares: {
    scheme: 'light',
    zenith: '#EFBFA5',
    sky: '#F7DDCE',
    horizon: '#FBEBD0',
    sheet: '#FDFAF7',
    raised: '#FDFAF7',
    ink: '#2A140E',
    inkSecondary: '#583B31',
    controlBorder: '#805F53',
    cta: '#2A140E',
    onCta: '#FFFFFF',
    lit0: '#FFFFFF',
    lit1: '#FFFAF2',
    lit2: '#F7DEC4',
    night0: '#EAB79B',
    night1: '#DDA385',
    halo: '#FFFFFF',
  },
};

export const PALETTES: Record<SpaceThemeId, Palette> = { ...DARK_PALETTES, ...LIGHT_PALETTES };

/** One color per meaning, shared by all themes of a scheme. Graphics only, never text. */
export const SPECTRUM: Record<ResolvedColorScheme, Spectrum> = {
  dark: {
    protein: '#9DB8FF',
    carbs: '#FFD98A',
    fat: '#FF9B73',
    effort: '#FF6F7D',
    recovery: '#6FDCC4',
    danger: '#FF6F7D',
    onDanger: '#1A0508',
    dangerText: '#FF97A1',
  },
  light: {
    protein: '#2447B8',
    carbs: '#7A5400',
    fat: '#B03A12',
    effort: '#B3243E',
    recovery: '#0A6B5B',
    danger: '#B3243E',
    onDanger: '#FFFFFF',
    dangerText: '#8C1830',
  },
};
