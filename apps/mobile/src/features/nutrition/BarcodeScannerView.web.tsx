import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import type { BarcodeScannerViewProps } from '@/features/nutrition/BarcodeScannerView';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES } from '@/features/theme/tokens';

const BARCODE_RE = /^(?:\d{8}|\d{12}|\d{13}|\d{14})$/;
const INVALID_BARCODE_MESSAGE = 'Enter an 8, 12, 13, or 14-digit EAN/UPC barcode.';

export function BarcodeScannerView({
  onBarcodeDetected,
  lookupLoading = false,
  onSearchByName,
  onCreateCustomFood,
}: BarcodeScannerViewProps) {
  const { colors } = useTheme();
  const [manualBarcode, setManualBarcode] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  const handleSubmit = () => {
    const trimmed = manualBarcode.trim();
    if (!BARCODE_RE.test(trimmed)) {
      setManualError(INVALID_BARCODE_MESSAGE);
      return;
    }
    setManualError(null);
    onBarcodeDetected(trimmed);
  };

  return (
    <ObservatoryCard
      code="SCN.01 // MANUAL BARCODE"
      telemetry="WEB INPUT"
      testID="scanner-web-card"
    >
      <Text testID="scanner-web-notice" style={[styles.bodyText, { color: colors.inkSecondary }]}>
        Camera barcode scanning is unavailable on Web. Enter an EAN/UPC barcode below or search by name.
      </Text>

      <FormField
        label="Barcode (EAN / UPC)"
        variant="boxed"
        monospace
        keyboardType="number-pad"
        placeholder="e.g. 4006381333931"
        helperText="8, 12, 13, or 14 digits"
        value={manualBarcode}
        onChangeText={(text) => {
          setManualBarcode(text);
          if (manualError) {
            setManualError(null);
          }
        }}
        error={manualError}
        returnKeyType="search"
        onSubmitEditing={handleSubmit}
        editable={!lookupLoading}
        testID="scanner-manual-input"
      />

      <Button
        label="Lookup Barcode"
        size="sm"
        loading={lookupLoading}
        testID="scanner-manual-submit-button"
        onPress={handleSubmit}
      />

      <View style={styles.actionRow}>
        <Button
          label="Search by Name"
          variant="secondary"
          size="sm"
          testID="scanner-search-by-name-button"
          onPress={onSearchByName}
        />

        <Button
          label="+ Create Custom Food"
          variant="ghost"
          size="sm"
          testID="scanner-create-custom-food-button"
          onPress={onCreateCustomFood}
        />
      </View>
    </ObservatoryCard>
  );
}

const styles = StyleSheet.create({
  bodyText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});
