import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createElement as mockCreateElement, type ReactNode } from 'react';
import { Appearance, View as mockView } from 'react-native';

import type { ScannerViewProps } from '@/features/nutrition/ScannerView';
import { ScannerView as NativeScannerView } from '@/features/nutrition/ScannerView.native';
import { ScannerView as WebScannerView } from '@/features/nutrition/ScannerView.web';
import { clearCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

const mockUseIsFocused = jest.fn(() => true);
const mockUseCameraPermissions = jest.fn();

jest.mock('expo-router', () => ({
  useIsFocused: () => mockUseIsFocused(),
}));

jest.mock('expo-camera', () => ({
  CameraView: (props: Record<string, unknown>) => mockCreateElement(mockView, props),
  useCameraPermissions: () => mockUseCameraPermissions(),
}));

function TestProviders({ children }: { children: ReactNode }) {
  return <ThemeProvider>{children}</ThemeProvider>;
}

const INVALID_BARCODE_MESSAGE = 'Enter an 8, 12, 13, or 14-digit EAN/UPC barcode.';

describe('ScannerView', () => {
  let mockOnBarcodeDetected: jest.Mock;
  let mockOnSearchByName: jest.Mock;
  let mockOnCreateCustomFood: jest.Mock;
  let mockRequestPermission: jest.Mock;

  beforeEach(async () => {
    await clearCachedAppearance();
    jest.clearAllMocks();
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');

    mockOnBarcodeDetected = jest.fn();
    mockOnSearchByName = jest.fn();
    mockOnCreateCustomFood = jest.fn();
    mockRequestPermission = jest.fn(async () => ({
      granted: true,
      canAskAgain: true,
      status: 'granted',
    }));

    mockUseIsFocused.mockReturnValue(true);
    mockUseCameraPermissions.mockReturnValue([
      { granted: true, canAskAgain: true, status: 'granted' },
      mockRequestPermission,
    ]);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function renderNative(overrides: Partial<ScannerViewProps> = {}) {
    return (
      <TestProviders>
        <NativeScannerView
          onBarcodeDetected={mockOnBarcodeDetected}
          onSearchByName={mockOnSearchByName}
          onCreateCustomFood={mockOnCreateCustomFood}
          {...overrides}
        />
      </TestProviders>
    );
  }

  function renderWeb(overrides: Partial<ScannerViewProps> = {}) {
    return (
      <TestProviders>
        <WebScannerView
          onBarcodeDetected={mockOnBarcodeDetected}
          onSearchByName={mockOnSearchByName}
          onCreateCustomFood={mockOnCreateCustomFood}
          {...overrides}
        />
      </TestProviders>
    );
  }

  it('shows a Skeleton loading state while camera permission is null', async () => {
    mockUseCameraPermissions.mockReturnValue([null, mockRequestPermission]);

    await render(renderNative());

    expect(screen.getByTestId('scanner-permission-loading-card')).toBeTruthy();
    const skeletonGroup = screen.getByRole('progressbar', { name: 'Checking camera permission' });
    expect(skeletonGroup).toHaveProp('testID', 'scanner-permission-skeleton');
    expect(skeletonGroup).toBeBusy();
    expect(screen.queryByTestId('scanner-camera-view')).toBeNull();
    expect(screen.queryByTestId('scanner-enable-camera-button')).toBeNull();
    expect(screen.getByTestId('scanner-manual-toggle-button')).toBeTruthy();
    expect(screen.getByTestId('scanner-search-by-name-button')).toBeTruthy();
    expect(screen.getByTestId('scanner-create-custom-food-button')).toBeTruthy();
  });

  it('handles denied permission with Enable camera when askable and hides it when permanently denied', async () => {
    mockUseCameraPermissions.mockReturnValue([
      { granted: false, canAskAgain: true, status: 'undetermined' },
      mockRequestPermission,
    ]);

    const { rerender } = await render(renderNative());

    expect(screen.getByTestId('scanner-fallback-card')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Camera access' })).toBeTruthy();
    expect(screen.getByTestId('scanner-fallback-message')).toHaveTextContent(
      'Allow camera access to scan EAN/UPC food barcodes, or use one of the options below.',
    );

    await fireEvent.press(screen.getByTestId('scanner-enable-camera-button'));
    expect(mockRequestPermission).toHaveBeenCalledTimes(1);

    mockUseCameraPermissions.mockReturnValue([
      { granted: false, canAskAgain: false, status: 'denied' },
      mockRequestPermission,
    ]);
    await rerender(renderNative());

    expect(screen.queryByTestId('scanner-enable-camera-button')).toBeNull();
    expect(screen.getByTestId('scanner-fallback-message')).toHaveTextContent(
      'Camera permission is denied. Enter an EAN/UPC barcode manually, search by name, or create a custom food.',
    );

    await fireEvent.press(screen.getByTestId('scanner-search-by-name-button'));
    expect(mockOnSearchByName).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('scanner-create-custom-food-button'));
    expect(mockOnCreateCustomFood).toHaveBeenCalledTimes(1);
  });

  it('mounts CameraView with EAN/UPC settings, unmounts on blur, and detaches scanner handler when paused', async () => {
    const { rerender } = await render(renderNative({ paused: false }));

    const cameraView = screen.getByTestId('scanner-camera-view');
    expect(cameraView.props.facing).toBe('back');
    expect(cameraView.props.barcodeScannerSettings).toEqual({
      barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'],
    });
    expect(typeof cameraView.props.onBarcodeScanned).toBe('function');

    await rerender(renderNative({ paused: true }));
    expect(screen.getByTestId('scanner-camera-view').props.onBarcodeScanned).toBeUndefined();

    mockUseIsFocused.mockReturnValue(false);
    await rerender(renderNative({ paused: false }));
    expect(screen.queryByTestId('scanner-camera-view')).toBeNull();
    expect(screen.getByTestId('scanner-camera-unmounted')).toBeTruthy();

    mockUseIsFocused.mockReturnValue(true);
    await rerender(renderNative({ paused: false }));
    expect(screen.getByTestId('scanner-camera-view')).toBeTruthy();
  });

  it('deduplicates rapid scans via scanLockRef until paused cycles or focus returns', async () => {
    const { rerender } = await render(renderNative({ paused: false }));

    const cameraView = screen.getByTestId('scanner-camera-view');
    await act(async () => {
      cameraView.props.onBarcodeScanned({ type: 'ean13', data: '   ' });
      cameraView.props.onBarcodeScanned({ type: 'ean13', data: '4006381333931' });
      cameraView.props.onBarcodeScanned({ type: 'ean13', data: '4006381333931' });
      cameraView.props.onBarcodeScanned({ type: 'ean8', data: '00001234' });
    });

    expect(mockOnBarcodeDetected).toHaveBeenCalledTimes(1);
    expect(mockOnBarcodeDetected).toHaveBeenCalledWith('4006381333931');

    // Simulates parent pausing during lookup/sheet then unpausing on dismiss
    await rerender(renderNative({ paused: true }));
    await rerender(renderNative({ paused: false }));

    await act(async () => {
      screen.getByTestId('scanner-camera-view').props.onBarcodeScanned({
        type: 'ean8',
        data: '00001234',
      });
    });

    expect(mockOnBarcodeDetected).toHaveBeenCalledTimes(2);
    expect(mockOnBarcodeDetected).toHaveBeenLastCalledWith('00001234');
  });

  it('falls back to camera unavailable view when CameraView fires onMountError', async () => {
    await render(renderNative());

    const cameraView = screen.getByTestId('scanner-camera-view');
    await fireEvent(cameraView, 'mountError', { message: 'Camera hardware unavailable' });

    expect(screen.queryByTestId('scanner-camera-view')).toBeNull();
    expect(screen.getByTestId('scanner-fallback-card')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Camera unavailable' })).toBeTruthy();
    expect(screen.getByTestId('scanner-fallback-message')).toHaveTextContent(
      'Camera hardware is unavailable on this device. Enter an EAN/UPC barcode manually or search by name.',
    );
    expect(screen.queryByTestId('scanner-enable-camera-button')).toBeNull();
  });

  it.each(['12345678', '123456789012', '4006381333931', '12345678901234'])(
    'native collapsible manual panel accepts valid %s barcode',
    async (code) => {
      await render(renderNative());

      expect(screen.queryByTestId('scanner-manual-panel')).toBeNull();
      await fireEvent.press(screen.getByTestId('scanner-manual-toggle-button'));
      expect(screen.getByTestId('scanner-manual-panel')).toBeTruthy();

      await fireEvent.changeText(screen.getByTestId('scanner-manual-input'), ` ${code} `);
      await fireEvent.press(screen.getByTestId('scanner-manual-submit-button'));

      expect(screen.queryByTestId('scanner-manual-input-error')).toBeNull();
      expect(mockOnBarcodeDetected).toHaveBeenCalledTimes(1);
      expect(mockOnBarcodeDetected).toHaveBeenCalledWith(code);
    },
  );

  it.each([
    ['7 digits', '1234567'],
    ['9 digits', '123456789'],
    ['11 digits', '12345678901'],
    ['15 digits', '123456789012345'],
    ['non-digits', '1234abcd'],
    ['empty', '   '],
  ])('native manual panel rejects %s ("%s")', async (_label, invalidValue) => {
    await render(renderNative());

    await fireEvent.press(screen.getByTestId('scanner-manual-toggle-button'));
    await fireEvent.changeText(screen.getByTestId('scanner-manual-input'), invalidValue);
    await fireEvent.press(screen.getByTestId('scanner-manual-submit-button'));

    expect(screen.getByTestId('scanner-manual-input-error')).toHaveTextContent(
      INVALID_BARCODE_MESSAGE,
    );
    expect(mockOnBarcodeDetected).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('scanner-manual-input'), '4006381333931');
    expect(screen.queryByTestId('scanner-manual-input-error')).toBeNull();
  });

  it('renders Web view without importing expo-camera and handles actions', async () => {
    jest.isolateModules(() => {
      jest.doMock('expo-camera', () => {
        throw new Error('expo-camera must not be imported in ScannerView.web.tsx');
      });
      const webMod = jest.requireActual('@/features/nutrition/ScannerView.web') as {
        ScannerView: unknown;
      };
      expect(typeof webMod.ScannerView).toBe('function');
    });

    await render(renderWeb());

    expect(screen.getByTestId('scanner-web-card')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Enter barcode' })).toBeTruthy();
    expect(screen.getByTestId('scanner-web-notice')).toHaveTextContent(
      'Camera barcode scanning is unavailable on Web. Enter an EAN/UPC barcode below or search by name.',
    );

    await fireEvent.press(screen.getByTestId('scanner-search-by-name-button'));
    expect(mockOnSearchByName).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('scanner-create-custom-food-button'));
    expect(mockOnCreateCustomFood).toHaveBeenCalledTimes(1);
  });

  it.each(['12345678', '123456789012', '4006381333931', '12345678901234'])(
    'web view accepts valid %s barcode',
    async (code) => {
      await render(renderWeb());

      await fireEvent.changeText(screen.getByTestId('scanner-manual-input'), code);
      await fireEvent.press(screen.getByTestId('scanner-manual-submit-button'));

      expect(screen.queryByTestId('scanner-manual-input-error')).toBeNull();
      expect(mockOnBarcodeDetected).toHaveBeenCalledTimes(1);
      expect(mockOnBarcodeDetected).toHaveBeenCalledWith(code);
    },
  );

  it.each([
    ['7 digits', '1234567'],
    ['9 digits', '123456789'],
    ['11 digits', '12345678901'],
    ['15 digits', '123456789012345'],
    ['non-digits', '1234abcd'],
    ['empty', ''],
  ])('web view rejects %s ("%s")', async (_label, invalidValue) => {
    await render(renderWeb());

    await fireEvent.changeText(screen.getByTestId('scanner-manual-input'), invalidValue);
    await fireEvent.press(screen.getByTestId('scanner-manual-submit-button'));

    expect(screen.getByTestId('scanner-manual-input-error')).toHaveTextContent(
      INVALID_BARCODE_MESSAGE,
    );
    expect(mockOnBarcodeDetected).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('scanner-manual-input'), '4006381333931');
    expect(screen.queryByTestId('scanner-manual-input-error')).toBeNull();
  });

  it('blocks manual submit when lookupLoading is true', async () => {
    await render(renderWeb({ lookupLoading: true }));

    const input = screen.getByTestId('scanner-manual-input');
    expect(input).toBeDisabled();
    expect(screen.getByTestId('scanner-manual-submit-button')).toBeBusy();

    await fireEvent(input, 'submitEditing');
    await fireEvent.press(screen.getByTestId('scanner-manual-submit-button'));
    expect(mockOnBarcodeDetected).not.toHaveBeenCalled();
  });
});
