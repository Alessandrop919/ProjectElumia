// First Light diary day view: US-0032 AC-2, AC-3, AC-10, AC-11.
import type {
  NutritionDiaryDayResponse,
  NutritionDiaryEntryResponse,
  NutritionMealSlotResponse,
} from '@elumia/api-client';
import { getNutritionDiaryDay } from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import {
  EditDiaryEntrySheet,
  type EditDiaryEntrySheetProps,
} from '@/features/nutrition/EditDiaryEntrySheet';
import {
  formatKcal,
  formatKcalValue,
  formatMacroGrams,
  formatMacroValue,
  formatQuantityGrams,
  isValidIsoDate,
  MEAL_SLOTS,
  type MealSlot,
  stepIsoDate,
} from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { DayPlanet } from '@/ui/celestial/DayPlanet';
import { targetShare } from '@/ui/celestial/geometry';
import type { MacroKey } from '@/ui/celestial/MacroOrbits';
import { Button } from '@/ui/primitives/Button';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { heroRole, MAX_CAPPED_FONT_SCALE, TYPE_ROLES } from '@/ui/tokens/typography';

const LOAD_ERROR = 'Unable to load nutrition diary. Check your connection and try again.';
const TARGETS_HREF = '/(app)/nutrition/targets' as Href;

const MACROS = [
  { key: 'protein', name: 'Protein', field: 'protein_g' },
  { key: 'carbs', name: 'Carbs', field: 'carbs_g' },
  { key: 'fat', name: 'Fat', field: 'fat_g' },
] as const;

export interface DiaryDayResult {
  data?: NutritionDiaryDayResponse;
  error?: unknown;
  response?: { status?: number };
}

export interface DiaryViewProps {
  initialDate?: string;
  onDateChange?: (nextDate: string) => void;
  onApplyMeal?: (date: string, slot: MealSlot) => void;
  /** Change it to reload the day on screen, for example after an applied meal is undone. */
  reloadKey?: number;
  /** Places the two columns, as in `Screen`'s `children` and `side`. Without it they stack. */
  children?: (columns: { main: ReactNode; side: ReactNode }) => ReactNode;
  testID?: string;
  /** Optional overrides so KitScreen can preview the view. `loadDay` must be a stable function. */
  loadDay?: (date: string | undefined) => Promise<DiaryDayResult>;
  onNavigate?: (href: Href) => void;
  entryRequests?: Pick<EditDiaryEntrySheetProps, 'onSubmit' | 'onDelete' | 'onRestore'>;
}

const defaultLoadDay = (date: string | undefined): Promise<DiaryDayResult> =>
  getNutritionDiaryDay({ client: apiClient, query: date ? { date } : undefined });

function emptySlot(slot: MealSlot): NutritionMealSlotResponse {
  return {
    meal_slot: slot,
    entries: [],
    subtotal: { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
  };
}

const format = (value: number) => value.toLocaleString('en-US');

/** `25 Dec`, with the year when it is not today's year and `Today, ` on today. */
function formatDay(isoDate: string, todayDate: string | undefined): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const month = date.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  const year = isoDate.slice(0, 4);
  const text = `${date.getUTCDate()} ${month}${todayDate && !todayDate.startsWith(year) ? ` ${year}` : ''}`;
  return isoDate === todayDate ? `Today, ${text}` : text;
}

/** Same rule as Home: round first, so eaten, target, and left or over always agree. */
function amountOf(value: number, target: number | undefined) {
  return {
    eaten: Math.round(Math.max(0, value)),
    goal: targetShare(value, target) === null ? null : Math.round(target as number),
  };
}

