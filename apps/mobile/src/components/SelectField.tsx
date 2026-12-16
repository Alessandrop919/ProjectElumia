import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { FormField } from '@/components/FormField';
import type { SelectOption } from '@/features/profile/preferences';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

export interface SelectFieldProps<T extends string = string> {
  label: string;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (nextValue: T) => void;
  helperText?: string;
  error?: string | null;
  disabled?: boolean;
  /** Adds a text filter to the open menu, for long lists. */
  searchable?: boolean;
  testID?: string;
}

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
  searchable = false,
  testID,
}: SelectFieldProps<T>) {
  const { colors, resolvedScheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const isDark = resolvedScheme === 'dark';
  const hasError = Boolean(error && error.trim().length > 0);

  const selectedOption = options.find((option) => option.value === value);
  const normalizedQuery = normalizeSearch(query.trim());
  const visibleOptions = normalizedQuery
    ? options.filter((option) =>
        normalizeSearch(`${option.label} ${option.code ?? ''}`).includes(normalizedQuery),
      )
    : options;
  const borderColor = hasError
    ? colors.danger
    : open
      ? colors.brandAmber
      : colors.borderStrong;

  const handleToggle = () => {
    if (disabled) {
      return;
    }
    setQuery('');
    setOpen((prev) => !prev);
  };

  const handleSelect = (nextValue: T) => {
    onChange(nextValue);
    setOpen(false);
  };

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.inkSecondary }]}>{label}</Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selectedOption?.label ?? value}`}
        accessibilityState={{ expanded: open, disabled }}
        disabled={disabled}
        onPress={handleToggle}
        testID={testID}
        style={({ pressed }) => [
          styles.trigger,
          {
            borderColor,
            backgroundColor: disabled ? colors.elevated : colors.surface,
          },
          pressed && !disabled && { backgroundColor: colors.elevated },
          disabled && styles.disabled,
        ]}
      >
        <Text
          aria-hidden
          importantForAccessibility="no"
          style={[
            styles.prompt,
            { color: hasError ? colors.danger : disabled ? colors.inkMuted : colors.brandAmber },
          ]}
        >
          {'>'}
        </Text>

        {selectedOption?.flag ? (
          <Text aria-hidden importantForAccessibility="no" style={[styles.flag, { color: colors.inkPrimary }]}>
            {selectedOption.flag}
          </Text>
        ) : null}

        <View style={styles.triggerTextGroup}>
          <Text
            testID={testID ? `${testID}-label` : undefined}
            style={[
              styles.triggerLabel,
              { color: disabled ? colors.inkMuted : colors.inkPrimary },
            ]}
            numberOfLines={1}
          >
            {selectedOption?.label ?? value}
          </Text>
          {selectedOption?.code && selectedOption.code !== selectedOption.label ? (
            <Text
              testID={testID ? `${testID}-code` : undefined}
              style={[styles.triggerCode, { color: colors.inkMuted }]}
              numberOfLines={1}
            >
              {selectedOption.code}
            </Text>
          ) : null}
        </View>

        <Text
          aria-hidden
          importantForAccessibility="no"
          style={[styles.chevron, { color: open ? colors.brandAmber : colors.inkMuted }]}
        >
          {open ? '[^]' : '[v]'}
        </Text>
      </Pressable>

      {open ? (
        <View
          testID={testID ? `${testID}-menu` : undefined}
          style={[
            styles.menu,
            {
              borderColor: colors.borderStrong,
              backgroundColor: colors.surface,
            },
          ]}
        >
          {searchable ? (
            <View style={styles.search}>
              <FormField
                label="Search"
                accessibilityLabel={`Search ${label}`}
                value={query}
                onChangeText={setQuery}
                placeholder="Type to filter..."
                editable={!disabled}
                testID={testID ? `${testID}-search` : undefined}
              />
            </View>
          ) : null}
          {/* shortcut: renders every row (about 420 timezones), virtualize if opening lags on device */}
          <ScrollView
            nestedScrollEnabled
            style={styles.menuScroll}
            keyboardShouldPersistTaps="handled"
          >
            {visibleOptions.length === 0 ? (
              <Text
                testID={testID ? `${testID}-empty` : undefined}
                style={[styles.emptyText, { color: colors.inkMuted }]}
              >
                No matches found.
              </Text>
            ) : null}
            {visibleOptions.map((option, index) => {
              const selected = option.value === value;
              const selectedTextColor = isDark ? colors.brandAmber : colors.inkPrimary;

              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityLabel={
                    option.code ? `${option.label} (${option.code})` : option.label
                  }
                  accessibilityState={{ selected, disabled }}
                  disabled={disabled}
                  onPress={() => handleSelect(option.value)}
                  testID={testID ? `${testID}-option-${option.value}` : undefined}
                  style={({ pressed }) => [
                    styles.optionRow,
                    index > 0 && {
                      borderTopWidth: 1,
                      borderTopColor: colors.hairline,
                    },
                    selected && { backgroundColor: colors.brandAmberTint },
                    pressed && !selected && { backgroundColor: colors.elevated },
                  ]}
                >
                  {option.flag ? (
                    <Text aria-hidden importantForAccessibility="no" style={[styles.flag, { color: colors.inkPrimary }]}>
                      {option.flag}
                    </Text>
                  ) : null}
                  <View style={styles.optionTextGroup}>
                    <Text
                      style={[
                        styles.optionLabel,
                        { color: selected ? selectedTextColor : colors.inkPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {option.label}
                    </Text>
                    {option.code && option.code !== option.label ? (
                      <Text
                        style={[styles.optionCode, { color: colors.inkMuted }]}
                        numberOfLines={1}
                      >
                        {option.code}
                      </Text>
                    ) : null}
                  </View>

                  {selected ? (
                    <View
                      style={[styles.activeDot, { backgroundColor: colors.brandAmber }]}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {helperText && !hasError ? (
        <Text style={[styles.helperText, { color: colors.inkMuted }]}>{helperText}</Text>
      ) : null}
      {hasError ? (
        <Text
          accessibilityRole="alert"
          testID={testID ? `${testID}-error` : undefined}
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
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  prompt: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 15,
    lineHeight: 20,
    ...TABULAR_NUMS,
  },
  // System font on purpose: the app fonts have no flag glyphs.
  flag: {
    minWidth: 26,
    fontSize: 18,
    lineHeight: 24,
  },
  triggerTextGroup: {
    flex: 1,
    gap: 2,
  },
  triggerLabel: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 14,
    lineHeight: 18,
  },
  triggerCode: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 11,
    lineHeight: 14,
    ...TABULAR_NUMS,
  },
  chevron: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  menu: {
    borderWidth: 1,
    borderRadius: 2,
    overflow: 'hidden',
  },
  search: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  emptyText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
    padding: 12,
  },
  menuScroll: {
    maxHeight: 220,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  optionTextGroup: {
    flex: 1,
    gap: 2,
  },
  optionLabel: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  optionCode: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 11,
    lineHeight: 14,
    ...TABULAR_NUMS,
  },
  activeDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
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
  disabled: {
    opacity: 0.65,
  },
});
