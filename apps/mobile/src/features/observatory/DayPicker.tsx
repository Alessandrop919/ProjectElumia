// The seven moons of a week, one per day; shared by Home and the Weekly Briefing.
import type { BriefingDayResponse } from '@elumia/api-client';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { weekdayOf } from '@/features/observatory/week-text';
import { useTheme } from '@/features/theme/ThemeProvider';
import { MoonPhase } from '@/ui/celestial/MoonPhase';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { GEOLOGICA, TYPE_ROLES } from '@/ui/tokens/typography';

/** The part of a briefing day that a moon reads. */
export type PickerDay = Pick<BriefingDayResponse, 'date' | 'status' | 'alignment_score'>;

export interface DayPickerProps {
  days: PickerDay[];
  selectedDate: string | undefined;
  onSelect: (date: string) => void;
  /** Each moon is `<testIDPrefix>-<date>`. */
  testIDPrefix: string;
}

function DayMoon({
  day,
  testID,
  selected,
  onPress,
}: {
  day: PickerDay;
  testID: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const name = weekdayOf(day.date);
  const today = day.status === 'in_progress';
  const future = day.status === 'future';
  const score = day.alignment_score === null ? 'no score' : `score ${day.alignment_score} out of 100`;
  const label = `${name}, ${future ? 'not here yet' : `${today ? 'today, ' : ''}${score}`}`;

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
        styles.day,
        // The frame marks the selected day, so it does not depend on color.
        { borderColor: selected ? derived.lineStrong : 'transparent' },
        selected && { backgroundColor: derived.glass },
        pressed && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
      ]}
    >
      <MoonPhase
        score={day.alignment_score}
        day={future ? 'future' : today ? 'today' : 'past'}
      />
      <Text
        style={[
          TYPE_ROLES.caption,
          selected
            ? [styles.selectedLetter, { color: palette.ink }]
            : { color: palette.inkSecondary },
        ]}
      >
        {name[0]}
      </Text>
    </Pressable>
  );
}

export function DayPicker({ days, selectedDate, onSelect, testIDPrefix }: DayPickerProps) {
  return (
    <View role="group" aria-label="Alignment by day" style={styles.days}>
      {days.map((day) => (
        <DayMoon
          key={day.date}
          day={day}
          testID={`${testIDPrefix}-${day.date}`}
          selected={day.date === selectedDate}
          onPress={() => onSelect(day.date)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // Seven targets of 44 fit a 390px screen; a narrower one wraps them.
  days: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  day: {
    flexGrow: 1,
    flexBasis: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    gap: SPACING.xs,
    paddingVertical: SPACING.sm,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
    ...NO_OUTLINE,
  },
  selectedLetter: {
    fontFamily: GEOLOGICA.medium,
  },
});
