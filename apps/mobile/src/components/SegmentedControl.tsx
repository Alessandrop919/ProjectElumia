import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  testID?: string;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  style?: ViewStyle;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  disabled = false,
  accessibilityLabel,
  testID,
  style,
}: SegmentedControlProps<T>) {
  const { colors, resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';

  return (
    <View style={[styles.wrapper, style]}>
      {label ? (
        <Text style={[styles.label, { color: colors.inkSecondary }]}>{label}</Text>
      ) : null}
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={accessibilityLabel ?? label}
        testID={testID}
        style={[
          styles.grid,
          {
            borderColor: colors.hairline,
            backgroundColor: colors.surface,
          },
        ]}
      >
        {options.map((option, index) => {
          const selected = option.value === value;
          const cellDisabled = disabled || Boolean(option.disabled);
          const selectedTextColor = isDark ? colors.brandAmber : colors.inkPrimary;

          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ selected, disabled: cellDisabled }}
              disabled={cellDisabled}
              testID={option.testID ?? (testID ? `${testID}-${option.value}` : undefined)}
              onPress={() => onChange(option.value)}
              style={({ pressed }) => [
                styles.cell,
                index > 0 && {
                  borderLeftWidth: 1,
                  borderLeftColor: colors.hairline,
                },
                selected && {
                  backgroundColor: colors.brandAmberTint,
                  borderBottomWidth: 2,
                  borderBottomColor: colors.brandAmber,
                },
                pressed && !cellDisabled && !selected && {
                  backgroundColor: colors.elevated,
                },
                cellDisabled && styles.disabled,
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.cellText,
                  {
                    color: selected ? selectedTextColor : colors.inkSecondary,
                    fontFamily: selected
                      ? FONT_FAMILIES.monoSemiBold
                      : FONT_FAMILIES.monoRegular,
                  },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 6,
  },
  label: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  grid: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 2,
    overflow: 'hidden',
  },
  cell: {
    flex: 1,
    minHeight: 40,
    paddingHorizontal: 10,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellText: {
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  disabled: {
    opacity: 0.5,
  },
});
