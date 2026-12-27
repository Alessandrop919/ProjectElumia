// The rest countdown under the completed set (US-0007 AC-4). Display only.
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';
import { REST_EXTENSION_SECONDS } from '@/features/workouts/live-workout';
import { formatDuration } from '@/features/workouts/units';
import { Button } from '@/ui/primitives/Button';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const RING_SIZE = 34;
const RING_BOX = 36;
const RING_RADIUS = 15;
const RING_WIDTH = 2.4;
const CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export interface RestTimerProps {
  /** Seconds left; nothing is drawn at `0`. */
  remaining: number;
  /** Seconds the running rest started from, for the ring. */
  total: number;
  onExtend: () => void;
  onSkip: () => void;
  testID?: string;
}

export function RestTimer({
  remaining,
  total,
  onExtend,
  onSkip,
  testID = 'rest-timer',
}: RestTimerProps) {
  const { palette, derived, spectrum } = useTheme().firstLight;
  // A started second counts, so a running rest never reads as zero. A clock that is up to a
  // second behind the start of the rest would read more than the whole of it.
  const left = Math.min(Math.ceil(remaining), total);
  if (left <= 0) {
    return null;
  }

  return (
    <View testID={testID} style={styles.row}>
      {/* No live region: the time is not announced every second (AC-14). */}
      <View style={styles.time}>
        <View aria-hidden>
          <Svg
            width={RING_SIZE}
            height={RING_SIZE}
            viewBox={`${-RING_BOX / 2} ${-RING_BOX / 2} ${RING_BOX} ${RING_BOX}`}
          >
            <Circle
              r={RING_RADIUS}
              fill="none"
              stroke={derived.lineStrong}
              strokeWidth={RING_WIDTH}
            />
            <Circle
              testID={`${testID}-arc`}
              r={RING_RADIUS}
              fill="none"
              stroke={spectrum.effort}
              strokeWidth={RING_WIDTH}
              strokeLinecap="round"
              strokeDasharray={[CIRCUMFERENCE, CIRCUMFERENCE]}
              strokeDashoffset={CIRCUMFERENCE * (1 - left / total)}
              transform="rotate(-90)"
            />
          </Svg>
        </View>
        <Text testID={`${testID}-time`} style={[TYPE_ROLES.value, { color: palette.ink }]}>
          {`${formatDuration(left)} rest`}
        </Text>
      </View>
      <View style={styles.actions}>
        <Button
          testID={`${testID}-extend`}
          variant="secondary"
          size="sm"
          label={`+${REST_EXTENSION_SECONDS} s`}
          accessibilityLabel={`Add ${REST_EXTENSION_SECONDS} s to rest`}
          onPress={onExtend}
        />
        <Button
          testID={`${testID}-skip`}
          variant="ghost"
          size="sm"
          label="Skip"
          accessibilityLabel="Skip rest"
          onPress={onSkip}
        />
      </View>
    </View>
  );
}

// Both rows wrap, so nothing is cut off at large text sizes.
const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  time: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
});