function MacroCell({
  testID,
  name,
  color,
  eaten,
  goal,
  selected,
  onPress,
  divided,
}: {
  testID: string;
  name: string;
  color: string;
  eaten: number;
  goal: number | null;
  selected: boolean;
  /** Without it the cell is plain text. */
  onPress?: () => void;
  divided: boolean;
}) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const over = goal !== null && eaten > goal ? `, ${format(eaten - goal)} over target` : '';
  const label =
    goal === null
      ? `${name}, ${format(eaten)} grams eaten`
      : `${name}, ${format(eaten)} of ${format(goal)} grams${over}`;
  const cell = [styles.cell, divided && [styles.divided, { borderLeftColor: derived.line }]];
  const content = (
    <>
      <View style={styles.inline}>
        <View style={[styles.dot, { backgroundColor: color }]} />
        <Text style={[TYPE_ROLES.caption, { color: palette.ink }]}>{name}</Text>
      </View>
      <Text style={[TYPE_ROLES.value, styles.figures, { color: palette.ink }]}>
        {format(eaten)}
        <Text style={[TYPE_ROLES.micro, { color: palette.inkSecondary }]}>
          {goal === null ? ' g' : ` / ${format(goal)} g`}
        </Text>
      </Text>
    </>
  );

  if (!onPress) {
    return (
      <View testID={testID} accessible aria-label={label} style={cell}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      // A toggle button on the web; native has no "pressed" state.
      {...(Platform.OS === 'web' ? { 'aria-pressed': selected } : { 'aria-selected': selected })}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        cell,
        pressed && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
      ]}
    >
      {content}
      {selected && (
        <View testID={`${testID}-mark`} style={[styles.mark, { backgroundColor: color }]} />
      )}
    </Pressable>
  );
}

function EntryRow({
  entry,
  onPress,
}: {
  entry: NutritionDiaryEntryResponse;
  onPress: () => void;
}) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const testID = `diary-entry-${entry.id}`;
  const source = entry.source_type === 'custom' ? 'Custom' : 'Open Food Facts';
  const quantity = formatQuantityGrams(entry.quantity_g);
  const { calories_kcal, protein_g, carbs_g, fat_g } = entry.consumed;
  const detail = [TYPE_ROLES.caption, styles.figures, { color: palette.inkSecondary }];

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={[
        `Edit ${entry.food_name}`,
        entry.brand,
        quantity,
        source,
        `${formatKcalValue(calories_kcal)} kilocalories`,
        `protein ${formatMacroValue(protein_g)} grams`,
        `carbs ${formatMacroValue(carbs_g)} grams`,
        `fat ${formatMacroValue(fat_g)} grams`,
      ]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        styles.entry,
        { borderTopColor: derived.line },
        pressed && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
      ]}
    >
      <View style={styles.identity}>
        <Text style={[TYPE_ROLES.body, { color: palette.ink }]}>{entry.food_name}</Text>
        <View style={styles.meta}>
          {entry.brand ? <Text style={detail}>{entry.brand}</Text> : null}
          <Text testID={`${testID}-quantity`} style={detail}>
            {quantity}
          </Text>
          <Text testID={`${testID}-source`} style={detail}>
            {source}
          </Text>
          <Text testID={`${testID}-macros`} style={detail}>
            {`P ${formatMacroGrams(protein_g)} · C ${formatMacroGrams(carbs_g)} · F ${formatMacroGrams(fat_g)}`}
          </Text>
        </View>
      </View>
      <Text testID={`${testID}-kcal`} style={[TYPE_ROLES.value, styles.figures, { color: palette.ink }]}>
        {formatKcal(calories_kcal)}
      </Text>
    </Pressable>
  );
}

