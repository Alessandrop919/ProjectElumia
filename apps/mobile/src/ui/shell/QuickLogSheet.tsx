// The dock's central action: DESIGN_SYSTEM.md Section 9.1.
import { type Href, router } from 'expo-router';
import { type RefObject, useEffect, useRef } from 'react';

import { getLocalIsoDate, type MealSlot } from '@/features/nutrition/formatting';
import { BottomSheet } from '@/ui/primitives/BottomSheet';
import { Button } from '@/ui/primitives/Button';

export interface QuickLogSheetProps {
  visible: boolean;
  /** The parent must then set `visible` to false. */
  onClose: () => void;
  /** `profiles.timezone`. Missing or unknown: the device's date and time are used. */
  timeZone: string | null | undefined;
  /** Replaces the navigation, for the kit. */
  onNavigate?: (href: Href) => void;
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
  testID,
}: QuickLogSheetProps) {
  const pending = useRef<(() => void) | null>(null);

  // A choice still waiting when the sheet reopens is dropped, or both buttons would stay dead.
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

  const choose = (href: Href) => {
    // A second press while the sheet is closing changes nothing.
    if (!pending.current) {
      pending.current = () => onNavigate(href);
      onClose();
    }
  };

  const logFood = () => {
    // Read at the press: the sheet may have been open across the end of a meal.
    const { date, slot } = quickLogMoment(new Date(), timeZone);
    choose(`/(app)/nutrition/lookup?date=${date}&slot=${slot}` as Href);
  };

  return (
    <BottomSheet testID={testID} visible={visible} label="Quick log" onClose={onClose}>
      <WhenClosed pending={pending} />
      <Button testID={testID && `${testID}-food`} size="lg" label="Log food" onPress={logFood} />
      <Button
        testID={testID && `${testID}-workout`}
        size="lg"
        variant="secondary"
        label="Start workout"
        onPress={() => choose('/(app)/workouts/new' as Href)}
      />
    </BottomSheet>
  );
}
