// Bottom sheet with a Monday-first month calendar to choose a past day or today (US-0044 AC-1).
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { getLocalIsoDate, isValidIsoDate, stepIsoDate } from '@/features/nutrition/formatting';
import { dayText } from '@/features/observatory/week-text';
import { useTheme } from '@/features/theme/ThemeProvider';
import { BottomSheet } from '@/ui/primitives/BottomSheet';
import { IconButton } from '@/ui/primitives/IconButton';
import { DISABLED_OPACITY, focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { CONTROL_HEIGHT, LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { GEOLOGICA, TYPE_ROLES } from '@/ui/tokens/typography';

export interface DayCalendarSheetProps {
  visible: boolean;
  /** Currently chosen calendar date (`YYYY-MM-DD`). */
  selectedDate: string;
  /** Today's calendar date (`YYYY-MM-DD`) in `profiles.timezone`. Days after this are disabled. */
  today: string;
  /** Called with the chosen `YYYY-MM-DD` date. */
  onSelect: (date: string) => void;
  /** Called when the sheet closes (after choosing a day, drag, backdrop, Back, or Escape). */
  onClose: () => void;
  testID?: string;
}

interface MonthYear {
  year: number;
  month: number;
}

interface DayCell {
  date: string;
  day: number;
}

interface KeyEvent {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  preventDefault: () => void;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const WEEKDAY_INITIALS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

const ARROW_STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

const pad2 = (value: number) => String(value).padStart(2, '0');

function monthOf(isoDate: string): MonthYear {
  const [year, month] = isoDate.split('-').map(Number);
  return { year, month };
}

function formatMonthStart({ year, month }: MonthYear): string {
  return `${year}-${pad2(month)}-01`;
}

function stepMonth({ year, month }: MonthYear, deltaMonths: -1 | 1): MonthYear {
  const nextMonth = month + deltaMonths;
  if (nextMonth < 1) {
    return { year: year - 1, month: 12 };
  }
  if (nextMonth > 12) {
    return { year: year + 1, month: 1 };
  }
  return { year, month: nextMonth };
}

function buildMonthWeeks({ year, month }: MonthYear): (DayCell | null)[][] {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  // Monday = 0 .. Sunday = 6.
  const leadingEmpty = (firstWeekday + 6) % 7;
  const cells: (DayCell | null)[] = Array.from({ length: leadingEmpty }, () => null);

  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({ date: `${year}-${pad2(month)}-${pad2(day)}`, day });
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  const weeks: (DayCell | null)[][] = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }
  return weeks;
}

function dayAccessibilityLabel(date: string, isToday: boolean): string {
  const year = date.slice(0, 4);
  return `${dayText(date)} ${year}${isToday ? ', today' : ''}`;
}

export function DayCalendarSheet({
  visible,
  selectedDate,
  today,
  onSelect,
  onClose,
  testID = 'day-calendar-sheet',
}: DayCalendarSheetProps) {
  const { palette } = useTheme().firstLight;
  const safeToday = isValidIsoDate(today) ? today : getLocalIsoDate();
  const initialAnchor =
    isValidIsoDate(selectedDate) && selectedDate <= safeToday ? selectedDate : safeToday;

  const [month, setMonth] = useState<MonthYear>(() => monthOf(initialAnchor));
  const [focusedDate, setFocusedDate] = useState<string>(initialAnchor);
  const dayRefs = useRef(new Map<string, ComponentRef<typeof View>>());
  const pendingFocusRef = useRef<string | null>(null);

  const [wasVisible, setWasVisible] = useState(false);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setMonth(monthOf(initialAnchor));
      setFocusedDate(initialAnchor);
    }
  }

  useEffect(() => {
    if (!visible) {
      pendingFocusRef.current = null;
      return;
    }
    if (Platform.OS !== 'web' || !pendingFocusRef.current) {
      return;
    }
    const target = pendingFocusRef.current;
    pendingFocusRef.current = null;
    dayRefs.current.get(target)?.focus();
  }, [month, visible]);

  const monthTitle = `${MONTHS[month.month - 1]} ${month.year}`;
  const nextMonth = stepMonth(month, 1);
  const nextMonthDisabled = formatMonthStart(nextMonth) > safeToday;
  const weeks = buildMonthWeeks(month);

  const monthPrefix = `${month.year}-${pad2(month.month)}-`;
  const tabStopDate =
    focusedDate.startsWith(monthPrefix) && focusedDate <= safeToday
      ? focusedDate
      : selectedDate.startsWith(monthPrefix) && selectedDate <= safeToday
        ? selectedDate
        : safeToday.startsWith(monthPrefix)
          ? safeToday
          : formatMonthStart(month);

  const choose = (date: string) => {
    onSelect(date);
    onClose();
  };

  const handleKeyDown = (event: KeyEvent, date: string, disabled: boolean) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    if (event.key === ' ') {
      if (!disabled) {
        event.preventDefault();
        choose(date);
      }
      return;
    }
    const step = ARROW_STEPS[event.key];
    if (step === undefined) {
      return;
    }
    event.preventDefault();
    const nextDate = stepIsoDate(date, step);
    if (nextDate > safeToday) {
      return;
    }
    setFocusedDate(nextDate);
    const next = monthOf(nextDate);
    if (next.year !== month.year || next.month !== month.month) {
      pendingFocusRef.current = nextDate;
      setMonth(next);
    } else {
      dayRefs.current.get(nextDate)?.focus();
    }
  };

  return (
    <BottomSheet testID={testID} visible={visible} label="Choose a day" onClose={onClose}>
      <View style={styles.header}>
        <IconButton
          testID={`${testID}-prev-month`}
          icon="back"
          label="Previous month"
          onPress={() => setMonth((current) => stepMonth(current, -1))}
        />
        <Text
          testID={`${testID}-month`}
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          style={[TYPE_ROLES.heading, styles.monthTitle, { color: palette.ink }]}
        >
          {monthTitle}
        </Text>
        <IconButton
          testID={`${testID}-next-month`}
          icon="next"
          label="Next month"
          disabled={nextMonthDisabled}
          onPress={() => {
            if (!nextMonthDisabled) {
              setMonth((current) => stepMonth(current, 1));
            }
          }}
        />
      </View>

      <View
        testID={`${testID}-grid`}
        role="group"
        aria-label={monthTitle}
        style={styles.grid}
      >
        <View aria-hidden importantForAccessibility="no-hide-descendants" style={styles.row}>
          {WEEKDAY_INITIALS.map((initial, index) => (
            <View key={index} style={styles.weekdayCell}>
              <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>{initial}</Text>
            </View>
          ))}
        </View>

        {weeks.map((week, weekIndex) => (
          <View key={weekIndex} style={styles.row}>
            {week.map((cell, dayIndex) => {
              if (!cell) {
                return (
                  <View
                    key={`empty-${weekIndex}-${dayIndex}`}
                    aria-hidden
                    importantForAccessibility="no-hide-descendants"
                    style={styles.dayTouch}
                  />
                );
              }
              const isFuture = cell.date > safeToday;
              const isToday = cell.date === safeToday;
              const isSelected = cell.date === selectedDate;
              return (
                <DayButton
                  key={cell.date}
                  ref={(node) => {
                    if (node) {
                      dayRefs.current.set(cell.date, node);
                    } else {
                      dayRefs.current.delete(cell.date);
                    }
                  }}
                  testID={`${testID}-day-${cell.date}`}
                  day={cell.day}
                  label={dayAccessibilityLabel(cell.date, isToday)}
                  isToday={isToday}
                  isSelected={isSelected}
                  isFuture={isFuture}
                  onPress={() => choose(cell.date)}
                  webProps={
                    Platform.OS === 'web'
                      ? {
                          tabIndex: cell.date === tabStopDate ? 0 : -1,
                          onKeyDown: (event: KeyEvent) =>
                            handleKeyDown(event, cell.date, isFuture),
                        }
                      : undefined
                  }
                />
              );
            })}
          </View>
        ))}
      </View>
    </BottomSheet>
  );
}

