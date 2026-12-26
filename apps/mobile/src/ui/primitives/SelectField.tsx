// One value from a long list, chosen in a bottom sheet: DESIGN_SYSTEM.md Section 7.
import { useEffect, useId, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import type { SelectOption } from '@/features/profile/preferences';
import { useTheme } from '@/features/theme/ThemeProvider';
import { BottomSheet } from '@/ui/primitives/BottomSheet';
import { Icon } from '@/ui/primitives/Icon';
import { DISABLED_OPACITY, focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { TextField } from '@/ui/primitives/TextField';
import { CONTROL_HEIGHT, LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export interface SelectFieldProps<T extends string = string> {
  label: string;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  /** Hint under the field. The error message takes its place. */
  helperText?: string;
  /** A blank message means no error. */
  error?: string | null;
  disabled?: boolean;
  /** The text filter of the sheet. Turn it off only for a short list. */
  searchable?: boolean;
  testID?: string;
}

/** Ignores case and accents, and reads the `_` of a timezone as a space. */
function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/_/g, ' ')
    .toLowerCase();
}

export function SelectField<T extends string = string>({
  label,
  value,
  options,
  onChange,
  helperText,
  error,
  disabled = false,
  searchable = true,
  testID,
}: SelectFieldProps<T>) {
  const { palette, spectrum } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const id = useId();

  const errorMessage = error?.trim() ? error : undefined;
  const message = errorMessage ?? helperText;
  const messageId = message ? `${id}-message` : undefined;
  const selected = options.find((option) => option.value === value);
  const selectedLabel = selected?.label ?? value;

  // Web announces the `alert` below; native has no equivalent that covers a newly shown view.
  useEffect(() => {
    if (errorMessage && Platform.OS !== 'web') {
      AccessibilityInfo.announceForAccessibility(errorMessage);
    }
  }, [errorMessage]);

  const openSheet = () => {
    setQuery('');
    setOpen(true);
  };

  const choose = (next: T) => {
    setOpen(false);
    if (next !== value) {
      onChange(next);
    }
  };

  const needle = normalizeSearch(query.trim());
  const visible = needle
    ? options.filter((option) =>
        normalizeSearch(`${option.label} ${option.code ?? ''}`).includes(needle),
      )
    : options;

  // Only web reads this; native reads `accessibilityHint`.
  const webLink = { 'aria-describedby': messageId };

  return (
    <View style={[styles.field, disabled && styles.disabled]}>
      <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>{label}</Text>

      <Pressable
        {...webLink}
        {...focusProps}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selectedLabel}`}
        accessibilityHint={message}
        aria-expanded={open}
        aria-disabled={disabled}
        disabled={disabled}
        onPress={openSheet}
        style={[
          styles.trigger,
          { borderColor: errorMessage ? spectrum.danger : palette.controlBorder },
          focusVisible && focusRing(palette.ink),
        ]}
      >
        <Flag flag={selected?.flag} />
        <View style={styles.texts}>
          <Text
            testID={testID && `${testID}-label`}
            style={[TYPE_ROLES.body, { color: palette.ink }]}
          >
            {selectedLabel}
          </Text>
          {selected?.code && selected.code !== selected.label ? (
            <Text
              testID={testID && `${testID}-code`}
              style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
            >
              {selected.code}
            </Text>
          ) : null}
        </View>
        <Icon name="down" size={18} color={palette.inkSecondary} />
      </Pressable>

      {message ? (
        <Text
          // A new node for the error, so that web announces it as a new alert.
          key={errorMessage ? 'error' : 'hint'}
          id={messageId}
          role={errorMessage ? 'alert' : undefined}
          testID={errorMessage ? testID && `${testID}-error` : undefined}
          style={[
            TYPE_ROLES.caption,
            { color: errorMessage ? spectrum.dangerText : palette.inkSecondary },
          ]}
        >
          {message}
        </Text>
      ) : null}

      <BottomSheet
        testID={testID && `${testID}-sheet`}
        visible={open && !disabled}
        label={label}
        onClose={() => setOpen(false)}
      >
        <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
          {label}
        </Text>
        {searchable ? (
          <TextField
            testID={testID && `${testID}-search`}
            label="Search"
            accessibilityLabel={`Search ${label}`}
            value={query}
            onChangeText={setQuery}
            clearable
          />
        ) : null}
        {visible.length === 0 ? (
          <Text
            testID={testID && `${testID}-empty`}
            accessibilityLiveRegion="polite"
            style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}
          >
            No matches found.
          </Text>
        ) : null}
        {/* shortcut: renders every row (about 420 timezones), virtualize if opening lags on device */}
        <View testID={testID && `${testID}-menu`} accessibilityRole="radiogroup" aria-label={label}>
          {visible.map((option) => (
            <Option
              key={option.value}
              testID={testID && `${testID}-option-${option.value}`}
              option={option}
              selected={option.value === value}
              onPress={() => choose(option.value)}
            />
          ))}
        </View>
      </BottomSheet>
    </View>
  );
}

// System font on purpose: the app fonts have no flag glyphs.
function Flag({ flag }: { flag?: string }) {
  const { palette } = useTheme().firstLight;

  return flag ? (
    <Text aria-hidden importantForAccessibility="no" style={[styles.flag, { color: palette.ink }]}>
      {flag}
    </Text>
  ) : null;
}

interface OptionProps {
  testID?: string;
  option: SelectOption;
  selected: boolean;
  onPress: () => void;
}

function Option({ testID, option, selected, onPress }: OptionProps) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();

  // react-native-web gives a radio no Space key; Enter already presses it.
  const webProps: object | undefined =
    Platform.OS === 'web'
      ? {
          onKeyDown: (event: { key: string; preventDefault: () => void }) => {
            if (event.key === ' ') {
              event.preventDefault();
              onPress();
            }
          },
        }
      : undefined;

  return (
    <Pressable
      {...focusProps}
      {...webProps}
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={option.code ? `${option.label} (${option.code})` : option.label}
      aria-checked={selected}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        { borderTopColor: derived.line },
        pressed && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
      ]}
    >
      <Flag flag={option.flag} />
      <View style={styles.texts}>
        <Text style={[TYPE_ROLES.body, { color: palette.ink }]}>{option.label}</Text>
        {option.code && option.code !== option.label ? (
          <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>{option.code}</Text>
        ) : null}
      </View>
      {selected ? (
        <View testID={testID && `${testID}-check`}>
          <Icon name="check" size={18} color={palette.ink} />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: SPACING.sm,
  },
  disabled: {
    opacity: DISABLED_OPACITY,
  },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: CONTROL_HEIGHT.lg,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
    ...NO_OUTLINE,
  },
  texts: {
    flex: 1,
  },
  flag: {
    minWidth: 26,
    fontSize: 18,
    lineHeight: 24,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    minHeight: MIN_TOUCH_TARGET,
    paddingVertical: SPACING.sm,
    borderTopWidth: LINE_WIDTH,
    ...NO_OUTLINE,
  },
});