/** The diary of one day: date navigator, planet and macros, and the four meals. */
export function DiaryView({
  initialDate,
  onDateChange,
  onApplyMeal,
  reloadKey,
  children,
  testID = 'nutrition-panel-diary',
  loadDay: requestDay = defaultLoadDay,
  onNavigate,
  entryRequests,
}: DiaryViewProps) {
  const router = useRouter();
  const { palette, derived, spectrum } = useTheme().firstLight;
  const { width, fontScale } = useWindowDimensions();

  const validInitialDate = initialDate && isValidIsoDate(initialDate) ? initialDate : undefined;
  const [prevInitialDate, setPrevInitialDate] = useState<string | undefined>(validInitialDate);
  const [dateSelection, setDateSelection] = useState<string | undefined>(undefined);
  if (prevInitialDate !== validInitialDate) {
    setPrevInitialDate(validInitialDate);
    setDateSelection(undefined);
  }
  const requestedDate = dateSelection ?? validInitialDate;

  const [day, setDay] = useState<NutritionDiaryDayResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<NutritionDiaryEntryResponse | null>(null);
  const [selected, setSelected] = useState<MacroKey | null>(null);

  const requestRef = useRef(0);

  const loadDay = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const result = await requestDay(requestedDate);
      if (request !== requestRef.current) {
        return;
      }
      if (result.data) {
        setDay(result.data);
        setError(null);
      } else if (result.response?.status !== 401) {
        setError(parseApiError(result.error, LOAD_ERROR).message);
      }
    } catch (err) {
      if (request === requestRef.current) {
        setError(parseApiError(err, LOAD_ERROR).message);
      }
    } finally {
      if (request === requestRef.current) {
        setLoading(false);
      }
    }
  }, [requestedDate, requestDay]);

  // Undo can run long after it was offered: it must load the date chosen by then.
  const loadDayRef = useRef(loadDay);
  useEffect(() => {
    loadDayRef.current = loadDay;
  }, [loadDay]);
  const reload = useCallback(() => void loadDayRef.current(), []);

  const seenReloadKey = useRef(reloadKey);
  useEffect(() => {
    if (seenReloadKey.current !== reloadKey) {
      seenReloadKey.current = reloadKey;
      reload();
    }
  }, [reloadKey, reload]);

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(loadDay);
    }, [loadDay]),
  );

  const retryLoad = () => {
    setError(null);
    setLoading(true);
    void loadDay();
  };

  const selectDate = (nextDate: string) => {
    setError(null);
    setLoading(true);
    setDateSelection(nextDate);
    onDateChange?.(nextDate);
  };

  const navigate = (href: Href) => (onNavigate ? onNavigate(href) : router.push(href));

  const applyMeal = (date: string, slot: MealSlot) => {
    if (onApplyMeal) {
      onApplyMeal(date, slot);
    } else {
      router.setParams({ view: 'meals', apply_date: date, apply_slot: slot });
    }
  };

  const activeDate = requestedDate ?? day?.date;
  const shownDate = day?.date ?? requestedDate;

  const targets = day?.targets_configured ? day.targets : null;
  const calories = day
    ? amountOf(day.consumed.calories_kcal, targets?.calories_kcal)
    : { eaten: 0, goal: null };
  const macros = MACROS.map((macro) => ({
    ...macro,
    value: day?.consumed[macro.field] ?? 0,
    target: targets?.[macro.field],
    ...amountOf(day?.consumed[macro.field] ?? 0, targets?.[macro.field]),
  }));
  const [protein, carbs, fat] = macros;
  // Without targets there is nothing to select.
  const chosen = targets ? macros.find(({ key }) => key === selected) : undefined;
  const { eaten, goal } = chosen ?? calories;
  const unit = chosen ? `g ${chosen.name.toLowerCase()}` : 'kcal';
  const caption = `${unit} ${goal === null ? 'eaten' : eaten > goal ? 'over' : 'left'}`;
  const detail =
    goal === null ? null : `${format(eaten)} of ${format(goal)} ${chosen ? 'g' : 'eaten'}`;

  const main = (
    <View testID={testID} style={styles.column}>
      <View testID="diary-date-navigator">
        <View style={styles.dateRow}>
          <IconButton
            testID="diary-prev-date-button"
            icon="back"
            label="Previous day"
            disabled={!activeDate}
            onPress={() => activeDate && selectDate(stepIsoDate(activeDate, -1))}
          />
          <Text
            testID="diary-date-label"
            aria-live="polite"
            style={[TYPE_ROLES.heading, styles.dateLabel, { color: palette.ink }]}
          >
            {shownDate ? formatDay(shownDate, day?.today_date) : '—'}
          </Text>
          <IconButton
            testID="diary-next-date-button"
            icon="next"
            label="Next day"
            disabled={!activeDate}
            onPress={() => activeDate && selectDate(stepIsoDate(activeDate, 1))}
          />
        </View>
        {day && day.date !== day.today_date ? (
          <Button
            testID="diary-jump-today-button"
            variant="ghost"
            size="sm"
            label="Jump to today"
            onPress={() => selectDate(day.today_date)}
            style={styles.jump}
          />
        ) : null}
      </View>

      <LoadError testID="diary-error" message={error} onRetry={retryLoad} />

      {day ? (
        <View testID="diary-intake" style={styles.column}>
          {/* The layout shows no title; screen readers still get the heading. */}
          <Text accessibilityRole="header" style={styles.hidden}>
            Calories and macros
          </Text>
          <DayPlanet
            // A new day is not taken for reaching the target.
            key={day.date}
            testID="diary-day-planet"
            calories={day.consumed.calories_kcal}
            target={targets?.calories_kcal}
            macros={
              targets
                ? { values: { protein, carbs, fat }, selected, onSelect: setSelected }
                : undefined
            }
          />
          <View style={styles.hero}>
            <Text
              testID="diary-intake-kcal"
              maxFontSizeMultiplier={MAX_CAPPED_FONT_SCALE}
              style={[heroRole(width), { color: palette.ink }]}
            >
              {format(goal === null ? eaten : Math.abs(goal - eaten))}
            </Text>
            <View style={[styles.reading, { flexBasis: READING_WIDTH * fontScale }]}>
              <Text testID="diary-intake-caption" style={[TYPE_ROLES.label, { color: palette.ink }]}>
                {caption}
              </Text>
              {detail && (
                <Text
                  testID="diary-intake-detail"
                  style={[TYPE_ROLES.caption, styles.figures, { color: palette.inkSecondary }]}
                >
                  {detail}
                </Text>
              )}
            </View>
          </View>
          <View
            role="group"
            aria-label="Macros"
            style={[styles.macroRow, { borderColor: derived.line }]}
          >
            {macros.map(({ key, name, eaten: grams, goal: gramGoal }, index) => (
              <MacroCell
                key={key}
                testID={`diary-intake-${key}`}
                name={name}
                color={spectrum[key]}
                eaten={grams}
                goal={gramGoal}
                selected={chosen?.key === key}
                onPress={targets ? () => setSelected(selected === key ? null : key) : undefined}
                divided={index > 0}
              />
            ))}
          </View>
          {!targets && (
            <Button
              testID="diary-configure-targets-button"
              label="Set targets"
              onPress={() => navigate(TARGETS_HREF)}
            />
          )}
        </View>
      ) : loading ? (
        <SkeletonGroup testID="diary-loading" label="Loading diary" style={styles.skeleton}>
          <Skeleton width={176} height={176} radius="pill" />
          <Skeleton width="60%" height={78} />
          <Skeleton height={64} />
          <Skeleton height={120} />
        </SkeletonGroup>
      ) : null}

      <EditDiaryEntrySheet
        {...entryRequests}
        visible={Boolean(editingEntry)}
        entry={editingEntry}
        onClose={() => setEditingEntry(null)}
        onSaved={() => {
          setEditingEntry(null);
          reload();
        }}
        onDeleted={reload}
        onRestored={reload}
      />
    </View>
  );

  const side = day ? (
    <View testID="diary-slots" style={styles.column}>
      {MEAL_SLOTS.map(({ id, label }) => {
        const slot = day.slots.find((item) => item.meal_slot === id) ?? emptySlot(id);
        const meal = label.toLowerCase();

        return (
          <View key={id} testID={`diary-slot-${id}`} style={styles.slot}>
            <View style={styles.slotHeader}>
              <Text
                accessibilityRole="header"
                style={[TYPE_ROLES.heading, styles.slotTitle, { color: palette.ink }]}
              >
                {label}
              </Text>
              <Text
                testID={`diary-slot-${id}-subtotal`}
                style={[TYPE_ROLES.value, styles.figures, { color: palette.ink }]}
              >
                {formatKcal(slot.subtotal.calories_kcal)}
              </Text>
              <IconButton
                testID={`diary-slot-${id}-add-food`}
                icon="plus"
                label={`Add food to ${meal}`}
                onPress={() =>
                  navigate(`/(app)/nutrition/lookup?date=${day.date}&slot=${id}` as Href)
                }
              />
            </View>
            {slot.entries.length === 0 ? (
              <Text
                testID={`diary-slot-${id}-empty`}
                style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
              >
                {`No foods logged in ${meal}.`}
              </Text>
            ) : (
              slot.entries.map((entry) => (
                <EntryRow key={entry.id} entry={entry} onPress={() => setEditingEntry(entry)} />
              ))
            )}
            <View style={styles.slotActions}>
              <Button
                testID={`diary-slot-${id}-apply-meal`}
                variant="secondary"
                size="sm"
                label="Apply meal"
                accessibilityLabel={`Apply meal to ${meal}`}
                onPress={() => applyMeal(day.date, id)}
              />
              {slot.entries.length > 0 ? (
                <Button
                  testID={`diary-slot-${id}-save-meal`}
                  variant="ghost"
                  size="sm"
                  icon="food"
                  label="Save as meal"
                  accessibilityLabel={`Save as meal from ${meal}`}
                  onPress={() =>
                    navigate(
                      `/(app)/nutrition/saved-meals/new?from_date=${day.date}&from_slot=${id}` as Href,
                    )
                  }
                />
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  ) : null;

  return children ? (
    children({ main, side })
  ) : (
    <View style={styles.column}>
      {main}
      {side}
    </View>
  );
}

// The room the reading needs beside the number; with less, or with large text, it goes under.
const READING_WIDTH = 96;
const DOT_SIZE = 9;
const MARK_HEIGHT = 2;
// The room a food name needs beside its calories; with less, the calories go under.
const ENTRY_WIDTH = 180;

const styles = StyleSheet.create({
  column: {
    gap: SPACING.lg,
  },
  hidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
  },
  figures: {
    fontVariant: ['tabular-nums'],
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  dateLabel: {
    flex: 1,
    textAlign: 'center',
  },
  jump: {
    alignSelf: 'center',
  },
  hero: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    columnGap: SPACING.lg,
  },
  reading: {
    flexGrow: 1,
    flexShrink: 1,
    paddingBottom: SPACING.sm,
  },
  macroRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderTopWidth: LINE_WIDTH,
    borderBottomWidth: LINE_WIDTH,
  },
  cell: {
    flexGrow: 1,
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    padding: SPACING.md,
    gap: SPACING.xs,
    ...NO_OUTLINE,
  },
  divided: {
    borderLeftWidth: LINE_WIDTH,
  },
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: RADIUS.pill,
  },
  mark: {
    position: 'absolute',
    left: SPACING.md,
    right: SPACING.md,
    bottom: 0,
    height: MARK_HEIGHT,
  },
  skeleton: {
    alignItems: 'center',
    gap: SPACING.lg,
  },
  slot: {
    gap: SPACING.sm,
  },
  slotHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.md,
  },
  slotTitle: {
    flexGrow: 1,
  },
  entry: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: MIN_TOUCH_TARGET,
    paddingVertical: SPACING.sm,
    borderTopWidth: LINE_WIDTH,
    ...NO_OUTLINE,
  },
  identity: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: ENTRY_WIDTH,
    gap: SPACING.xs,
  },
  meta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: SPACING.sm,
  },
  slotActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
});
