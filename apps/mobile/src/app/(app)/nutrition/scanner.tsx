// First Light barcode scanner screen: US-0032 AC-6, AC-10, AC-11.
import type { BarcodeLookupResponse, FoodCandidateResponse } from '@elumia/api-client';
import { lookupFoodByBarcode } from '@elumia/api-client';
import { type Href, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { notifyDiaryChanged } from '@/features/nutrition/diary-changes';

import {
  firstRouteParam,
  getLocalIsoDate,
  isMealSlot,
  isValidIsoDate,
  MEAL_SLOT_LABELS,
  type MealSlot,
} from '@/features/nutrition/formatting';
import { LogFoodSheet } from '@/features/nutrition/LogFoodSheet';
import { ScannerView } from '@/features/nutrition/ScannerView';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { Button } from '@/ui/primitives/Button';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { Screen } from '@/ui/shell/Screen';
import { LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const BARCODE_RE = /^(?:\d{8}|\d{12}|\d{13}|\d{14})$/;
const INVALID_BARCODE_ERROR = 'Scanned code must be an 8, 12, 13, or 14-digit EAN/UPC barcode.';
const BARCODE_LOOKUP_ERROR = 'Unable to look up barcode. Check your connection and try again.';

function buildNewCustomFoodHref({
  barcode,
  name,
  brand,
  returnTo,
}: {
  barcode?: string;
  name?: string | null;
  brand?: string | null;
  returnTo: string;
}): Href {
  const query = new URLSearchParams();
  if (barcode?.trim()) {
    query.set('barcode', barcode.trim());
  }
  if (name?.trim()) {
    query.set('name', name.trim());
  }
  if (brand?.trim()) {
    query.set('brand', brand.trim());
  }
  query.set('return_to', returnTo);
  return `/(app)/nutrition/custom-foods/new?${query.toString()}` as Href;
}

export default function BarcodeScannerScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const { palette, derived } = useTheme().firstLight;
  const params = useLocalSearchParams<{ date?: string | string[]; slot?: string | string[] }>();

  const rawDate = firstRouteParam(params.date).trim();
  const rawSlot = firstRouteParam(params.slot).trim();
  const targetDate = isValidIsoDate(rawDate) ? rawDate : getLocalIsoDate();
  const targetSlot: MealSlot = isMealSlot(rawSlot) ? rawSlot : 'breakfast';
  const lookupUrl = `/(app)/nutrition/lookup?date=${targetDate}&slot=${targetSlot}`;
  const diaryHref = `/(app)/nutrition?view=diary&date=${targetDate}` as Href;
  const mealHref = `/(app)/nutrition/meal?date=${targetDate}&slot=${targetSlot}` as Href;

  const [lastBarcode, setLastBarcode] = useState<string | null>(null);
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [scanValidationError, setScanValidationError] = useState<string | null>(null);
  const [barcodeLookupError, setBarcodeLookupError] = useState<string | null>(null);
  const [barcodeNotFound, setBarcodeNotFound] = useState<BarcodeLookupResponse | null>(null);
  const [selectedFood, setSelectedFood] = useState<FoodCandidateResponse | null>(null);

  const lookupRequestRef = useRef(0);

  const resetLookupState = () => {
    lookupRequestRef.current += 1;
    setBarcodeLoading(false);
    setScanValidationError(null);
    setBarcodeLookupError(null);
    setBarcodeNotFound(null);
    setSelectedFood(null);
  };

  const resolveBarcode = async (rawCode: string) => {
    const trimmed = rawCode.trim();
    setLastBarcode(trimmed);
    setScanValidationError(null);
    setBarcodeLookupError(null);
    setBarcodeNotFound(null);
    setSelectedFood(null);

    if (!BARCODE_RE.test(trimmed)) {
      setScanValidationError(INVALID_BARCODE_ERROR);
      return;
    }

    const request = ++lookupRequestRef.current;
    setBarcodeLoading(true);

    try {
      const result = await lookupFoodByBarcode({
        client: apiClient,
        path: { barcode: trimmed },
      });

      if (request !== lookupRequestRef.current || result.response?.status === 401) {
        return;
      }

      if (result.data) {
        if (result.data.found && result.data.food) {
          setSelectedFood(result.data.food);
        } else {
          setBarcodeNotFound(result.data);
        }
      } else {
        setBarcodeLookupError(parseApiError(result.error, BARCODE_LOOKUP_ERROR).message);
      }
    } catch (err) {
      if (request === lookupRequestRef.current) {
        setBarcodeLookupError(parseApiError(err, BARCODE_LOOKUP_ERROR).message);
      }
    } finally {
      if (request === lookupRequestRef.current) {
        setBarcodeLoading(false);
      }
    }
  };

  const hasNutritionStackHistory = () => {
    const stack = navigation.getState?.();
    if (stack) {
      return stack.index > 0;
    }
    return typeof router.canGoBack === 'function' ? router.canGoBack() : false;
  };

  const goBack = () => {
    if (hasNutritionStackHistory()) {
      router.back();
    } else {
      router.replace(lookupUrl as Href);
    }
  };

  const returnAfterLog = () => {
    notifyDiaryChanged();
    if (!hasNutritionStackHistory()) {
      router.replace(mealHref);
      return;
    }

    const stack = navigation.getState?.();
    if (stack && stack.index > 0) {
      for (let i = stack.index - 1; i >= 0; i -= 1) {
        const route = stack.routes[i];
        if (route?.name === 'meal') {
          const distance = stack.index - i;
          if (distance === 1) {
            router.back();
          } else if (typeof router.dismiss === 'function') {
            router.dismiss(distance);
          } else if (typeof router.dismissTo === 'function') {
            const routeParams = route.params as { from?: string } | undefined;
            const originMealHref =
              routeParams?.from === 'home' ? `${mealHref}&from=home` : mealHref;
            router.dismissTo(originMealHref as Href);
          } else {
            router.back();
          }
          return;
        }
        if (route?.name === 'index') {
          const distance = stack.index - i;
          if (typeof router.dismissTo === 'function') {
            router.dismissTo(diaryHref);
          } else if (distance > 1 && typeof router.dismiss === 'function') {
            router.dismiss(distance);
          } else {
            router.back();
          }
          return;
        }
      }
      router.replace(mealHref);
      return;
    }

    if (typeof router.dismissTo === 'function') {
      router.dismissTo(diaryHref);
    } else {
      router.back();
    }
  };

  const scannerPaused =
    barcodeLoading ||
    Boolean(selectedFood) ||
    Boolean(barcodeNotFound) ||
    Boolean(barcodeLookupError) ||
    Boolean(scanValidationError);

  return (
    <Screen testID="nutrition-scanner-screen">
      <View style={styles.header}>
        <IconButton
          testID="scanner-back-button"
          icon="back"
          label="Back to food lookup"
          onPress={goBack}
        />
        <View style={styles.titleBlock}>
          <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
            Scan barcode
          </Text>
          <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
            {`${MEAL_SLOT_LABELS[targetSlot]} · ${targetDate}`}
          </Text>
        </View>
      </View>

      <ScannerView
        onBarcodeDetected={(code) => void resolveBarcode(code)}
        paused={scannerPaused}
        lookupLoading={barcodeLoading}
        onSearchByName={goBack}
        onCreateCustomFood={() => router.push(buildNewCustomFoodHref({ returnTo: lookupUrl }))}
      />

      {barcodeLoading ? (
        <View
          testID="scanner-lookup-loading"
          style={[styles.card, { backgroundColor: derived.glass, borderColor: derived.line }]}
        >
          <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
            Looking up barcode
          </Text>
          <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
            {lastBarcode ?? ''}
          </Text>
          <SkeletonGroup
            testID="scanner-lookup-skeleton"
            label={`Looking up barcode ${lastBarcode ?? ''}`}
            style={styles.skeletonGroup}
          >
            <Skeleton width="75%" height={20} />
            <Skeleton width="50%" height={16} />
          </SkeletonGroup>
        </View>
      ) : null}

      {scanValidationError ? (
        <View
          testID="scanner-validation-error"
          style={[styles.card, { backgroundColor: derived.glass, borderColor: derived.line }]}
        >
          <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
            Invalid barcode
          </Text>
          <Text
            testID="scanner-validation-error-message"
            style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}
          >
            {scanValidationError}
          </Text>
          <View style={styles.actions}>
            <Button
              label="Scan again"
              variant="secondary"
              size="md"
              testID="scanner-validation-scan-again-button"
              onPress={resetLookupState}
            />
          </View>
        </View>
      ) : null}

      <LoadError
        testID="scanner-lookup-error"
        message={barcodeLookupError}
        onRetry={() => {
          if (lastBarcode) {
            void resolveBarcode(lastBarcode);
          }
        }}
      />

      {barcodeLookupError ? (
        <View style={styles.actions}>
          <Button
            label="Scan again"
            variant="ghost"
            size="md"
            testID="scanner-lookup-scan-again-button"
            onPress={resetLookupState}
          />
        </View>
      ) : null}

      {barcodeNotFound ? (
        <View
          testID="scanner-not-found-card"
          style={[styles.card, { backgroundColor: derived.glass, borderColor: derived.line }]}
        >
          <Text
            accessibilityRole="header"
            testID="scanner-not-found-text"
            style={[TYPE_ROLES.heading, { color: palette.ink }]}
          >
            {`Barcode ${barcodeNotFound.barcode} not found`}
          </Text>
          {barcodeNotFound.prefill_name || barcodeNotFound.prefill_brand ? (
            <Text
              testID="scanner-prefill-hint"
              style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}
            >
              {[barcodeNotFound.prefill_name, barcodeNotFound.prefill_brand]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Button
              label="Create custom food"
              variant="primary"
              size="md"
              testID="scanner-create-custom-button"
              onPress={() =>
                router.push(
                  buildNewCustomFoodHref({
                    barcode: barcodeNotFound.barcode,
                    name: barcodeNotFound.prefill_name,
                    brand: barcodeNotFound.prefill_brand,
                    returnTo: lookupUrl,
                  }),
                )
              }
            />
            <Button
              label="Scan again"
              variant="secondary"
              size="md"
              testID="scanner-scan-again-button"
              onPress={resetLookupState}
            />
          </View>
        </View>
      ) : null}

      <LogFoodSheet
        visible={Boolean(selectedFood)}
        food={selectedFood}
        entryDate={targetDate}
        initialSlot={targetSlot}
        onClose={() => setSelectedFood(null)}
        onLogged={() => {
          setSelectedFood(null);
          returnAfterLog();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  titleBlock: {
    flex: 1,
    flexShrink: 1,
    gap: SPACING.xs,
  },
  card: {
    gap: SPACING.md,
    padding: SPACING.xl,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.card,
  },
  skeletonGroup: {
    gap: SPACING.sm,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
});
