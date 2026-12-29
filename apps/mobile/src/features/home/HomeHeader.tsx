// Home header (US-0044 AC-1, AC-2): day switcher, calendar sheet, logo back-to-today, and profile link.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DayCalendarSheet } from '@/features/home/DayCalendarSheet';
import { getLocalIsoDate, isValidIsoDate, stepIsoDate } from '@/features/nutrition/formatting';
import { monthDayText, weekdayOf } from '@/features/observatory/week-text';
import { useTheme } from '@/features/theme/ThemeProvider';
import { Avatar } from '@/ui/primitives/Avatar';
import { IconButton } from '@/ui/primitives/IconButton';
import { Logo } from '@/ui/primitives/Logo';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export interface HomeHeaderProps {
  /** Chosen calendar date (`YYYY-MM-DD`), or `null` when following today. */
  selectedDate: string | null;
  /** Today's calendar date (`YYYY-MM-DD`) in `profiles.timezone`. */
  today: string;
  /** Called with a past `YYYY-MM-DD` date, or `null` when returning to today. */
  onSelectDate: (date: string | null) => void;
  avatarUri: string | null | undefined;
  displayName: string;
  onOpenProfile: () => void;
}

/** Such as "Friday, 25 December". */
function formatHeaderDate(date: string) {
  return `${weekdayOf(date)}, ${monthDayText(date)}`;
}

export function HomeHeader({
  selectedDate,
  today,
  onSelectDate,
  avatarUri,
  displayName,
  onOpenProfile,
}: HomeHeaderProps) {
  const { palette, derived } = useTheme().firstLight;
  const logoFocus = useFocusVisible();
  const dateFocus = useFocusVisible();
  const avatarFocus = useFocusVisible();
  const [calendarOpen, setCalendarOpen] = useState(false);

  const safeToday = isValidIsoDate(today) ? today : getLocalIsoDate();
  const activeDate =
    selectedDate !== null && isValidIsoDate(selectedDate) && selectedDate < safeToday
      ? selectedDate
      : safeToday;
  const isPastDay = activeDate < safeToday;
  const formattedDate = formatHeaderDate(activeDate);

  const chooseDate = (next: string | null) => {
    onSelectDate(next === null || !isValidIsoDate(next) || next >= safeToday ? null : next);
  };

  return (
    <>
      <View testID="home-header" style={styles.header}>
        {isPastDay ? (
          <Pressable
            testID="home-back-to-today-button"
            accessibilityRole="button"
            accessibilityLabel="Back to today"
            onPress={() => chooseDate(null)}
            {...logoFocus.focusProps}
            style={({ pressed }) => [
              styles.logoSlot,
              pressed && { backgroundColor: derived.pressed },
              logoFocus.focusVisible && focusRing(palette.ink),
            ]}
          >
            <Logo testID="home-logo" showWordmark={false} />
          </Pressable>
        ) : (
          <View testID="home-logo-slot" style={styles.logoSlot}>
            <Logo testID="home-logo" showWordmark={false} />
          </View>
        )}

        <View style={styles.dateCluster}>
          <IconButton
            testID="home-prev-day-button"
            icon="back"
            label="Previous day"
            onPress={() => chooseDate(stepIsoDate(activeDate, -1))}
          />

          <Pressable
            testID="home-date-button"
            accessibilityRole="button"
            accessibilityLabel={`${formattedDate}, open calendar`}
            aria-expanded={calendarOpen}
            onPress={() => setCalendarOpen(true)}
            {...dateFocus.focusProps}
            style={({ pressed }) => [
              styles.dateButton,
              pressed && { backgroundColor: derived.pressed },
              dateFocus.focusVisible && focusRing(palette.ink),
            ]}
          >
            <Text
              testID="home-date-label"
              aria-live="polite"
              numberOfLines={2}
              ellipsizeMode="tail"
              style={[TYPE_ROLES.label, styles.dateText, { color: palette.ink }]}
            >
              {formattedDate}
            </Text>
          </Pressable>

          <IconButton
            testID="home-next-day-button"
            icon="next"
            label="Next day"
            disabled={!isPastDay}
            onPress={() => {
              if (isPastDay) {
                chooseDate(stepIsoDate(activeDate, 1));
              }
            }}
          />
        </View>

        <Pressable
          testID="home-open-profile-button"
          accessibilityRole="button"
          accessibilityLabel="Open profile"
          onPress={onOpenProfile}
          {...avatarFocus.focusProps}
          style={({ pressed }) => [
            styles.avatar,
            pressed && { backgroundColor: derived.pressed },
            avatarFocus.focusVisible && focusRing(palette.ink),
          ]}
        >
          <Avatar testID="home-avatar" uri={avatarUri} name={displayName} />
        </Pressable>
      </View>

      <DayCalendarSheet
        testID="home-day-calendar"
        visible={calendarOpen}
        selectedDate={activeDate}
        today={safeToday}
        onSelect={chooseDate}
        onClose={() => setCalendarOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  logoSlot: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.pill,
    ...NO_OUTLINE,
  },
  dateCluster: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  dateButton: {
    flex: 1,
    minWidth: 0,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.xs,
    borderRadius: RADIUS.control,
    alignItems: 'center',
    justifyContent: 'center',
    ...NO_OUTLINE,
  },
  dateText: {
    flexShrink: 1,
    textAlign: 'center',
  },
  avatar: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.pill,
    ...NO_OUTLINE,
  },
});
