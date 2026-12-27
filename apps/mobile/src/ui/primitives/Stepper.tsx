// Minus, editable number with unit, and plus in one pill: DESIGN_SYSTEM.md Section 7.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  type GestureResponderEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputKeyPressEvent,
  useWindowDimensions,
  View,
} from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { parseDecimalInput } from '@/features/workouts/units';
import { Icon } from '@/ui/primitives/Icon';
import { DISABLED_OPACITY, focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { CONTROL_HEIGHT, LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export interface StepperProps {
  /** Accessible name of the number; the buttons are "Decrease <label>" and "Increase <label>". */
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  disabled?: boolean;
  testID?: string;
}

const HOLD_DELAY_MS = 420;
const REPEAT_MS = 90;
/** Width of one tabular figure of the `value` role. */
const DIGIT_WIDTH = 12;

type Direction = -1 | 1;

// The line height is left out: a text input does not center its text with one on iOS.
const { lineHeight: _, ...inputType } = TYPE_ROLES.value;

// Only web reads it: react-native-web otherwise waits 50ms before a press starts.
const NO_PRESS_DELAY = { delayPressIn: 0 };

export function Stepper({
  label,
  value,
  onChange,
  step = 1,
  min = 0,
  max = 999,
  unit,
  disabled = false,
  testID,
}: StepperProps) {
  const { palette, derived } = useTheme().firstLight;
  const { fontScale } = useWindowDimensions();
  const [focused, setFocused] = useState(false);
  /** The text being typed; `null` shows `value`. */
  const [draft, setDraft] = useState<string | null>(null);

  // Rounded to 6 decimals, so that repeated steps such as 0.1 do not drift.
  const limit = (number: number) => Math.min(max, Math.max(min, Math.round(number * 1e6) / 1e6));
  const typed = draft === null ? null : parseDecimalInput(draft);
  const current = typed === null ? value : limit(typed);
  const atLimit = (direction: Direction, number: number) =>
    direction < 0 ? number <= min : number >= max;

  const latest = useRef(current);
  const repeat = useRef<ReturnType<typeof setInterval>>(undefined);
  const stop = () => clearInterval(repeat.current);

  /** Returns whether another step can follow in the same direction. */
  const move = (direction: Direction) => {
    const from = latest.current;
    if (disabled || atLimit(direction, from)) {
      return false;
    }
    const next = limit(from + direction * step);
    latest.current = next;
    setDraft(null);
    onChange(next);
    return !atLimit(direction, next);
  };

  // A running repetition reads the number and the props of the last render.
  const moveRef = useRef(move);
  useLayoutEffect(() => {
    latest.current = current;
    moveRef.current = move;
  });

  useEffect(() => {
    if (disabled) {
      clearInterval(repeat.current);
    }
  }, [disabled]);
  useEffect(() => () => clearInterval(repeat.current), []);

  const hold = (direction: Direction) => {
    stop();
    if (moveRef.current(direction)) {
      repeat.current = setInterval(() => {
        if (!moveRef.current(direction)) {
          stop();
        }
      }, REPEAT_MS);
    }
  };

  const commit = () => {
    if (!disabled && typed !== null && current !== value) {
      onChange(current);
    }
    setDraft(null);
  };

  const onKeyPress = (event: TextInputKeyPressEvent) => {
    const { key } = event.nativeEvent;
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      // Keeps the browser from moving the caret.
      (event as unknown as { preventDefault?: () => void }).preventDefault?.();
      moveRef.current(key === 'ArrowUp' ? 1 : -1);
    }
  };

  const text = draft ?? String(value);
  const valueText = unit ? `${text} ${unit}` : text;
  // shortcut: on iOS the two labelled buttons are how a screen reader steps; the actions below
  // may not reach a text input there (not verified on a device). If a VoiceOver test confirms it,
  // add a real adjustable wrapper.
  const adjustable =
    Platform.OS === 'web'
      ? ({
          role: 'spinbutton',
          'aria-valuemin': min,
          'aria-valuemax': max,
          'aria-valuenow': current,
          'aria-valuetext': valueText,
        } as const)
      : ({
          accessibilityRole: 'adjustable',
          // Native range numbers must be integers, so only the text is given.
          accessibilityValue: { text: valueText },
          accessibilityActions: [{ name: 'increment' }, { name: 'decrement' }],
          onAccessibilityAction: ({ nativeEvent }: { nativeEvent: { actionName: string } }) => {
            if (nativeEvent.actionName === 'increment') {
              moveRef.current(1);
            } else if (nativeEvent.actionName === 'decrement') {
              moveRef.current(-1);
            }
          },
        } as const);

  const button = (direction: Direction) => (
    <StepButton
      icon={direction < 0 ? 'minus' : 'plus'}
      label={`${direction < 0 ? 'Decrease' : 'Increase'} ${label}`}
      testID={testID && `${testID}-${direction < 0 ? 'decrease' : 'increase'}`}
      disabled={disabled || atLimit(direction, current)}
      // The whole pill is already faded when the stepper is disabled.
      faded={!disabled && atLimit(direction, current)}
      onStep={() => moveRef.current(direction)}
      onHold={() => hold(direction)}
      onStop={stop}
    />
  );

  return (
    <View
      testID={testID && `${testID}-frame`}
      style={[
        styles.pill,
        { borderColor: focused ? palette.ink : derived.lineStrong },
        focused && focusRing(palette.ink),
        disabled && styles.faded,
      ]}
    >
      {button(-1)}
      <View style={styles.number}>
        <TextInput
          {...adjustable}
          testID={testID}
          accessibilityLabel={label}
          aria-disabled={disabled}
          editable={!disabled}
          value={text}
          inputMode="decimal"
          selectTextOnFocus
          onFocus={() => setFocused(true)}
          onChangeText={setDraft}
          onBlur={() => {
            setFocused(false);
            commit();
          }}
          onSubmitEditing={commit}
          onKeyPress={onKeyPress}
          style={[
            inputType,
            styles.input,
            {
              color: palette.ink,
              width: (text.length + 1) * DIGIT_WIDTH * fontScale,
              textAlign: unit ? 'right' : 'center',
            },
          ]}
        />
        {unit ? (
          <Text style={[TYPE_ROLES.micro, { color: palette.inkSecondary }]}>{unit}</Text>
        ) : null}
      </View>
      {button(1)}
    </View>
  );
}

function StepButton({
  icon,
  label,
  testID,
  disabled,
  faded,
  onStep,
  onHold,
  onStop,
}: {
  icon: 'minus' | 'plus';
  label: string;
  testID?: string;
  disabled: boolean;
  faded: boolean;
  onStep: () => void;
  onHold: () => void;
  onStop: () => void;
}) {
  const { derived, palette } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const start = useRef({ x: 0, y: 0 });
  const left = useRef(false);

  const leave = () => {
    left.current = true;
    onStop();
  };

  return (
    <Pressable
      {...NO_PRESS_DELAY}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      disabled={disabled}
      // With `onLongPress` set, the release after a hold is not also a press.
      delayLongPress={HOLD_DELAY_MS}
      onLongPress={() => {
        if (!left.current) {
          onHold();
        }
      }}
      onPress={onStep}
      onPressIn={({ nativeEvent }: GestureResponderEvent) => {
        left.current = false;
        start.current = { x: nativeEvent.pageX, y: nativeEvent.pageY };
      }}
      onPressOut={onStop}
      // Web does not end a press when the pointer leaves: a mouse gives this event,
      onPointerLeave={leave}
      // and a touch only gives moves.
      onPressMove={({ nativeEvent }: GestureResponderEvent) => {
        const { x, y } = start.current;
        if (Math.hypot(nativeEvent.pageX - x, nativeEvent.pageY - y) > MIN_TOUCH_TARGET) {
          leave();
        }
      }}
      {...focusProps}
      style={({ pressed }) => [
        styles.button,
        pressed && !disabled && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
        faded && styles.faded,
      ]}
    >
      <Icon name={icon} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: CONTROL_HEIGHT.lg,
    // Three 44 targets and the edge.
    minWidth: 156,
    // Leaves the same gap beside a button as above and below it.
    paddingHorizontal: (CONTROL_HEIGHT.lg - MIN_TOUCH_TARGET) / 2 - LINE_WIDTH,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.pill,
  },
  button: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.pill,
    // A held finger must not select the icon or open the browser's menu.
    userSelect: 'none',
    ...NO_OUTLINE,
  },
  number: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  input: {
    flexShrink: 1,
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    padding: 0,
    // The pill draws the focus ring.
    ...NO_OUTLINE,
  },
  faded: {
    opacity: DISABLED_OPACITY,
  },
});
