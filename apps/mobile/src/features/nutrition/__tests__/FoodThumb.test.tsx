import { fireEvent, render, screen } from '@testing-library/react-native';

import { FoodThumb, type FoodThumbProps } from '@/features/nutrition/FoodThumb';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

const PHOTO = 'https://images.openfoodfacts.org/a.jpg';
const OTHER = 'https://images.openfoodfacts.org/b.jpg';
const HIDDEN = { includeHiddenElements: true };

const thumb = (props: Partial<FoodThumbProps> = {}) => (
  <ThemeProvider>
    <FoodThumb testID="f" uri={PHOTO} {...props} />
  </ThemeProvider>
);

const image = () => screen.queryByTestId('f-image', HIDDEN);
const drawing = () => screen.queryByTestId('f-drawing', HIDDEN);
const frame = () => screen.getByTestId('f', HIDDEN);

describe('FoodThumb', () => {
  it('shows the photo, with the drawing only until it has loaded', async () => {
    await render(thumb());

    expect(image()).toHaveProp('source', { uri: PHOTO });
    expect(drawing()).not.toBeNull();
    expect(image()).toHaveStyle({ opacity: 0 });

    await fireEvent(screen.getByTestId('f-image', HIDDEN), 'load');
    expect(drawing()).toBeNull();
    expect(image()).not.toHaveStyle({ opacity: 0 });
  });

  it.each([null, undefined, '', '   '])('shows the drawing for the address %j', async (uri) => {
    await render(thumb({ uri }));

    expect(image()).toBeNull();
    expect(drawing()).not.toBeNull();
    const svg = screen.container.queryAll((node) => node.type === 'RNSVGSvgView');
    expect(svg).toHaveLength(1);
    expect(svg[0].props).toMatchObject({
      bbWidth: Math.round(44 * 0.78),
      vbWidth: 400,
      vbHeight: 320,
    });
  });

  it('shows the drawing when the photo does not load', async () => {
    await render(thumb());

    await fireEvent(screen.getByTestId('f-image', HIDDEN), 'error', { error: 'not found' });
    expect(image()).toBeNull();
    expect(drawing()).not.toBeNull();
    expect(screen.container.queryAll((node) => node.type === 'RNSVGPath').length).toBeGreaterThan(0);
  });

  it('tries again when the address changes after a failure', async () => {
    const { rerender } = await render(thumb());
    await fireEvent(screen.getByTestId('f-image', HIDDEN), 'error', { error: 'not found' });

    await rerender(thumb({ uri: OTHER }));
    expect(image()).toHaveProp('source', { uri: OTHER });
    await fireEvent(screen.getByTestId('f-image', HIDDEN), 'load');
    expect(drawing()).toBeNull();

    await rerender(thumb());
    expect(image()).toHaveProp('source', { uri: PHOTO });
    expect(drawing()).not.toBeNull();
  });

  it('keeps the same frame with and without a photo', async () => {
    const { rerender } = await render(thumb());
    expect(frame()).toHaveStyle({ width: 44, height: 44 });

    await rerender(thumb({ uri: null }));
    expect(frame()).toHaveStyle({ width: 44, height: 44 });

    await rerender(thumb({ size: 64 }));
    expect(frame()).toHaveStyle({ width: 64, height: 64 });
  });

  it('is hidden from screen readers', async () => {
    await render(thumb());

    expect(screen.queryByTestId('f')).toBeNull();
    expect(frame()).toHaveProp('aria-hidden', true);
  });
});
