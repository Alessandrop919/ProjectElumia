import type {
  BarcodeLookupResponse,
  FoodCandidateResponse,
  NutritionDiaryEntryResponse,
} from '@elumia/api-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { createElement as mockCreateElement, type ReactNode } from 'react';
import { Appearance, Platform, View as mockView } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import BarcodeScannerScreen from '@/app/(app)/nutrition/scanner';
import { useDiaryChanges } from '@/features/nutrition/diary-changes';
import { ScannerView as WebScannerView } from '@/features/nutrition/ScannerView.web';
import { clearCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';

const mockUseIsFocused = jest.fn(() => true);
const mockUseCameraPermissions = jest.fn();

jest.mock('expo-router', () => ({
  useIsFocused: () => mockUseIsFocused(),
  useNavigation: jest.fn(() => ({ getState: () => undefined, getParent: () => undefined })),
  useRouter: jest.fn(),
  useLocalSearchParams: jest.fn(() => ({})),
  useSegments: jest.fn(() => ['(app)', 'nutrition', 'scanner']),
}));

jest.mock('expo-camera', () => ({
  CameraView: (props: Record<string, unknown>) => mockCreateElement(mockView, props),
  useCameraPermissions: () => mockUseCameraPermissions(),
}));

const INITIAL_SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const INVALID_BARCODE_ERROR = 'Scanned code must be an 8, 12, 13, or 14-digit EAN/UPC barcode.';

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
  let mockDismiss: jest.Mock;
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
    mockDismiss = jest.fn();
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

    (useNavigation as jest.Mock).mockReturnValue({
      getState: () => undefined,
      getParent: () => undefined,
    });
    (useRouter as jest.Mock).mockReturnValue({
      push: mockPush,
      replace: mockReplace,
      navigate: jest.fn(),
      back: mockBack,
      dismiss: mockDismiss,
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

  it('renders First Light header without Observatory telemetry and handles back fallback', async () => {
    await render(
      <TestProviders>
        <BarcodeScannerScreen />
      </TestProviders>,
    );

    expect(screen.getByTestId('nutrition-scanner-screen')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Scan barcode' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Back to food lookup' })).toBe(
      screen.getByTestId('scanner-back-button'),
    );
    expect(screen.getByText('Lunch · 2026-12-20')).toBeOnTheScreen();
    expect(screen.queryByTestId('scanner-target-tag')).toBeNull();
    expect(screen.queryByText(/SCN\.01|SCN\.02|LOG\.01|NUTRITION \/\/ BARCODE SCANNER/)).toBeNull();

    await fireEvent.press(screen.getByTestId('scanner-back-button'));
    expect(mockBack).toHaveBeenCalledTimes(1);

    mockCanGoBack.mockReturnValue(false);
    await fireEvent.press(screen.getByTestId('scanner-back-button'));
    expect(mockReplace).toHaveBeenCalledWith('/(app)/nutrition/lookup?date=2026-12-20&slot=lunch');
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

  it('shows Skeleton while checking permission and handles denied permission and camera mount failure', async () => {
    mockUseCameraPermissions.mockReturnValue([null, mockRequestPermission]);

    const { rerender } = await render(
      <TestProviders>
        <BarcodeScannerScreen />
      </TestProviders>,
    );

    expect(screen.queryByTestId('scanner-camera-view')).toBeNull();
    expect(screen.getByTestId('scanner-permission-skeleton')).toBeBusy();

    mockUseCameraPermissions.mockReturnValue([
      { granted: false, canAskAgain: true, status: 'undetermined' },
      mockRequestPermission,
    ]);
    await rerender(
      <TestProviders>
        <BarcodeScannerScreen />
      </TestProviders>,
    );

    expect(screen.queryByTestId('scanner-camera-view')).toBeNull();
    expect(screen.getByTestId('scanner-fallback-message')).toHaveTextContent(
      'Allow camera access to scan EAN/UPC food barcodes, or use one of the options below.',
    );
    expect(screen.getByTestId('scanner-enable-camera-button')).toBeTruthy();
    expect(screen.getByTestId('scanner-manual-toggle-button')).toBeTruthy();
    expect(screen.getByTestId('scanner-search-by-name-button')).toBeTruthy();
    expect(screen.getByTestId('scanner-create-custom-food-button')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('scanner-enable-camera-button'));
    expect(mockRequestPermission).toHaveBeenCalledTimes(1);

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
    expect(screen.getByRole('header', { name: 'Camera unavailable' })).toBeOnTheScreen();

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

  it('deduplicates rapid camera scan triggers, shows Skeleton while loading, and unlocks after cancelling LogFoodSheet', async () => {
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
    expect(screen.getByTestId('scanner-lookup-loading')).toBeOnTheScreen();
    expect(screen.getByTestId('scanner-lookup-skeleton')).toBeBusy();
    expect(screen.getByTestId('scanner-camera-view').props.onBarcodeScanned).toBeUndefined();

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
    expect(screen.queryByTestId('scanner-lookup-loading')).toBeNull();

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

  it('logs a matched scanned food with shared LogFoodSheet and returns to Diary via dismissTo or replace', async () => {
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
    expect(screen.getByTestId('log-food-name')).toHaveTextContent('Greek Yogurt 2%');
    expect(screen.getByText('Open Food Facts · 2026-12-20')).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByTestId('log-food-quantity-input'), '125,5');
    expect(screen.getByTestId('log-food-preview-kcal')).toHaveTextContent('92');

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

    // Also verifies router.back fallback when dismissTo is unavailable (never duplicates diary via replace)
    (useRouter as jest.Mock).mockReturnValue({
      push: mockPush,
      replace: mockReplace,
      navigate: jest.fn(),
      back: mockBack,
      canGoBack: mockCanGoBack,
    });

    await act(async () => {
      screen.getByTestId('scanner-camera-view').props.onBarcodeScanned({
        type: 'ean13',
        data: '4006381333931',
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('log-food-modal')).toBeTruthy();
    });
    await fireEvent.press(screen.getByTestId('log-food-submit-button'));
    await waitFor(() => {
      expect(mockBack).toHaveBeenCalledTimes(1);
    });
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('offers pre-filled Create custom food and Scan again on not-found, and retries LoadError on 503', async () => {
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
      expect(screen.getByTestId('scanner-lookup-error')).toBeOnTheScreen();
    });
    expect(screen.getByText('Open Food Facts is temporarily unavailable.')).toBeOnTheScreen();
    expect(screen.getByTestId('scanner-camera-view').props.onBarcodeScanned).toBeUndefined();

    await fireEvent.press(screen.getByTestId('scanner-lookup-error-retry'));

    await waitFor(() => {
      expect(screen.getByTestId('scanner-not-found-text')).toHaveTextContent(
        'Barcode 00001234 not found',
      );
    });
    expect(screen.getByTestId('scanner-prefill-hint')).toHaveTextContent(
      'Protein Crisp · Elumia Labs',
    );
    expect(screen.getByTestId('scanner-camera-view').props.onBarcodeScanned).toBeUndefined();

    await fireEvent.press(screen.getByTestId('scanner-create-custom-button'));
    expect(mockPush).toHaveBeenCalledTimes(1);
    const pushedHref = String(mockPush.mock.calls[0][0]);
    expect(pushedHref).toContain('/(app)/nutrition/custom-foods/new?');
    const pushedParams = new URLSearchParams(pushedHref.split('?')[1]);
    expect(pushedParams.get('barcode')).toBe('00001234');
    expect(pushedParams.get('name')).toBe('Protein Crisp');
    expect(pushedParams.get('brand')).toBe('Elumia Labs');
    expect(pushedParams.get('return_to')).toBe('/(app)/nutrition/lookup?date=2026-12-20&slot=lunch');

    await fireEvent.press(screen.getByTestId('scanner-scan-again-button'));
    expect(screen.queryByTestId('scanner-not-found-card')).toBeNull();
    expect(typeof screen.getByTestId('scanner-camera-view').props.onBarcodeScanned).toBe(
      'function',
    );
  });

  it('allows resetting lookup error via Scan again', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Network offline'));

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
      expect(screen.getByTestId('scanner-lookup-error')).toBeOnTheScreen();
    });
    expect(screen.getByText('Network offline')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('scanner-lookup-scan-again-button'));
    expect(screen.queryByTestId('scanner-lookup-error')).toBeNull();
    expect(typeof screen.getByTestId('scanner-camera-view').props.onBarcodeScanned).toBe(
      'function',
    );
  });

  it.each([
    ['7 digits', '1234567'],
    ['9 digits', '123456789'],
    ['11 digits', '12345678901'],
    ['15 digits', '123456789012345'],
    ['non-digits', '1234abcd'],
  ])(
    'rejects invalid scanned barcode (%s: %s) without calling API and unpauses on Scan again',
    async (_label, invalidCode) => {
      await render(
        <TestProviders>
          <BarcodeScannerScreen />
        </TestProviders>,
      );

      await act(async () => {
        screen.getByTestId('scanner-camera-view').props.onBarcodeScanned({
          type: 'ean13',
          data: invalidCode,
        });
      });

      expect(captured).toEqual([]);
      expect(screen.getByTestId('scanner-validation-error')).toBeOnTheScreen();
      expect(screen.getByTestId('scanner-validation-error-message')).toHaveTextContent(
        INVALID_BARCODE_ERROR,
      );
      expect(screen.getByTestId('scanner-camera-view').props.onBarcodeScanned).toBeUndefined();

      await fireEvent.press(screen.getByTestId('scanner-validation-scan-again-button'));
      expect(screen.queryByTestId('scanner-validation-error')).toBeNull();
      expect(typeof screen.getByTestId('scanner-camera-view').props.onBarcodeScanned).toBe(
        'function',
      );
    },
  );

  it.each(['12345678', '123456789012', '4006381333931', '12345678901234'])(
    'accepts valid %s barcode boundary for API lookup',
    async (validCode) => {
      mockFetch.mockResolvedValueOnce(
        makeJsonResponse(200, {
          barcode: validCode,
          found: false,
          food: null,
          prefill_name: null,
          prefill_brand: null,
        } satisfies BarcodeLookupResponse),
      );

      await render(
        <TestProviders>
          <BarcodeScannerScreen />
        </TestProviders>,
      );

      await act(async () => {
        screen.getByTestId('scanner-camera-view').props.onBarcodeScanned({
          type: 'ean13',
          data: validCode,
        });
      });

      await waitFor(() => {
        expect(
          captured.some((req) => req.url.includes(`/v1/nutrition/foods/barcode/${validCode}`)),
        ).toBe(true);
      });
      expect(screen.queryByTestId('scanner-validation-error')).toBeNull();
    },
  );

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
      expect(
        captured.some((req) => req.url.includes('/v1/nutrition/foods/barcode/4006381333931')),
      ).toBe(true);
    });
    expect(screen.queryByTestId('scanner-lookup-loading')).toBeNull();
    expect(screen.queryByTestId('scanner-lookup-error')).toBeNull();
    expect(screen.queryByTestId('scanner-not-found-card')).toBeNull();
    expect(screen.queryByTestId('log-food-modal')).toBeNull();
  });

  it('ignores stale lookup responses when a newer lookup is started', async () => {
    let resolveFirst!: (res: Response) => void;
    let resolveSecond!: (res: Response) => void;
    let callIndex = 0;

    mockFetch.mockImplementation(() => {
      callIndex += 1;
      if (callIndex === 1) {
        return new Promise<Response>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return new Promise<Response>((resolve) => {
        resolveSecond = resolve;
      });
    });

    await render(
      <TestProviders>
        <BarcodeScannerScreen />
      </TestProviders>,
    );

    // Open manual panel and queue a second lookup in the same frame before paused/loading locks it
    await fireEvent.press(screen.getByTestId('scanner-manual-toggle-button'));
    await fireEvent.changeText(screen.getByTestId('scanner-manual-input'), '00001234');

    await act(async () => {
      screen.getByTestId('scanner-camera-view').props.onBarcodeScanned({
        type: 'ean13',
        data: '4006381333931',
      });
      fireEvent.press(screen.getByTestId('scanner-manual-submit-button'));
    });

    await waitFor(() => {
      expect(resolveFirst).toBeDefined();
      expect(resolveSecond).toBeDefined();
    });

    // Second request resolves with not-found first
    await act(async () => {
      resolveSecond(
        makeJsonResponse(200, {
          barcode: '00001234',
          found: false,
          food: null,
          prefill_name: null,
          prefill_brand: null,
        } satisfies BarcodeLookupResponse),
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('scanner-not-found-text')).toHaveTextContent(
        'Barcode 00001234 not found',
      );
    });

    // Late first response arrives with a found food; must NOT overwrite the newer state
    await act(async () => {
      resolveFirst(
        makeJsonResponse(200, {
          barcode: '4006381333931',
          found: true,
          food: makeOffCandidate(),
          prefill_name: null,
          prefill_brand: null,
        } satisfies BarcodeLookupResponse),
      );
    });

    expect(screen.queryByTestId('log-food-modal')).toBeNull();
    expect(screen.getByTestId('scanner-not-found-text')).toHaveTextContent(
      'Barcode 00001234 not found',
    );
  });

  it('renders Web manual EAN/UPC panel directly with zero expo-camera dependency', async () => {
    jest.isolateModules(() => {
      jest.doMock('expo-camera', () => {
        throw new Error('expo-camera must not be imported in ScannerView.web.tsx');
      });
      const webMod = jest.requireActual('@/features/nutrition/ScannerView.web') as {
        ScannerView: unknown;
      };
      expect(typeof webMod.ScannerView).toBe('function');
    });

    const onBarcodeDetected = jest.fn();
    const onSearchByName = jest.fn();
    const onCreateCustomFood = jest.fn();

    await render(
      <TestProviders>
        <WebScannerView
          onBarcodeDetected={onBarcodeDetected}
          onSearchByName={onSearchByName}
          onCreateCustomFood={onCreateCustomFood}
        />
      </TestProviders>,
    );

    expect(screen.getByTestId('scanner-web-notice')).toBeOnTheScreen();
    expect(screen.getByTestId('scanner-manual-input')).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByTestId('scanner-manual-input'), '123456789');
    await fireEvent.press(screen.getByTestId('scanner-manual-submit-button'));
    expect(screen.getByTestId('scanner-manual-input-error')).toBeOnTheScreen();
    expect(onBarcodeDetected).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('scanner-manual-input'), '4006381333931');
    await fireEvent.press(screen.getByTestId('scanner-manual-submit-button'));
    expect(onBarcodeDetected).toHaveBeenCalledWith('4006381333931');

    await fireEvent.press(screen.getByTestId('scanner-search-by-name-button'));
    expect(onSearchByName).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('scanner-create-custom-food-button'));
    expect(onCreateCustomFood).toHaveBeenCalledTimes(1);
  });

  describe('return paths after logging a scanned food', () => {
    const setupFoundAndLogMocks = () => {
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
    };

    const scanAndSubmit = async () => {
      await act(async () => {
        screen.getByTestId('scanner-camera-view').props.onBarcodeScanned({
          type: 'ean13',
          data: '4006381333931',
        });
      });
      await waitFor(() => {
        expect(screen.getByTestId('log-food-modal')).toBeTruthy();
      });
      await fireEvent.press(screen.getByTestId('log-food-submit-button'));
    };

    it('pops scanner and lookup via dismiss(2) to return to the meal page and notifies subscribers', async () => {
      const onDiaryChange = jest.fn();
      function Subscriber() {
        useDiaryChanges(onDiaryChange);
        return null;
      }

      setupFoundAndLogMocks();
      (useNavigation as jest.Mock).mockReturnValue({
        getState: () => ({
          index: 3,
          routes: [
            { name: 'index' },
            { name: 'meal', params: { date: '2026-12-20', slot: 'lunch', from: 'home' } },
            { name: 'lookup', params: { date: '2026-12-20', slot: 'lunch' } },
            { name: 'scanner', params: { date: '2026-12-20', slot: 'lunch' } },
          ],
        }),
        getParent: () => undefined,
      });

      await render(
        <TestProviders>
          <Subscriber />
          <BarcodeScannerScreen />
        </TestProviders>,
      );
      await scanAndSubmit();

      await waitFor(() => {
        expect(mockDismiss).toHaveBeenCalledWith(2);
      });
      expect(mockDismissTo).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
      expect(onDiaryChange).toHaveBeenCalledTimes(1);
    });

    it('returns to the meal page via back when QuickLog opened scanner directly from a meal page', async () => {
      const onDiaryChange = jest.fn();
      function Subscriber() {
        useDiaryChanges(onDiaryChange);
        return null;
      }

      setupFoundAndLogMocks();
      (useNavigation as jest.Mock).mockReturnValue({
        getState: () => ({
          index: 2,
          routes: [
            { name: 'index' },
            { name: 'meal', params: { date: '2026-12-20', slot: 'lunch' } },
            { name: 'scanner', params: { date: '2026-12-20', slot: 'lunch' } },
          ],
        }),
        getParent: () => undefined,
      });

      await render(
        <TestProviders>
          <Subscriber />
          <BarcodeScannerScreen />
        </TestProviders>,
      );
      await scanAndSubmit();

      await waitFor(() => {
        expect(mockBack).toHaveBeenCalledTimes(1);
      });
      expect(mockDismissTo).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
      expect(onDiaryChange).toHaveBeenCalledTimes(1);
    });

    it('dismisses scanner and lookup back to diary when started from diary', async () => {
      setupFoundAndLogMocks();
      (useNavigation as jest.Mock).mockReturnValue({
        getState: () => ({
          index: 2,
          routes: [
            { name: 'index' },
            { name: 'lookup', params: { date: '2026-12-20', slot: 'lunch' } },
            { name: 'scanner', params: { date: '2026-12-20', slot: 'lunch' } },
          ],
        }),
        getParent: () => undefined,
      });

      await render(
        <TestProviders>
          <BarcodeScannerScreen />
        </TestProviders>,
      );
      await scanAndSubmit();

      await waitFor(() => {
        expect(mockDismissTo).toHaveBeenCalledWith('/(app)/nutrition?view=diary&date=2026-12-20');
      });
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('opens the logged meal page via router.replace when there is no history', async () => {
      const onDiaryChange = jest.fn();
      function Subscriber() {
        useDiaryChanges(onDiaryChange);
        return null;
      }

      setupFoundAndLogMocks();
      mockCanGoBack.mockReturnValue(false);

      await render(
        <TestProviders>
          <Subscriber />
          <BarcodeScannerScreen />
        </TestProviders>,
      );
      await scanAndSubmit();

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/(app)/nutrition/meal?date=2026-12-20&slot=lunch');
      });
      expect(mockBack).not.toHaveBeenCalled();
      expect(mockDismissTo).not.toHaveBeenCalled();
      expect(onDiaryChange).toHaveBeenCalledTimes(1);
    });

    it('opens the logged meal page via router.replace when scanner was pushed from a direct lookup without origin', async () => {
      setupFoundAndLogMocks();
      (useNavigation as jest.Mock).mockReturnValue({
        getState: () => ({
          index: 1,
          routes: [
            { name: 'lookup', params: { date: '2026-12-20', slot: 'lunch' } },
            { name: 'scanner', params: { date: '2026-12-20', slot: 'lunch' } },
          ],
        }),
        getParent: () => undefined,
      });

      await render(
        <TestProviders>
          <BarcodeScannerScreen />
        </TestProviders>,
      );
      await scanAndSubmit();

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/(app)/nutrition/meal?date=2026-12-20&slot=lunch');
      });
      expect(mockBack).not.toHaveBeenCalled();
      expect(mockDismiss).not.toHaveBeenCalled();
    });

    it('treats nutrition stack index 0 as no history even when router.canGoBack() is true inside Tabs', async () => {
      setupFoundAndLogMocks();
      mockCanGoBack.mockReturnValue(true);
      (useNavigation as jest.Mock).mockReturnValue({
        getState: () => ({
          index: 0,
          routes: [{ name: 'scanner', params: { date: '2026-12-20', slot: 'lunch' } }],
        }),
        getParent: () => undefined,
      });

      await render(
        <TestProviders>
          <BarcodeScannerScreen />
        </TestProviders>,
      );
      await scanAndSubmit();

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/(app)/nutrition/meal?date=2026-12-20&slot=lunch');
      });
      expect(mockBack).not.toHaveBeenCalled();
      expect(mockDismissTo).not.toHaveBeenCalled();
    });

    it('pops multi-hop [index, meal, lookup, lookup, scanner] back to meal via dismiss(3)', async () => {
      const onDiaryChange = jest.fn();
      function Subscriber() {
        useDiaryChanges(onDiaryChange);
        return null;
      }

      setupFoundAndLogMocks();
      (useNavigation as jest.Mock).mockReturnValue({
        getState: () => ({
          index: 4,
          routes: [
            { name: 'index' },
            { name: 'meal', params: { date: '2026-12-20', slot: 'lunch', from: 'home' } },
            { name: 'lookup', params: { date: '2026-12-20', slot: 'lunch' } },
            { name: 'lookup', params: { date: '2026-12-20', slot: 'lunch' } },
            { name: 'scanner', params: { date: '2026-12-20', slot: 'lunch' } },
          ],
        }),
        getParent: () => undefined,
      });

      await render(
        <TestProviders>
          <Subscriber />
          <BarcodeScannerScreen />
        </TestProviders>,
      );
      await scanAndSubmit();

      await waitFor(() => {
        expect(mockDismiss).toHaveBeenCalledWith(3);
      });
      expect(mockDismissTo).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
      expect(onDiaryChange).toHaveBeenCalledTimes(1);
    });
  });
});
