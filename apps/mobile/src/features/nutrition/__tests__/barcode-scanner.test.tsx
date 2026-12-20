import type {
  BarcodeLookupResponse,
  FoodCandidateResponse,
  NutritionDiaryEntryResponse,
} from '@elumia/api-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { createElement as mockCreateElement, type ReactNode } from 'react';
import { Appearance, Platform, View as mockView } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import BarcodeScannerScreen from '@/app/(app)/nutrition/scanner';
import { BarcodeScannerView as WebBarcodeScannerView } from '@/features/nutrition/BarcodeScannerView.web';
import { clearCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';

const mockUseIsFocused = jest.fn(() => true);
const mockUseCameraPermissions = jest.fn();

jest.mock('expo-router', () => ({
  useIsFocused: () => mockUseIsFocused(),
  useRouter: jest.fn(),
  useLocalSearchParams: jest.fn(() => ({})),
}));

jest.mock('expo-camera', () => ({
  CameraView: (props: Record<string, unknown>) => mockCreateElement(mockView, props),
  useCameraPermissions: () => mockUseCameraPermissions(),
}));

const INITIAL_SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

interface CapturedRequest {
  url: string;
  method: string;
  body: unknown;
}

function makeJsonResponse(status: number, body: unknown): Response {
  const payload = body === undefined ? '' : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'content-type' && body !== undefined ? 'application/json' : null,
    },
    text: async () => payload,
    json: async () => body,
  } as unknown as Response;
}

function makeOffCandidate(overrides: Partial<FoodCandidateResponse> = {}): FoodCandidateResponse {
  return {
    source_type: 'open_food_facts',
    custom_food_id: null,
    off_code: '4006381333931',
    food_name: 'Greek Yogurt 2%',
    brand: 'Fage',
    barcode: '4006381333931',
    calories_kcal_100g: 73,
    protein_g_100g: 9.7,
    carbs_g_100g: 3.6,
    fat_g_100g: 2,
    ...overrides,
  };
}

function makeDiaryEntry(
  overrides: Partial<NutritionDiaryEntryResponse> = {},
): NutritionDiaryEntryResponse {
  return {
    id: 'entry-1',
    entry_date: '2026-12-20',
    meal_slot: 'lunch',
    source_type: 'open_food_facts',
    custom_food_id: null,
    off_code: '4006381333931',
    food_name: 'Greek Yogurt 2%',
    brand: 'Fage',
    barcode: '4006381333931',
    quantity_g: 125.5,
    calories_kcal_100g: 73,
    protein_g_100g: 9.7,
    carbs_g_100g: 3.6,
    fat_g_100g: 2,
    consumed: {
      calories_kcal: 91.6,
      protein_g: 12.2,
      carbs_g: 4.5,
      fat_g: 2.5,
    },
    created_at: '2026-12-20T12:00:00Z',
    updated_at: '2026-12-20T12:00:00Z',
    ...overrides,
  };
}

function TestProviders({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
      <ThemeProvider>{children}</ThemeProvider>
    </SafeAreaProvider>
  );
}

async function readCapturedRequest(
  input: string | Request,
  init?: RequestInit,
): Promise<CapturedRequest> {
  if (typeof input === 'string') {
    const rawBody = typeof init?.body === 'string' ? init.body : undefined;
    return {
      url: input,
      method: (init?.method ?? 'GET').toUpperCase(),
      body: rawBody ? JSON.parse(rawBody) : undefined,
    };
  }

  let body: unknown;
  try {
    const text = await input.clone().text();
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = undefined;
  }

  return {
    url: input.url,
    method: input.method.toUpperCase(),
    body,
  };
}

