import { render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { starPath } from '@/ui/celestial/geometry';
import { Logo, type LogoProps } from '@/ui/primitives/Logo';
import { PALETTES } from '@/ui/tokens';
import { GEOLOGICA } from '@/ui/tokens/typography';

const INK = PALETTES.aphelion.ink;

const renderLogo = (props: LogoProps = {}) =>
  render(
    <ThemeProvider>
      <Logo {...props} />
    </ThemeProvider>,
  );

const svg = () => screen.container.queryAll((node) => node.type === 'RNSVGSvgView')[0];

describe('Logo', () => {
  beforeEach(() => {
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is one image named Elumia, with a star and the wordmark in ink', async () => {
    await renderLogo();

    expect(screen.getByRole('image', { name: 'Elumia' })).toBe(screen.getByTestId('elumia-logo'));
    expect(screen.getByTestId('elumia-logo-star', { includeHiddenElements: true }).props).toMatchObject(
      { d: starPath(15, 0.14), fill: { type: 0, payload: ReactNative.processColor(INK) } },
    );
    expect(svg().props).toMatchObject({ bbWidth: 26, bbHeight: 26, vbWidth: 32, vbHeight: 32 });
    expect(screen.getByText('Elumia')).toHaveStyle({ color: INK, fontFamily: GEOLOGICA.medium });
  });

  it('keeps its name without the wordmark', async () => {
    await renderLogo({ showWordmark: false });

    expect(screen.getByRole('image', { name: 'Elumia' })).toBeOnTheScreen();
    expect(screen.queryByText('Elumia')).toBeNull();
  });

  it('takes a size and a testID', async () => {
    await renderLogo({ size: 48, testID: 'header-logo' });

    expect(screen.getByTestId('header-logo')).toBeOnTheScreen();
    expect(screen.getByTestId('header-logo-wordmark')).toBeOnTheScreen();
    expect(screen.queryByTestId('elumia-logo')).toBeNull();
    expect(svg().props).toMatchObject({ bbWidth: 48, bbHeight: 48 });
  });
});