interface DayButtonProps {
  ref: (node: ComponentRef<typeof View> | null) => void;
  testID: string;
  day: number;
  label: string;
  isToday: boolean;
  isSelected: boolean;
  isFuture: boolean;
  onPress: () => void;
  /** `tabIndex` and a DOM-shaped `onKeyDown`, which React Native types differently. */
  webProps?: object;
}

function DayButton({
  ref,
  testID,
  day,
  label,
  isToday,
  isSelected,
  isFuture,
  onPress,
  webProps,
}: DayButtonProps) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();

  return (
    <Pressable
      ref={ref}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      {...(Platform.OS === 'web' ? { 'aria-pressed': isSelected } : { 'aria-selected': isSelected })}
      aria-disabled={isFuture}
      disabled={isFuture}
      onPress={onPress}
      {...focusProps}
      {...webProps}
      style={styles.dayTouch}
    >
      {({ pressed }) => (
        <View
          testID={`${testID}-ring`}
          style={[
            styles.dayRing,
            isToday && { borderWidth: LINE_WIDTH, borderColor: palette.controlBorder },
            focusVisible && focusRing(palette.ink),
            isFuture && styles.disabled,
          ]}
        >
          <View
            testID={`${testID}-surface`}
            style={[
              styles.dayCircle,
              isSelected
                ? { backgroundColor: palette.cta }
                : pressed && !isFuture
                  ? { backgroundColor: derived.pressed }
                  : null,
            ]}
          >
            <Text
              style={[
                TYPE_ROLES.caption,
                styles.dayText,
                (isSelected || isToday) && styles.emphasized,
                { color: isSelected ? palette.onCta : palette.ink },
              ]}
            >
              {day}
            </Text>
          </View>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  monthTitle: {
    flex: 1,
    textAlign: 'center',
  },
  grid: {
    gap: SPACING.xs,
  },
  row: {
    flexDirection: 'row',
  },
  weekdayCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.xs,
  },
  dayTouch: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    ...NO_OUTLINE,
  },
  dayRing: {
    width: CONTROL_HEIGHT.md,
    height: CONTROL_HEIGHT.md,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircle: {
    width: CONTROL_HEIGHT.sm,
    height: CONTROL_HEIGHT.sm,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayText: {
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  emphasized: {
    fontFamily: GEOLOGICA.medium,
  },
  disabled: {
    opacity: DISABLED_OPACITY,
  },
});
