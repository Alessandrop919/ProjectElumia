// First Light diary day view: US-0032 AC-2, AC-3, AC-10, AC-11; US-0041 AC-1.
import type { NutritionDiaryDayResponse, NutritionMealSlotResponse } from '@elumia/api-client';
import { getNutritionDiaryDay } from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { FoodThumb } from '@/features/nutrition/FoodThumb';
import {
  formatKcal,
  formatKcalValue,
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
import { MealFigure } from '@/ui/figures/MealFigure';
import { Button } from '@/ui/primitives/Button';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { CONTROL_HEIGHT, LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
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

const MAX_SLOT_THUMBS = 3;
const THUMB_SIZE = CONTROL_HEIGHT.sm;
// DESIGN_SYSTEM.md Section 7.1: figures in lists are 24 to 32.
const MEAL_FIGURE_SIZE = 32;

export interface DiaryViewProps {
  initialDate?: string;
  onDateChange?: (nextDate: string) => void;
  /** Change it to reload the day on screen, for example after an applied meal is undone. */
  reloadKey?: number;
  /** Places the two columns, as in `Screen`'s `children` and `side`. Without it they stack. */
  children?: (columns: { main: ReactNode; side: ReactNode }) => ReactNode;
  testID?: string;
  /** Optional overrides so KitScreen can preview the view. `loadDay` must be a stable function. */
  loadDay?: (date: string | undefined) => Promise<DiaryDayResult>;
  onNavigate?: (href: Href) => void;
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

function MealSlotRow({
  slot,
  label,
  onOpen,
  onAddFood,
}: {
  slot: NutritionMealSlotResponse;
  label: string;
  onOpen: () => void;
  onAddFood: () => void;
}) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const id = slot.meal_slot;
  const meal = label.toLowerCase();
  const count = slot.entries.length;
  const visibleEntries = slot.entries.slice(0, MAX_SLOT_THUMBS);
  const overflow = count - visibleEntries.length;
  const kcal = formatKcalValue(slot.subtotal.calories_kcal);
  const countLabel = count === 0 ? 'empty' : `${count} ${count === 1 ? 'food' : 'foods'}`;

  return (
    <View
      testID={`diary-slot-${id}`}
      style={[styles.slotRow, { borderTopColor: derived.line }]}
    >
      <Pressable
        testID={`diary-slot-${id}-open`}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${kcal} kilocalories, ${countLabel}`}
        onPress={onOpen}
        {...focusProps}
        style={({ pressed }) => [
          styles.slotPress,
          pressed && { backgroundColor: derived.pressed },
          focusVisible && focusRing(palette.ink),
        ]}
      >
        <MealFigure testID={`diary-slot-${id}-figure`} meal={id} size={MEAL_FIGURE_SIZE} />
        <View style={styles.slotBody}>
          <View style={styles.slotHeader}>
            <Text style={[TYPE_ROLES.label, { color: palette.ink }]}>{label}</Text>
            <Text
              testID={`diary-slot-${id}-subtotal`}
              style={[TYPE_ROLES.value, styles.figures, { color: palette.ink }]}
            >
              {formatKcal(slot.subtotal.calories_kcal)}
            </Text>
          </View>
          {visibleEntries.length > 0 ? (
            <View testID={`diary-slot-${id}-photos`} style={styles.slotPhotos}>
              {visibleEntries.map((entry, index) => (
                <FoodThumb
                  key={entry.id}
                  testID={`diary-slot-${id}-photo-${index}`}
                  uri={entry.image_url}
                  size={THUMB_SIZE}
                />
              ))}
              {overflow > 0 ? (
                <View
                  testID={`diary-slot-${id}-photos-overflow`}
                  style={[
                    styles.overflowBadge,
                    { backgroundColor: derived.fill, borderColor: derived.line },
                  ]}
                >
                  <Text
                    style={[TYPE_ROLES.caption, styles.figures, { color: palette.inkSecondary }]}
                  >
                    {`+${overflow}`}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      </Pressable>
      <IconButton
        testID={`diary-slot-${id}-add-food`}
        icon="plus"
        label={`Add food to ${meal}`}
        onPress={onAddFood}
      />
    </View>
  );
}

/** The diary of one day: date navigator, planet and macros, and the four meals. */
export function DiaryView({
  initialDate,
  onDateChange,
  reloadKey,
  children,
  testID = 'nutrition-panel-diary',
  loadDay: requestDay = defaultLoadDay,
  onNavigate,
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

    </View>
  );

  const side = day ? (
    <View testID="diary-slots" style={styles.slotList}>
      <Text accessibilityRole="header" style={styles.hidden}>
        Meals
      </Text>
      {MEAL_SLOTS.map(({ id, label }) => {
        const slot = day.slots.find((item) => item.meal_slot === id) ?? emptySlot(id);
        return (
          <MealSlotRow
            key={id}
            slot={slot}
            label={label}
            onOpen={() => navigate(`/(app)/nutrition/meal?date=${day.date}&slot=${id}` as Href)}
            onAddFood={() =>
              navigate(`/(app)/nutrition/lookup?date=${day.date}&slot=${id}` as Href)
            }
          />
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
  slotList: {},
  slotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
    borderTopWidth: LINE_WIDTH,
  },
  slotPress: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADIUS.control,
    ...NO_OUTLINE,
  },
  slotBody: {
    flex: 1,
    gap: SPACING.sm,
  },
  slotHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: SPACING.md,
  },
  slotPhotos: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  overflowBadge: {
    minWidth: THUMB_SIZE,
    height: THUMB_SIZE,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADIUS.control,
    borderWidth: LINE_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
