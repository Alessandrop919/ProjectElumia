// The dock's central action: DESIGN_SYSTEM.md Section 9.1 and US-0032 AC-13.
import { type Href, router } from 'expo-router';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import {
  formatKcal,
  getLocalIsoDate,
  MEAL_SLOT_LABELS,
  MEAL_SLOTS,
  type MealSlot,
} from '@/features/nutrition/formatting';
import {
  applySavedMealQuick,
  copySlotEntriesToDate,
  loadQuickLogData,
  type QuickLogData,
  type QuickLogResult,
  undoDiaryEntries,
} from '@/features/nutrition/quick-log-actions';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { startLiveWorkout } from '@/features/workouts/live-workout';
import { liveWorkoutStore, useLiveWorkout } from '@/features/workouts/live-workout-store';
import type { UnitSystem } from '@/features/workouts/units';
import { BottomSheet } from '@/ui/primitives/BottomSheet';
import { Button } from '@/ui/primitives/Button';
import { ChipGroup, type ChipOption } from '@/ui/primitives/ChipGroup';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { SegmentedControl, type SegmentOptions } from '@/ui/primitives/SegmentedControl';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { useToast } from '@/ui/primitives/Toast';
import { CONTROL_HEIGHT, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

/** The reads and writes of the sheet. */
export interface QuickLogActions {
  load: typeof loadQuickLogData;
  copy: typeof copySlotEntriesToDate;
  apply: typeof applySavedMealQuick;
  undo: typeof undoDiaryEntries;
  /** Keeps a workout already in progress. */
  startWorkout: (userId: string, unitSystem: UnitSystem) => void;
}

const DEFAULT_ACTIONS: QuickLogActions = {
  load: loadQuickLogData,
  copy: copySlotEntriesToDate,
  apply: applySavedMealQuick,
  undo: undoDiaryEntries,
  startWorkout: (userId, unitSystem) => {
    liveWorkoutStore.start(userId, startLiveWorkout({ unitSystem }, Date.now()));
  },
};

const LOAD_ERROR = 'Unable to load your one-tap meals. Check your connection and try again.';
const UNDO_PARTIAL_ERROR =
  'Some meal entries could not be removed. Check your diary and try again.';
const UNDO_FAILED_ERROR = 'Unable to undo meal entries. Check your connection and try again.';

type Mode = 'food' | 'workout';

const MODES: SegmentOptions<Mode> = [
  { value: 'food', label: 'Food' },
  { value: 'workout', label: 'Workout' },
];

const SLOT_OPTIONS: readonly ChipOption<MealSlot>[] = MEAL_SLOTS.map((slot) => ({
  value: slot.id,
  label: slot.label,
}));

export interface QuickLogSheetProps {
  visible: boolean;
  /** The parent must then set `visible` to false. */
  onClose: () => void;
  /** `profiles.timezone`. Missing or unknown: the device's date and time are used. */
  timeZone: string | null | undefined;
  /** Replaces the navigation, for the kit. */
  onNavigate?: (href: Href) => void;
  /** Replaces the reads and writes, for the kit. Keep the object stable between renders. */
  actions?: QuickLogActions;
  testID?: string;
}

function mealSlotAt(hour: number): MealSlot {
  if (hour >= 5 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 16) return 'lunch';
  if (hour >= 18 && hour < 23) return 'dinner';
  return 'snacks';
}

/** The calendar day and the meal at `now` in `timeZone`. */
export function quickLogMoment(
  now: Date,
  timeZone?: string | null,
): { date: string; slot: MealSlot } {
  if (timeZone) {
    try {
      const format = (options: Intl.DateTimeFormatOptions) =>
        new Intl.DateTimeFormat('en-US', { ...options, timeZone }).format(now);
      const [month, day, year] = format({
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).split('/');
      // Some engines write midnight as 24.
      const hour = Number(format({ hour: 'numeric', hour12: false })) % 24;
      return { date: `${year}-${month}-${day}`, slot: mealSlotAt(hour) };
    } catch {
      // A zone this device does not know.
    }
  }
  return { date: getLocalIsoDate(now), slot: mealSlotAt(now.getHours()) };
}

// `withAnchor` puts the tab's first screen under the route, so Back and the tab stay usable.
const openRoute = (href: Href) => router.navigate(href, { withAnchor: true });

/**
 * `BottomSheet` keeps its content mounted while its modal is on screen, including the closing
 * animation on web and the dismissal on iOS, so the content unmounting means "closed".
 */
function WhenClosed({ pending }: { pending: RefObject<(() => void) | null> }) {
  useEffect(
    () => () => {
      const run = pending.current;
      pending.current = null;
      run?.();
    },
    [pending],
  );
  return null;
}

export function QuickLogSheet({
  visible,
  onClose,
  timeZone,
  onNavigate = openRoute,
  actions = DEFAULT_ACTIONS,
  testID,
}: QuickLogSheetProps) {
  const showToast = useToast();
  const pending = useRef<(() => void) | null>(null);

  // Each opening starts from fresh content, even before the last one has finished closing.
  const [opening, setOpening] = useState({ visible, count: 0 });
  if (visible !== opening.visible) {
    setOpening({ visible, count: visible ? opening.count + 1 : opening.count });
  }

  // A choice still waiting when the sheet reopens is dropped, or the buttons would stay dead.
  useEffect(() => {
    if (visible) pending.current = null;
  }, [visible]);

  // Unmounting the whole component, as on sign-out, opens nothing.
  useEffect(
    () => () => {
      pending.current = null;
    },
    [],
  );

  const choose = (href: Href, prepare?: () => void) => {
    // A second press while the sheet is closing changes nothing.
    if (!pending.current) {
      pending.current = () => {
        prepare?.();
        onNavigate(href);
      };
      onClose();
    }
  };

  const undo = async (entryIds: string[], slot: string) => {
    const { status } = await actions.undo(entryIds);
    if (status === 'unauthorized') return;
    showToast({
      message:
        status === 'success'
          ? `Removed from ${slot}`
          : status === 'partial'
            ? UNDO_PARTIAL_ERROR
            : UNDO_FAILED_ERROR,
    });
  };

  // The write starts at once. The sheet closes first: a toast is drawn below an open sheet.
  const write = async (
    name: string,
    total: number,
    slotId: MealSlot,
    request: () => Promise<QuickLogResult>,
  ) => {
    if (pending.current) return;
    // Holds off every other choice while the sheet is closing.
    pending.current = () => {};
    onClose();
    const { status, entryIds } = await request();
    if (status === 'unauthorized') return;
    const slot = MEAL_SLOT_LABELS[slotId].toLowerCase();
    showToast({
      message:
        status === 'success'
          ? `${name} added to ${slot}`
          : status === 'partial'
            ? `Only ${entryIds.length} of ${total} foods added to ${slot}`
            : `Unable to add ${name}. Check your diary and try again.`,
      action:
        entryIds.length > 0
          ? { label: 'Undo', onPress: () => void undo(entryIds, slot) }
          : undefined,
    });
  };

  return (
    <BottomSheet testID={testID} visible={visible} label="Quick log" onClose={onClose}>
      <WhenClosed pending={pending} />
      <QuickLogContent
        key={opening.count}
        visible={visible}
        timeZone={timeZone}
        actions={actions}
        onChoose={choose}
        onWrite={write}
        testID={testID}
      />
    </BottomSheet>
  );
}

interface QuickLogContentProps {
  visible: boolean;
  timeZone: string | null | undefined;
  actions: QuickLogActions;
  onChoose: (href: Href, prepare?: () => void) => void;
  onWrite: (
    name: string,
    total: number,
    slot: MealSlot,
    request: () => Promise<QuickLogResult>,
  ) => void;
  testID?: string;
}

/** What one opening of the sheet shows. */
function QuickLogContent({
  visible,
  timeZone,
  actions,
  onChoose,
  onWrite,
  testID,
}: QuickLogContentProps) {
  const { palette } = useTheme().firstLight;
  const { me, session } = useAuth();
  const userId = session?.user.id;
  const workoutRunning = useLiveWorkout(userId) !== null;
  const [mode, setMode] = useState<Mode>('food');
  const [slot, setSlot] = useState(() => quickLogMoment(new Date(), timeZone).slot);
  const [data, setData] = useState<QuickLogData | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const loadedDate = useRef('');

  useEffect(() => {
    if (!visible) return;
    let stale = false;
    const date = quickLogMoment(new Date(), timeZone).date;
    void actions.load(date).then((next) => {
      if (stale) return;
      loadedDate.current = date;
      // A retry that fails keeps what had already loaded.
      setData((previous) => ({
        unauthorized: next.unauthorized,
        yesterday: next.yesterday ?? previous?.yesterday ?? null,
        savedMeals: next.savedMeals ?? previous?.savedMeals ?? null,
      }));
      setLoading(false);
    });
    return () => {
      stale = true;
    };
  }, [visible, timeZone, actions, attempt]);

  // Read at the press: the sheet may have been open across midnight.
  const today = () => quickLogMoment(new Date(), timeZone).date;
  const open = (screen: 'lookup' | 'scanner') =>
    onChoose(`/(app)/nutrition/${screen}?date=${today()}&slot=${slot}` as Href);

  const openWorkout = () =>
    onChoose('/(app)/workouts/live' as Href, () => {
      if (userId) actions.startWorkout(userId, me?.profile?.unit_system ?? 'metric');
    });

  const meal = MEAL_SLOT_LABELS[slot].toLowerCase();
  const shown = data && !data.unauthorized ? data : null;
  // Guarded: this sheet is in the app layout, where a bad body must not take down every tab.
  const entries = shown?.yesterday?.slots?.find((item) => item.meal_slot === slot)?.entries ?? [];
  const savedMeals = shown?.savedMeals ?? [];
  const failed = !loading && shown !== null && (!shown.yesterday || !shown.savedMeals);

  return (
    <>
      <SegmentedControl
        testID={testID && `${testID}-mode`}
        label="What to log"
        options={MODES}
        value={mode}
        onChange={setMode}
      />
      {mode === 'workout' ? (
        <Button
          testID={testID && `${testID}-workout`}
          size="lg"
          label={workoutRunning ? 'Return to workout' : 'Start workout'}
          onPress={openWorkout}
        />
      ) : (
        <>
          <ChipGroup
            testID={testID && `${testID}-slot`}
            label="Meal slot"
            options={SLOT_OPTIONS}
            value={slot}
            onChange={setSlot}
          />
          <View style={styles.searchRow}>
            <Button
              testID={testID && `${testID}-food`}
              variant="secondary"
              size="lg"
              label="Search foods"
              accessibilityLabel={`Search foods to add to ${meal}`}
              onPress={() => open('lookup')}
              style={styles.search}
            />
            {/* Web has no camera scanner: the search screen takes a typed barcode. */}
            {Platform.OS !== 'web' ? (
              <IconButton
                testID={testID && `${testID}-scan`}
                icon="scan"
                label={`Scan a barcode to add to ${meal}`}
                onPress={() => open('scanner')}
              />
            ) : null}
          </View>

          {loading && entries.length === 0 && savedMeals.length === 0 ? (
            <SkeletonGroup
              testID={testID && `${testID}-loading`}
              label="Loading one-tap meals"
              style={styles.list}
            >
              <Skeleton height={CONTROL_HEIGHT.md} radius="pill" />
              <Skeleton height={CONTROL_HEIGHT.md} radius="pill" />
            </SkeletonGroup>
          ) : entries.length > 0 || savedMeals.length > 0 ? (
            <View style={styles.list}>
              <Text
                accessibilityRole="header"
                style={[TYPE_ROLES.heading, { color: palette.ink }]}
              >
                One tap
              </Text>
              {entries.length > 0 ? (
                <Button
                  testID={testID && `${testID}-yesterday`}
                  variant="secondary"
                  label={`Same as yesterday's ${meal}`}
                  accessibilityLabel={`Same as yesterday's ${meal}: add to today's ${meal}`}
                  onPress={() => {
                    // Past midnight these are no longer yesterday's: read the new day first.
                    if (today() !== loadedDate.current) {
                      setData(null);
                      setLoading(true);
                      setAttempt((value) => value + 1);
                      return;
                    }
                    onWrite(`Yesterday's ${meal}`, entries.length, slot, () =>
                      actions.copy(entries, today(), slot),
                    );
                  }}
                />
              ) : null}
              {savedMeals.map((saved) => {
                const label = `${saved.name} · ${formatKcal(saved.totals.calories_kcal)}`;
                return (
                  <Button
                    key={saved.id}
                    testID={testID && `${testID}-meal-${saved.id}`}
                    variant="secondary"
                    label={label}
                    accessibilityLabel={`${label}, add to ${meal}`}
                    onPress={() =>
                      onWrite(saved.name, saved.item_count, slot, () =>
                        actions.apply(saved, today(), slot),
                      )
                    }
                  />
                );
              })}
            </View>
          ) : null}

          <LoadError
            testID={testID && `${testID}-error`}
            message={failed ? LOAD_ERROR : null}
            onRetry={() => {
              setLoading(true);
              setAttempt((value) => value + 1);
            }}
          />
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  search: {
    flex: 1,
  },
  list: {
    gap: SPACING.sm,
  },
});
