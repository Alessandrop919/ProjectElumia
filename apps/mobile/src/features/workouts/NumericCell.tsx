import {
  type StyleProp,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

export interface NumericCellProps
  extends Pick<
    TextInputProps,
    | 'testID'
    | 'accessibilityLabel'
    | 'value'
    | 'onChangeText'
    | 'keyboardType'
    | 'placeholder'
    | 'editable'
  > {
  /** Label of the tag on the right of the input; no tag when omitted. */
  unit?: string;
  invalid: boolean;
  /** Column sizing inside the set row. */
  style: StyleProp<ViewStyle>;
}

export function NumericCell({ unit, invalid, style, ...inputProps }: NumericCellProps) {
  const { colors } = useTheme();

  return (
    <View
      style={[
        style,
        styles.cellBox,
        {
          borderColor: invalid ? colors.danger : colors.borderStrong,
          backgroundColor: colors.surface,
        },
      ]}
    >
      <TextInput
        {...inputProps}
        placeholderTextColor={colors.inkMuted}
        style={[styles.cellInput, { color: colors.inkPrimary }]}
      />
      {unit ? (
        <View
          style={[
            styles.cellUnitTag,
            {
              borderLeftColor: colors.hairline,
              backgroundColor: colors.brandAmberTint,
            },
          ]}
        >
          <Text style={[styles.cellUnitText, { color: colors.brandAmber }]}>{unit}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cellBox: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderWidth: 1,
    borderRadius: 2,
    overflow: 'hidden',
    minHeight: 38,
  },
  cellInput: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 6,
    paddingVertical: 7,
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    ...TABULAR_NUMS,
  },
  cellUnitTag: {
    borderLeftWidth: 1,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellUnitText: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 9,
    lineHeight: 12,
    ...TABULAR_NUMS,
  },
});