describe('BarcodeScannerScreen & platform views', () => {
  const originalFetch = globalThis.fetch;
  const originalOS = Platform.OS;
  let mockFetch: jest.Mock;
  let captured: CapturedRequest[];
  let mockPush: jest.Mock;
  let mockReplace: jest.Mock;
  let mockBack: jest.Mock;
  let mockDismissTo: jest.Mock;
  let mockCanGoBack: jest.Mock;
  let mockRequestPermission: jest.Mock;

  beforeEach(async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    await clearCachedAppearance();
    jest.clearAllMocks();
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');

    captured = [];
    mockFetch = jest.fn();
    globalThis.fetch = (async (input: string | Request, init?: RequestInit) => {
      captured.push(await readCapturedRequest(input, init));
      return mockFetch(input, init);
    }) as unknown as typeof fetch;

    mockPush = jest.fn();
    mockReplace = jest.fn();
    mockBack = jest.fn();
    mockDismissTo = jest.fn();
    mockCanGoBack = jest.fn(() => true);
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

    (useRouter as jest.Mock).mockReturnValue({
      push: mockPush,
      replace: mockReplace,
      navigate: jest.fn(),
      back: mockBack,
      dismissTo: mockDismissTo,
      canGoBack: mockCanGoBack,
    });
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      date: '2026-12-20',
      slot: 'lunch',
    });
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: { access_token: 'mock-access-token' } },
      error: null,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('mounts CameraView with EAN/UPC types when focused + permitted and unmounts CameraView on blur', async () => {
    const { rerender } = await render(
      <TestProviders>
        <BarcodeScannerScreen />
      </TestProviders>,
    );

    const cameraView = screen.getByTestId('scanner-camera-view');
    expect(cameraView.props.barcodeScannerSettings).toEqual({
      barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'],
    });

    mockUseIsFocused.mockReturnValue(false);
    await rerender(
      <TestProviders>
        <BarcodeScannerScreen />
      </TestProviders>,
    );

    expect(screen.queryByTestId('scanner-camera-view')).toBeNull();
    expect(screen.getByTestId('scanner-camera-unmounted')).toBeTruthy();
  });

  it('renders Observatory fallback card on denied permission and camera mount failure', async () => {
    mockUseCameraPermissions.mockReturnValue([
      { granted: false, canAskAgain: true, status: 'undetermined' },
      mockRequestPermission,
    ]);

    const { rerender } = await render(
      <TestProviders>
        <BarcodeScannerScreen />
      </TestProviders>,
    );

    expect(screen.queryByTestId('scanner-camera-view')).toBeNull();
    expect(screen.getByTestId('scanner-fallback-card')).toBeTruthy();
    expect(screen.getByTestId('scanner-enable-camera-button')).toBeTruthy();
    expect(screen.getByTestId('scanner-manual-toggle-button')).toBeTruthy();
    expect(screen.getByTestId('scanner-search-by-name-button')).toBeTruthy();
    expect(screen.getByTestId('scanner-create-custom-food-button')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('scanner-enable-camera-button'));
    expect(mockRequestPermission).toHaveBeenCalledTimes(1);

    // Permanently denied hides Enable Camera and keeps manual/search/create fallbacks functional
    mockUseCameraPermissions.mockReturnValue([
      { granted: false, canAskAgain: false, status: 'denied' },
      mockRequestPermission,
    ]);
    await rerender(
      <TestProviders>
        <BarcodeScannerScreen />
      </TestProviders>,
    );

    expect(screen.queryByTestId('scanner-enable-camera-button')).toBeNull();
    await fireEvent.press(screen.getByTestId('scanner-search-by-name-button'));
    expect(mockBack).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('scanner-create-custom-food-button'));
    expect(mockPush).toHaveBeenCalledWith(
      '/(app)/nutrition/custom-foods/new?return_to=%2F%28app%29%2Fnutrition%2Flookup%3Fdate%3D2026-12-20%26slot%3Dlunch',
    );

    // Granted permission whose CameraView reports mount error transitions to unavailable fallback
    mockUseCameraPermissions.mockReturnValue([
      { granted: true, canAskAgain: true, status: 'granted' },
      mockRequestPermission,
    ]);
    await rerender(
      <TestProviders>
        <BarcodeScannerScreen />
      </TestProviders>,
    );

    const cameraView = screen.getByTestId('scanner-camera-view');
    await fireEvent(cameraView, 'mountError', { message: 'Camera hardware unavailable' });

    expect(screen.queryByTestId('scanner-camera-view')).toBeNull();
    expect(screen.getByTestId('scanner-fallback-card-code').props.children).toBe(
      'SCN.01 // CAMERA UNAVAILABLE',
    );

    // Manual EAN/UPC fallback inside native card resolves barcode
    mockFetch.mockResolvedValueOnce(
      makeJsonResponse(200, {
        barcode: '4006381333931',
        found: true,
        food: makeOffCandidate(),
        prefill_name: null,
        prefill_brand: null,
      } satisfies BarcodeLookupResponse),
    );

    await fireEvent.press(screen.getByTestId('scanner-manual-toggle-button'));
    await fireEvent.changeText(screen.getByTestId('scanner-manual-input'), '4006381333931');
    await fireEvent.press(screen.getByTestId('scanner-manual-submit-button'));

    await waitFor(() => {
      expect(screen.getByTestId('log-food-modal')).toBeTruthy();
    });
  });

  it('deduplicates rapid camera scan triggers and unlocks after cancelling the log sheet', async () => {
    let resolveLookup!: (res: Response) => void;
    mockFetch.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveLookup = resolve;
        }),
    );

    await render(
      <TestProviders>
        <BarcodeScannerScreen />
      </TestProviders>,
    );

    const cameraView = screen.getByTestId('scanner-camera-view');
    await act(async () => {
      cameraView.props.onBarcodeScanned({ type: 'ean13', data: '4006381333931' });
      cameraView.props.onBarcodeScanned({ type: 'ean13', data: '4006381333931' });
    });

    await waitFor(() => {
      expect(captured.filter((req) => req.url.includes('/foods/barcode/')).length).toBe(1);
    });

    await act(async () => {
      resolveLookup(
        makeJsonResponse(200, {
          barcode: '4006381333931',
          found: true,
          food: makeOffCandidate(),
          prefill_name: null,
          prefill_brand: null,
        } satisfies BarcodeLookupResponse),
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('log-food-modal')).toBeTruthy();
    });

    // Closing the log modal unlocks scanning for a new scan
    await fireEvent.press(screen.getByTestId('log-food-cancel-button'));
    await waitFor(() => {
      expect(screen.queryByTestId('log-food-modal')).toBeNull();
    });

    mockFetch.mockResolvedValueOnce(
      makeJsonResponse(200, {
        barcode: '00001234',
        found: false,
        food: null,
        prefill_name: null,
        prefill_brand: null,
      } satisfies BarcodeLookupResponse),
    );

    await act(async () => {
      screen.getByTestId('scanner-camera-view').props.onBarcodeScanned({
        type: 'ean8',
        data: '00001234',
      });
    });

    await waitFor(() => {
      expect(captured.filter((req) => req.url.includes('/foods/barcode/')).length).toBe(2);
    });
  });

  it('logs a matched scanned food with localized quantity and dismisses to Diary', async () => {
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/v1/nutrition/foods/barcode/4006381333931')) {
        return makeJsonResponse(200, {
          barcode: '4006381333931',
          found: true,
          food: makeOffCandidate(),
          prefill_name: null,
          prefill_brand: null,
        } satisfies BarcodeLookupResponse);
      }
      if (url.includes('/v1/nutrition/diary/entries')) {
        return makeJsonResponse(201, makeDiaryEntry());
      }
      return makeJsonResponse(404, {});
    });

    await render(
      <TestProviders>
        <BarcodeScannerScreen />
      </TestProviders>,
    );

    await act(async () => {
      screen.getByTestId('scanner-camera-view').props.onBarcodeScanned({
        type: 'ean13',
        data: '4006381333931',
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('log-food-modal')).toBeTruthy();
    });
    expect(screen.getByTestId('log-food-name').props.children).toBe('Greek Yogurt 2%');

    await fireEvent.changeText(screen.getByTestId('log-food-quantity-input'), '125,5');
    expect(screen.getByTestId('log-food-preview-kcal').props.children).toBe('92');

    await fireEvent.press(screen.getByTestId('log-food-submit-button'));

    await waitFor(() => {
      expect(captured.some((req) => req.url.includes('/v1/nutrition/diary/entries'))).toBe(true);
    });

    const postReq = captured.find((req) => req.url.includes('/v1/nutrition/diary/entries'));
    expect(postReq?.body).toEqual({
      entry_date: '2026-12-20',
      meal_slot: 'lunch',
      item: {
        source_type: 'open_food_facts',
        off_code: '4006381333931',
        quantity_g: 125.5,
        snapshot: {
          food_name: 'Greek Yogurt 2%',
          brand: 'Fage',
          barcode: '4006381333931',
          calories_kcal_100g: 73,
          protein_g_100g: 9.7,
          carbs_g_100g: 3.6,
          fat_g_100g: 2,
        },
      },
    });
    expect(mockDismissTo).toHaveBeenCalledWith('/(app)/nutrition?view=diary&date=2026-12-20');
  });

  it('offers pre-filled Create Custom Food when found === false and retryable ErrorBanner on 503', async () => {
    let attempts = 0;
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/v1/nutrition/foods/barcode/00001234')) {
        attempts += 1;
        if (attempts === 1) {
          return makeJsonResponse(503, {
            error: {
              code: 'external_service_unavailable',
              message: 'Open Food Facts is temporarily unavailable.',
            },
          });
        }
        return makeJsonResponse(200, {
          barcode: '00001234',
          found: false,
          food: null,
          prefill_name: 'Protein Crisp',
          prefill_brand: 'Elumia Labs',
        } satisfies BarcodeLookupResponse);
      }
      return makeJsonResponse(404, {});
    });

    await render(
      <TestProviders>
        <BarcodeScannerScreen />
      </TestProviders>,
    );

    await act(async () => {
      screen.getByTestId('scanner-camera-view').props.onBarcodeScanned({
        type: 'ean8',
        data: '00001234',
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('scanner-lookup-error-message').props.children).toBe(
        'Open Food Facts is temporarily unavailable.',
      );
    });

    await fireEvent.press(screen.getByTestId('scanner-lookup-error-retry'));

    await waitFor(() => {
      expect(screen.getByTestId('scanner-not-found-text').props.children).toBe(
        'Barcode 00001234 not found',
      );
    });
    expect(screen.getByTestId('scanner-prefill-hint').props.children).toBe(
      'Protein Crisp · Elumia Labs',
    );

    await fireEvent.press(screen.getByTestId('scanner-create-custom-button'));
    expect(mockPush).toHaveBeenCalledTimes(1);
    const pushedHref = String(mockPush.mock.calls[0][0]);
    expect(pushedHref).toContain('/(app)/nutrition/custom-foods/new?');
    const pushedParams = new URLSearchParams(pushedHref.split('?')[1]);
    expect(pushedParams.get('barcode')).toBe('00001234');
    expect(pushedParams.get('name')).toBe('Protein Crisp');
    expect(pushedParams.get('brand')).toBe('Elumia Labs');
    expect(pushedParams.get('return_to')).toBe('/(app)/nutrition/lookup?date=2026-12-20&slot=lunch');
  });

  it('ignores 401 barcode lookup responses during logout transitions', async () => {
    mockFetch.mockResolvedValueOnce(
      makeJsonResponse(401, {
        error: { code: 'unauthorized', message: 'Unauthorized' },
      }),
    );

    await render(
      <TestProviders>
        <BarcodeScannerScreen />
      </TestProviders>,
    );

    await act(async () => {
      screen.getByTestId('scanner-camera-view').props.onBarcodeScanned({
        type: 'ean13',
        data: '4006381333931',
      });
    });

    await waitFor(() => {
      expect(captured.some((req) => req.url.includes('/v1/nutrition/foods/barcode/4006381333931'))).toBe(
        true,
      );
    });
    expect(screen.queryByTestId('scanner-lookup-error')).toBeNull();
    expect(screen.queryByTestId('scanner-not-found-card')).toBeNull();
  });

  it('renders Web manual EAN/UPC panel directly with zero expo-camera dependency', async () => {
    jest.isolateModules(() => {
      jest.doMock('expo-camera', () => {
        throw new Error('expo-camera must not be imported in BarcodeScannerView.web.tsx');
      });
      const webMod = jest.requireActual('@/features/nutrition/BarcodeScannerView.web') as {
        BarcodeScannerView: unknown;
      };
      expect(typeof webMod.BarcodeScannerView).toBe('function');
    });

    const onBarcodeDetected = jest.fn();
    const onSearchByName = jest.fn();
    const onCreateCustomFood = jest.fn();

    await render(
      <TestProviders>
        <WebBarcodeScannerView
          onBarcodeDetected={onBarcodeDetected}
          onSearchByName={onSearchByName}
          onCreateCustomFood={onCreateCustomFood}
        />
      </TestProviders>,
    );

    expect(screen.getByTestId('scanner-web-card')).toBeTruthy();
    expect(screen.getByTestId('scanner-manual-input')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('scanner-manual-input'), '123456789');
    await fireEvent.press(screen.getByTestId('scanner-manual-submit-button'));
    expect(screen.getByTestId('scanner-manual-input-error')).toBeTruthy();
    expect(onBarcodeDetected).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('scanner-manual-input'), '4006381333931');
    await fireEvent.press(screen.getByTestId('scanner-manual-submit-button'));
    expect(onBarcodeDetected).toHaveBeenCalledWith('4006381333931');

    await fireEvent.press(screen.getByTestId('scanner-search-by-name-button'));
    expect(onSearchByName).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('scanner-create-custom-food-button'));
    expect(onCreateCustomFood).toHaveBeenCalledTimes(1);
  });
});
