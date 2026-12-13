import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, type ViewStyle } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

export type ButtonFamily = 'wireframe' | 'terminal';
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  family?: ButtonFamily;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  bracketed?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  style?: ViewStyle;
}

export function Button({
  label,
  onPress,
  family = 'wireframe',
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  bracketed,
  accessibilityLabel,
  testID,
  style,
}: ButtonProps) {
  const { colors, resolvedScheme } = useTheme();
  const isDisabled = disabled || loading;
  const isDark = resolvedScheme === 'dark';

  if (family === 'terminal') {
    const barColor =
      variant === 'primary'
        ? colors.brandAmber
        : variant === 'secondary'
          ? colors.accentSecondary
          : variant === 'danger'
            ? colors.danger
            : colors.borderStrong;

    const prefixColor =
      variant === 'primary'
        ? colors.brandAmber
        : variant === 'secondary'
          ? colors.accentSecondary
          : variant === 'danger'
            ? colors.danger
            : colors.inkMuted;

    const labelColor = variant === 'danger' ? colors.dangerText : colors.inkPrimary;

    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: isDisabled, busy: loading }}
        disabled={isDisabled}
        onPress={onPress}
        testID={testID}
        style={({ pressed }) => [
          styles.terminalBase,
          size === 'sm' ? styles.sizeSm : styles.sizeMd,
          {
            backgroundColor: pressed ? colors.elevated : colors.surface,
            borderColor: colors.hairline,
            borderLeftColor: barColor,
          },
          isDisabled && styles.disabled,
          style,
        ]}
      >
        {loading ? (
          <ActivityIndicator
            testID={testID ? `${testID}-loading` : undefined}
            size="small"
            color={prefixColor}
          />
        ) : (
          <Text
            aria-hidden
            importantForAccessibility="no"
            style={[styles.terminalPrefix, { color: prefixColor }]}
          >
            {'>'}
          </Text>
        )}
        <Text style={[styles.terminalLabel, size === 'sm' && styles.labelSm, { color: labelColor }]}>
          {label}
        </Text>
      </Pressable>
    );
  }

  // Group A: Instrument Wireframe
  const showBrackets = bracketed ?? variant === 'primary';

  const wireframeSurface: ViewStyle =
    variant === 'primary'
      ? {
          borderColor: colors.brandAmber,
          backgroundColor: colors.brandAmberTint,
          ...Platform.select({
            web: {
              boxShadow: `0 0 14px ${colors.brandAmberGlow}`,
            } as ViewStyle,
            ios: {
              shadowColor: colors.brandAmber,
              shadowOffset: { width: 0, height: 0 },
              shadowOpacity: isDark ? 0.32 : 0.2,
              shadowRadius: 8,
            } as ViewStyle,
            default: {},
          }),
        }
      : variant === 'secondary'
        ? {
            borderColor: colors.accentSecondary,
            backgroundColor: colors.accentSecondaryTint,
          }
        : variant === 'danger'
          ? {
              borderColor: colors.dangerBorder,
              backgroundColor: colors.dangerTint,
            }
          : {
              borderColor: colors.borderStrong,
              borderStyle: 'dashed',
              backgroundColor: 'transparent',
            };

  const labelColor =
    variant === 'primary'
      ? isDark
        ? colors.brandAmber
        : colors.inkPrimary
      : variant === 'secondary'
        ? colors.inkPrimary
        : variant === 'danger'
          ? colors.dangerText
          : colors.inkSecondary;

  const bracketColor =
    variant === 'primary'
      ? colors.brandAmber
      : variant === 'secondary'
        ? colors.accentSecondary
        : variant === 'danger'
          ? colors.danger
          : colors.inkMuted;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.wireframeBase,
        size === 'sm' ? styles.sizeSm : styles.sizeMd,
        wireframeSurface,
        pressed && !isDisabled && styles.pressed,
        isDisabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          testID={testID ? `${testID}-loading` : undefined}
          size="small"
          color={bracketColor}
        />
      ) : showBrackets ? (
        <Text
          aria-hidden
          importantForAccessibility="no"
          style={[styles.wireframeBracket, { color: bracketColor }]}
        >
          [
        </Text>
      ) : null}
      <Text
        style={[
          styles.wireframeLabel,
          size === 'sm' && styles.labelSm,
          { color: labelColor },
        ]}
      >
        {label}
      </Text>
      {!loading && showBrackets ? (
        <Text
          aria-hidden
          importantForAccessibility="no"
          style={[styles.wireframeBracket, { color: bracketColor }]}
        >
          ]
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wireframeBase: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 2,
  },
  terminalBase: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 10,
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 0,
  },
  sizeMd: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  sizeSm: {
    minHeight: 36,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  wireframeBracket: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 13,
    ...TABULAR_NUMS,
  },
  wireframeLabel: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 13,
    ...TABULAR_NUMS,
  },
  terminalPrefix: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 14,
    ...TABULAR_NUMS,
  },
  terminalLabel: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 13,
    ...TABULAR_NUMS,
  },
  labelSm: {
    fontSize: 12,
  },
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.5,
  },
});
