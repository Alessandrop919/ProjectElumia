import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { DISABLED_OPACITY, focusRing, NO_OUTLINE } from '@/ui/primitives/states';
import { LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

import { MAX_NOTES_LENGTH } from './workout-form';

/** `TextField` has one line only, so the notes have their own input. */
export function WorkoutNotesField({
  value,
  editable,
  error,
  onChangeText,
}: {
  value: string;
  editable: boolean;
  error: string | null;
  onChangeText: (text: string) => void;
}) {
  const { palette, spectrum } = useTheme().firstLight;
  const [focused, setFocused] = useState(false);
  // The line height is left out: a text input does not place its text well with one on iOS.
  const { lineHeight: _, ...inputType } = TYPE_ROLES.body;
  // Only web reads these two; native reads `accessibilityHint`.
  const webLink = {
    'aria-describedby': error ? 'workout-notes-message' : undefined,
    'aria-invalid': Boolean(error),
  };

  return (
    <View style={[styles.notes, !editable && styles.disabled]}>
      <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>Notes (optional)</Text>
      <TextInput
        {...webLink}
        testID="workout-notes-input"
        accessibilityLabel="Session notes"
        accessibilityHint={error ?? undefined}
        aria-disabled={!editable}
        editable={editable}
        multiline
        maxLength={MAX_NOTES_LENGTH}
        placeholder="Tempo, energy level, cues..."
        placeholderTextColor={palette.inkSecondary}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[
          inputType,
          styles.notesInput,
          { color: palette.ink, borderColor: error ? spectrum.danger : palette.controlBorder },
          focused && focusRing(palette.ink),
        ]}
      />
      {error ? (
        <Text
          id="workout-notes-message"
          accessibilityRole="alert"
          testID="workout-notes-error"
          style={[TYPE_ROLES.caption, { color: spectrum.dangerText }]}
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  notes: {
    gap: SPACING.sm,
  },
  notesInput: {
    minHeight: 96,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
    textAlignVertical: 'top',
    ...NO_OUTLINE,
  },
  disabled: {
    opacity: DISABLED_OPACITY,
  },
});
