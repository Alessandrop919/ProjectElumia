// Text field with its label above: DESIGN_SYSTEM.md Section 7.
import { type ComponentRef, useEffect, useId, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { Icon } from '@/ui/primitives/Icon';
import { DISABLED_OPACITY, focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { CONTROL_HEIGHT, LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export interface TextFieldProps
  extends Pick<
    TextInputProps,
    | 'placeholder'
    | 'secureTextEntry'
    | 'autoCapitalize'
    | 'autoComplete'
    | 'autoCorrect'
    | 'keyboardType'
    | 'textContentType'
    | 'returnKeyType'
    | 'onSubmitEditing'
    | 'maxLength'
  > {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  /** Hint under the field. The error message takes its place. */
  helperText?: string;
  /** A blank message means no error. */
  error?: string | null;
  /** Adds a button that empties the field, while it has text and can be edited. */
  clearable?: boolean;
  /** `false` disables the field. */
  editable?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  errorTestID?: string;
}

// The line height is left out: a text input does not center its text with one on iOS.
const { lineHeight: _, ...inputType } = TYPE_ROLES.body;

export function TextField({
  label,
  value,
  onChangeText,
  helperText,
  error,
  clearable = false,
  editable = true,
  autoCapitalize = 'none',
  autoCorrect = false,
  accessibilityLabel,
  testID,
  errorTestID,
  ...inputProps
}: TextFieldProps) {
  const { palette, spectrum } = useTheme().firstLight;
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const id = useId();

  const errorMessage = error?.trim() ? error : undefined;
  const message = errorMessage ?? helperText;
  const messageId = message ? `${id}-message` : undefined;

  // Web announces the `alert` below; native has no equivalent that covers a newly shown view.
  useEffect(() => {
    if (errorMessage && Platform.OS !== 'web') {
      AccessibilityInfo.announceForAccessibility(errorMessage);
    }
  }, [errorMessage]);

  // Only web reads these two; native reads `accessibilityHint`.
  const webLink = { 'aria-describedby': messageId, 'aria-invalid': Boolean(errorMessage) };

  return (
    <View style={[styles.field, !editable && styles.disabled]}>
      <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>{label}</Text>

      <View
        testID={testID && `${testID}-frame`}
        style={[
          styles.frame,
          { borderColor: errorMessage ? spectrum.danger : palette.controlBorder },
          focused && focusRing(palette.ink),
        ]}
      >
        <TextInput
          {...inputProps}
          {...webLink}
          ref={inputRef}
          testID={testID}
          accessibilityLabel={accessibilityLabel ?? label}
          accessibilityHint={message}
          aria-disabled={!editable}
          editable={editable}
          value={value}
          onChangeText={onChangeText}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholderTextColor={palette.inkSecondary}
          style={[inputType, styles.input, { color: palette.ink }]}
        />
        {clearable && editable && value !== '' ? (
          <ClearButton
            label={`Clear ${label}`}
            testID={testID && `${testID}-clear`}
            onPress={() => {
              onChangeText('');
              inputRef.current?.focus();
            }}
          />
        ) : null}
      </View>

      {message ? (
        <Text
          // A new node for the error, so that web announces it as a new alert.
          key={errorMessage ? 'error' : 'hint'}
          id={messageId}
          role={errorMessage ? 'alert' : undefined}
          testID={errorMessage ? (errorTestID ?? (testID && `${testID}-error`)) : undefined}
          style={[
            TYPE_ROLES.caption,
            { color: errorMessage ? spectrum.dangerText : palette.inkSecondary },
          ]}
        >
          {message}
        </Text>
      ) : null}
    </View>
  );
}

function ClearButton({
  label,
  testID,
  onPress,
}: {
  label: string;
  testID?: string;
  onPress: () => void;
}) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        styles.clear,
        pressed && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
      ]}
    >
      <Icon name="close" size={18} color={palette.inkSecondary} />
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
  frame: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: CONTROL_HEIGHT.lg,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
  },
  input: {
    flex: 1,
    // Lets the input shrink beside the clear button on web.
    minWidth: 0,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    // The frame draws the focus ring.
    ...NO_OUTLINE,
  },
  clear: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    marginRight: SPACING.xs,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.pill,
    ...NO_OUTLINE,
  },
});
