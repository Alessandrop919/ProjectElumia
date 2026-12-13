import { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

export type FormFieldVariant = 'terminal' | 'boxed';

export interface FormFieldProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  variant?: FormFieldVariant;
  unit?: string;
  monospace?: boolean;
  placeholder?: string;
  error?: string | null;
  helperText?: string;
  secureTextEntry?: boolean;
  autoCapitalize?: TextInputProps['autoCapitalize'];
  autoComplete?: TextInputProps['autoComplete'];
  autoCorrect?: boolean;
  keyboardType?: TextInputProps['keyboardType'];
  textContentType?: TextInputProps['textContentType'];
  returnKeyType?: TextInputProps['returnKeyType'];
  onSubmitEditing?: TextInputProps['onSubmitEditing'];
  editable?: boolean;
  maxLength?: number;
  testID?: string;
  errorTestID?: string;
  accessibilityLabel?: string;
}

export function FormField({
  label,
  value,
  onChangeText,
  variant = 'terminal',
  unit,
  monospace = false,
  placeholder,
  error,
  helperText,
  secureTextEntry,
  autoCapitalize = 'none',
  autoComplete,
  autoCorrect = false,
  keyboardType,
  textContentType,
  returnKeyType,
  onSubmitEditing,
  editable = true,
  maxLength,
  testID,
  errorTestID,
  accessibilityLabel,
}: FormFieldProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const hasError = Boolean(error && error.trim().length > 0);

  const ruleColor = hasError
    ? colors.danger
    : focused
      ? colors.brandAmber
      : colors.borderStrong;

  const isBoxed = variant === 'boxed';
  const useMonoInput = monospace || Boolean(unit);

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.inkSecondary }]}>{label}</Text>

      <View
        testID={testID ? `${testID}-frame` : undefined}
        style={[
          isBoxed ? styles.boxedFrame : styles.terminalFrame,
          isBoxed
            ? {
                borderColor: ruleColor,
                backgroundColor: editable ? colors.surface : colors.elevated,
              }
            : {
                borderBottomColor: ruleColor,
              },
          !editable && !isBoxed && {
            opacity: 0.72,
          },
        ]}
      >
        {!isBoxed ? (
          <Text
            aria-hidden
            importantForAccessibility="no"
            testID={testID ? `${testID}-prompt` : undefined}
            style={[
              styles.prompt,
              {
                color: hasError
                  ? colors.danger
                  : editable
                    ? colors.brandAmber
                    : colors.inkMuted,
              },
            ]}
          >
            {'>'}
          </Text>
        ) : null}

        <TextInput
          accessibilityLabel={accessibilityLabel ?? label}
          testID={testID}
          style={[
            styles.input,
            isBoxed ? styles.boxedInput : styles.terminalInput,
            useMonoInput && styles.monoInput,
            {
              color: editable ? colors.inkPrimary : colors.inkMuted,
            },
          ]}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          placeholderTextColor={colors.inkMuted}
          secureTextEntry={secureTextEntry}
          autoCapitalize={autoCapitalize}
          autoComplete={autoComplete}
          autoCorrect={autoCorrect}
          keyboardType={keyboardType}
          textContentType={textContentType}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          editable={editable}
          maxLength={maxLength}
        />

        {isBoxed && unit ? (
          <View
            testID={testID ? `${testID}-unit` : undefined}
            style={[
              styles.unitCell,
              {
                borderLeftColor: colors.hairline,
                backgroundColor: colors.brandAmberTint,
              },
            ]}
          >
            <Text style={[styles.unitText, { color: colors.brandAmber }]}>{unit}</Text>
          </View>
        ) : null}
      </View>

      {helperText && !hasError ? (
        <Text style={[styles.helperText, { color: colors.inkMuted }]}>{helperText}</Text>
      ) : null}
      {hasError ? (
        <Text
          accessibilityRole="alert"
          testID={errorTestID ?? (testID ? `${testID}-error` : undefined)}
          style={[styles.errorText, { color: colors.dangerText }]}
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 6,
  },
  label: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  terminalFrame: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: 1,
    paddingBottom: 6,
    paddingTop: 2,
  },
  boxedFrame: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderWidth: 1,
    borderRadius: 2,
    overflow: 'hidden',
  },
  prompt: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 15,
    lineHeight: 20,
    ...TABULAR_NUMS,
  },
  input: {
    flex: 1,
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 15,
    lineHeight: 20,
  },
  terminalInput: {
    paddingVertical: 6,
    paddingHorizontal: 0,
  },
  boxedInput: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  monoInput: {
    fontFamily: FONT_FAMILIES.monoRegular,
    ...TABULAR_NUMS,
  },
  unitCell: {
    borderLeftWidth: 1,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unitText: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  helperText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 12,
    lineHeight: 16,
  },
  errorText: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
});
