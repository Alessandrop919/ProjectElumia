import { render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { Icon, ICON_PATHS, type IconName } from '@/ui/primitives/Icon';
import { PALETTES } from '@/ui/tokens';

const NAMES = Object.keys(ICON_PATHS) as IconName[];
const INK = PALETTES.aphelion.ink;

const paths = () => screen.container.queryAll((node) => node.type === 'RNSVGPath');
const paint = (color: string) => ({ type: 0, payload: ReactNative.processColor(color) });

describe('Icon', () => {
  beforeEach(() => {
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('offers exactly the approved set', () => {
    expect([...NAMES].sort()).toEqual(
      'back check close down food lift me minus moon next plus scan search sun today'.split(' '),
    );
  });

  it.each(NAMES)('draws %s as one round stroked path in ink', async (name) => {
    await render(
      <ThemeProvider>
        <Icon name={name} />
      </ThemeProvider>,
    );

    expect(paths()).toHaveLength(1);
    expect(paths()[0].props).toMatchObject({
      d: ICON_PATHS[name],
      fill: null,
      stroke: paint(INK),
      strokeWidth: 1.6,
      strokeLinecap: 1,
      strokeLinejoin: 1,
    });
    expect(screen.container.queryAll((node) => node.type === 'RNSVGSvgView')[0].props).toMatchObject(
      { bbWidth: 22, bbHeight: 22, vbWidth: 24, vbHeight: 24 },
    );
  });

  it('takes a color and a size', async () => {
    await render(
      <ThemeProvider>
        <Icon name="plus" color={PALETTES.aphelion.inkSecondary} size={32} />
      </ThemeProvider>,
    );

    expect(paths()[0].props.stroke).toEqual(paint(PALETTES.aphelion.inkSecondary));
    expect(screen.container.queryAll((node) => node.type === 'RNSVGSvgView')[0].props).toMatchObject(
      { bbWidth: 32, bbHeight: 32 },
    );
  });

  it.each([undefined, ''])('is hidden from screen readers with label %j', async (label) => {
    await render(
      <ThemeProvider>
        <Icon name="plus" label={label} />
      </ThemeProvider>,
    );

    expect(screen.queryByRole('image')).toBeNull();
    expect(screen.toJSON()).toMatchObject({
      props: {
        accessible: false,
        // React Native's View turns this into the iOS and Android hiding props.
        'aria-hidden': true,
      },
    });
  });

  it('is an image with its label as name', async () => {
    await render(
      <ThemeProvider>
        <Icon name="search" label="Search food" />
      </ThemeProvider>,
    );

    expect(screen.getByRole('image', { name: 'Search food' })).toBeOnTheScreen();
    expect(screen.toJSON()).toMatchObject({
      props: { accessible: true, 'aria-hidden': false },
    });
  });
});
