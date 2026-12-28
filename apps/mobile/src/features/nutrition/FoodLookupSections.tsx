// Pure presentational First Light sections for food search, barcode lookup, Custom Foods, and Open Food Facts: US-0032 AC-5, AC-10, AC-11.
import type {
  BarcodeLookupResponse,
  CustomFoodResponse,
  FoodCandidateResponse,
} from '@elumia/api-client';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { FoodThumb } from '@/features/nutrition/FoodThumb';
import { formatMacroSummary } from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { EmptyState } from '@/ui/primitives/EmptyState';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { TextField } from '@/ui/primitives/TextField';
import {
  CONTROL_HEIGHT,
  LINE_WIDTH,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export const OFF_MIN_QUERY_LENGTH = 2;

export interface FoodLookupSectionsProps {
  searchQuery: string;
  appliedQuery: string;
  onSearchChange: (text: string) => void;
  onSearchSubmit: () => void;
  onScanBarcode?: () => void;
  onNewCustomFood: () => void;

  barcodeOpen: boolean;
  onToggleBarcode: () => void;
  barcodeInput: string;
  onBarcodeInputChange: (text: string) => void;
  barcodeInputError: string | null;
  barcodeLoading: boolean;
  barcodeLookupError: string | null;
  onSubmitBarcode: () => void;
  barcodeNotFound: BarcodeLookupResponse | null;
  onCreateCustomFoodFromBarcode: (notFound: BarcodeLookupResponse) => void;
  onDismissBarcodeNotFound?: () => void;
  onRetryBarcodeNotFound?: () => void;

  customFoods: readonly CustomFoodResponse[];
  customTotal: number | null;
  customHasMore: boolean;
  customLoading: boolean;
  customLoadingMore: boolean;
  customError: string | null;
  onRetryCustomFoods: () => void;
  onLoadMoreCustomFoods: () => void;

  offItems: readonly FoodCandidateResponse[];
  offLoading: boolean;
  offError: string | null;
  offMinQueryLength?: number;
  onRetryOff: () => void;

  onSelectFood: (food: FoodCandidateResponse) => void;
}

/** Converts a user custom food record into a shared food candidate for logging. */
export function customFoodToCandidate(food: CustomFoodResponse): FoodCandidateResponse {
  return {
    source_type: 'custom',
    custom_food_id: food.id,
    off_code: null,
    food_name: food.name,
    brand: food.brand,
    barcode: food.barcode,
    calories_kcal_100g: food.calories_kcal_100g,
    protein_g_100g: food.protein_g_100g,
    carbs_g_100g: food.carbs_g_100g,
    fat_g_100g: food.fat_g_100g,
  };
}

interface CandidateRowProps {
  candidate: FoodCandidateResponse;
  index: number;
  testID: string;
  badgeTestID: string;
  /** First word of the accessible name: what pressing the row does. */
  verb?: string;
  onPress: () => void;
}

export function CandidateRow({
  candidate,
  index,
  testID,
  badgeTestID,
  verb = 'Log',
  onPress,
}: CandidateRowProps) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const sourceLabel = candidate.source_type === 'custom' ? 'Custom' : 'Open Food Facts';
  const per100gSummary = formatMacroSummary({
    calories_kcal: candidate.calories_kcal_100g,
    protein_g: candidate.protein_g_100g,
    carbs_g: candidate.carbs_g_100g,
    fat_g: candidate.fat_g_100g,
  });

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${verb} ${candidate.food_name}, ${sourceLabel}`}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        styles.resultRow,
        index > 0 && { borderTopWidth: LINE_WIDTH, borderTopColor: derived.line },
        pressed && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
      ]}
    >
      <FoodThumb testID={`${testID}-thumb`} uri={candidate.image_url} />
      <View style={styles.resultBody}>
        <View style={styles.resultHeader}>
          <View style={styles.resultIdentity}>
            <Text style={[TYPE_ROLES.label, { color: palette.ink }]}>
              {candidate.food_name}
            </Text>
            {candidate.brand ? (
              <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
                {candidate.brand}
              </Text>
            ) : null}
          </View>
          <View>
            <Text
              testID={badgeTestID}
              style={[TYPE_ROLES.micro, { color: palette.inkSecondary }]}
            >
              {sourceLabel}
            </Text>
            {candidate.source_type === 'open_food_facts' ? (
              <Text style={[TYPE_ROLES.micro, { color: palette.inkSecondary }]}>CC BY-SA</Text>
            ) : null}
          </View>
        </View>
        <Text style={[TYPE_ROLES.caption, styles.figures, { color: palette.inkSecondary }]}>
          {`${per100gSummary} / 100g`}
        </Text>
      </View>
    </Pressable>
  );
}

export function ListSkeleton({ testID, label }: { testID: string; label: string }) {
  return (
    <SkeletonGroup testID={testID} label={label} style={styles.skeletonGroup}>
      {[0, 1, 2].map((row) => (
        <View key={row} style={styles.skeletonRow}>
          <Skeleton width="62%" height={18} radius="pill" />
          <Skeleton width="84%" height={14} radius="pill" />
        </View>
      ))}
    </SkeletonGroup>
  );
}

/**
 * Pure presentational First Light food lookup sections:
 * search/scan + manual barcode lookup, Custom Foods list, and Open Food Facts results.
 */
export function FoodLookupSections({
  searchQuery,
  appliedQuery,
  onSearchChange,
  onSearchSubmit,
  onScanBarcode,
  onNewCustomFood,
  barcodeOpen,
  onToggleBarcode,
  barcodeInput,
  onBarcodeInputChange,
  barcodeInputError,
  barcodeLoading,
  barcodeLookupError,
  onSubmitBarcode,
  barcodeNotFound,
  onCreateCustomFoodFromBarcode,
  onDismissBarcodeNotFound,
  onRetryBarcodeNotFound,
  customFoods,
  customTotal,
  customHasMore,
  customLoading,
  customLoadingMore,
  customError,
  onRetryCustomFoods,
  onLoadMoreCustomFoods,
  offItems,
  offLoading,
  offError,
  offMinQueryLength = OFF_MIN_QUERY_LENGTH,
  onRetryOff,
  onSelectFood,
}: FoodLookupSectionsProps) {
  const { palette, derived } = useTheme().firstLight;
  const trimmedApplied = appliedQuery.trim();
  const offReady = trimmedApplied.length >= offMinQueryLength;
  const prefillHint = barcodeNotFound
    ? [barcodeNotFound.prefill_name, barcodeNotFound.prefill_brand].filter(Boolean).join(' · ')
    : '';

  const offStatus = !offReady
    ? `Min ${offMinQueryLength} chars`
    : offError
      ? 'Unavailable'
      : offLoading
        ? 'Searching'
        : `${offItems.length} ${offItems.length === 1 ? 'result' : 'results'}`;

  return (
    <View style={styles.container}>
      <View testID="lookup-controls-card" style={styles.section}>
        <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
          Search and scan
        </Text>

        <View style={styles.searchRow}>
          <View style={styles.searchFieldWrap}>
            <TextField
              testID="lookup-search-input"
              label="Search foods"
              placeholder={`Search foods (${offMinQueryLength}+ chars for Open Food Facts)...`}
              value={searchQuery}
              onChangeText={onSearchChange}
              clearable
              returnKeyType="search"
              onSubmitEditing={onSearchSubmit}
            />
          </View>
          <View style={styles.searchIconWrap}>
            <IconButton
              testID="lookup-search-submit-button"
              icon="search"
              label="Search foods"
              onPress={onSearchSubmit}
            />
          </View>
        </View>

        <View style={styles.actionRow}>
          {Platform.OS !== 'web' && onScanBarcode ? (
            <Button
              testID="lookup-scan-barcode-button"
              label="Scan barcode"
              variant="secondary"
              size="sm"
              onPress={onScanBarcode}
            />
          ) : null}

          <Button
            testID="lookup-barcode-toggle-button"
            label={barcodeOpen ? 'Hide EAN/UPC' : 'Enter EAN/UPC'}
            variant="secondary"
            size="sm"
            onPress={onToggleBarcode}
          />

          <Button
            testID="lookup-new-custom-food-button"
            label="New custom food"
            variant="ghost"
            size="sm"
            onPress={onNewCustomFood}
          />
        </View>

        {barcodeOpen ? (
          <View
            testID="lookup-barcode-panel"
            style={[styles.barcodePanel, { borderTopColor: derived.line }]}
          >
            <TextField
              testID="lookup-barcode-input"
              label="Barcode (EAN / UPC)"
              keyboardType="number-pad"
              placeholder="e.g. 4006381333931"
              helperText="8, 12, 13, or 14 digits"
              clearable
              value={barcodeInput}
              onChangeText={onBarcodeInputChange}
              error={barcodeInputError}
              returnKeyType="search"
              onSubmitEditing={onSubmitBarcode}
              editable={!barcodeLoading}
            />

            <Button
              testID="lookup-barcode-submit-button"
              label="Lookup barcode"
              size="md"
              loading={barcodeLoading}
              onPress={onSubmitBarcode}
              style={styles.selfStart}
            />

            <LoadError
              testID="lookup-barcode-error"
              message={barcodeLookupError}
              onRetry={onSubmitBarcode}
            />

            {barcodeNotFound && !barcodeNotFound.found ? (
              <View
                testID="lookup-barcode-not-found"
                style={[
                  styles.notFoundPanel,
                  { borderColor: derived.line, backgroundColor: derived.glass },
                ]}
              >
                <View style={styles.notFoundHeader}>
                  <Text
                    testID="lookup-barcode-not-found-text"
                    style={[TYPE_ROLES.label, styles.notFoundTitle, { color: palette.ink }]}
                  >
                    {`Barcode ${barcodeNotFound.barcode} not found`}
                  </Text>
                  {onDismissBarcodeNotFound ? (
                    <IconButton
                      testID="lookup-barcode-dismiss-button"
                      icon="close"
                      label="Dismiss barcode not found"
                      onPress={onDismissBarcodeNotFound}
                    />
                  ) : null}
                </View>

                {prefillHint ? (
                  <Text
                    testID="lookup-barcode-prefill-hint"
                    style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
                  >
                    {prefillHint}
                  </Text>
                ) : null}

                <View style={styles.actionRow}>
                  <Button
                    testID="lookup-barcode-create-custom-button"
                    label="Create custom food"
                    variant="primary"
                    size="sm"
                    onPress={() => onCreateCustomFoodFromBarcode(barcodeNotFound)}
                  />
                  <Button
                    testID="lookup-barcode-retry-button"
                    label="Try again"
                    variant="secondary"
                    size="sm"
                    disabled={barcodeLoading}
                    onPress={onRetryBarcodeNotFound ?? onSubmitBarcode}
                  />
                </View>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      <View testID="lookup-custom-foods-card" style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
            Custom foods
          </Text>
          {customTotal !== null ? (
            <Text
              testID="lookup-custom-count"
              style={[TYPE_ROLES.caption, styles.figures, { color: palette.inkSecondary }]}
            >
              {`${customTotal} ${customTotal === 1 ? 'food' : 'foods'}`}
            </Text>
          ) : null}
        </View>

        <LoadError
          testID="lookup-custom-error"
          message={customError}
          onRetry={onRetryCustomFoods}
        />

        {customLoading && customFoods.length === 0 ? (
          <ListSkeleton testID="lookup-custom-loading" label="Loading custom foods" />
        ) : customFoods.length > 0 ? (
          <View style={[styles.resultsList, { borderColor: derived.line }]}>
            {customFoods.map((food, index) => (
              <CandidateRow
                key={food.id}
                candidate={customFoodToCandidate(food)}
                index={index}
                testID={`lookup-custom-item-${food.id}`}
                badgeTestID={`lookup-custom-item-${food.id}-badge`}
                onPress={() => onSelectFood(customFoodToCandidate(food))}
              />
            ))}
          </View>
        ) : !customError ? (
          <EmptyState
            testID="lookup-custom-empty"
            title={trimmedApplied ? 'No matching custom foods' : 'No custom foods yet'}
            description={
              trimmedApplied
                ? `No custom foods matching "${trimmedApplied}".`
                : 'Create a custom food once to log it anytime.'
            }
            action={{ label: 'Create custom food', onPress: onNewCustomFood }}
          />
        ) : null}

        {customHasMore ? (
          <Button
            testID="lookup-custom-load-more"
            label="Load more custom foods"
            variant="secondary"
            size="sm"
            loading={customLoadingMore}
            onPress={onLoadMoreCustomFoods}
            style={styles.selfStart}
          />
        ) : null}
      </View>

      <View testID="lookup-off-card" style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
            Open Food Facts
          </Text>
          <Text
            testID="lookup-off-status"
            style={[TYPE_ROLES.caption, styles.figures, { color: palette.inkSecondary }]}
          >
            {offStatus}
          </Text>
        </View>

        {!offReady ? (
          <Text
            testID="lookup-off-hint"
            style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
          >
            {`Enter at least ${offMinQueryLength} characters to search Open Food Facts.`}
          </Text>
        ) : (
          <>
            <LoadError testID="lookup-off-error" message={offError} onRetry={onRetryOff} />

            {offLoading ? (
              <ListSkeleton testID="lookup-off-loading" label="Searching Open Food Facts" />
            ) : !offError && offItems.length > 0 ? (
              <View style={[styles.resultsList, { borderColor: derived.line }]}>
                {offItems.map((item, index) => (
                  <CandidateRow
                    key={`${item.off_code ?? index}`}
                    candidate={item}
                    index={index}
                    testID={`lookup-off-item-${item.off_code ?? index}`}
                    badgeTestID={`lookup-off-item-${item.off_code ?? index}-badge`}
                    onPress={() => onSelectFood(item)}
                  />
                ))}
              </View>
            ) : !offError ? (
              <EmptyState
                testID="lookup-off-empty"
                title="No Open Food Facts matches"
                description={`No Open Food Facts matches for "${trimmedApplied}".`}
              />
            ) : null}
          </>
        )}
      </View>
    </View>
  );
}

const SEARCH_ICON_BOTTOM_OFFSET = Math.max(0, (CONTROL_HEIGHT.lg - MIN_TOUCH_TARGET) / 2);

const styles = StyleSheet.create({
  container: {
    gap: SPACING.xxl,
  },
  section: {
    gap: SPACING.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: SPACING.md,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: SPACING.sm,
  },
  searchFieldWrap: {
    flex: 1,
    minWidth: 0,
  },
  searchIconWrap: {
    paddingBottom: SEARCH_ICON_BOTTOM_OFFSET,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  barcodePanel: {
    borderTopWidth: LINE_WIDTH,
    paddingTop: SPACING.md,
    gap: SPACING.md,
  },
  notFoundPanel: {
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  notFoundHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  notFoundTitle: {
    flex: 1,
  },
  resultsList: {
    borderTopWidth: LINE_WIDTH,
    borderBottomWidth: LINE_WIDTH,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    minHeight: MIN_TOUCH_TARGET,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.xs,
    gap: SPACING.md,
    ...NO_OUTLINE,
  },
  resultBody: {
    flex: 1,
    minWidth: 0,
    gap: SPACING.xs,
  },
  // Wraps the source under the name when large text leaves no room beside it.
  resultHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  resultIdentity: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: MIN_TOUCH_TARGET * 3,
    minWidth: 0,
    gap: SPACING.xs,
  },
  figures: {
    fontVariant: ['tabular-nums'],
  },
  skeletonGroup: {
    gap: SPACING.md,
  },
  skeletonRow: {
    gap: SPACING.xs,
    paddingVertical: SPACING.sm,
  },
  selfStart: {
    alignSelf: 'flex-start',
  },
});
