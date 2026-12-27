// First Light web barcode view: manual EAN/UPC entry without importing expo-camera: US-0032 AC-6.
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { ScannerViewProps } from '@/features/nutrition/ScannerView';
import { useTheme } from '@/features/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { TextField } from '@/ui/primitives/TextField';
import { LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const BARCODE_RE = /^(?:\d{8}|\d{12}|\d{13}|\d{14})$/;
const INVALID_BARCODE_MESSAGE = 'Enter an 8, 12, 13, or 14-digit EAN/UPC barcode.';

export function ScannerView({
  onBarcodeDetected,
  lookupLoading = false,
  onSearchByName,
  onCreateCustomFood,
}: ScannerViewProps) {
  const { palette, derived } = useTheme().firstLight;
  const [manualBarcode, setManualBarcode] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  const handleSubmit = () => {
    if (lookupLoading) {
      return;
    }
    const trimmed = manualBarcode.trim();
    if (!BARCODE_RE.test(trimmed)) {
      setManualError(INVALID_BARCODE_MESSAGE);
      return;
    }
    setManualError(null);
    onBarcodeDetected(trimmed);
  };

  return (
    <View
      testID="scanner-web-card"
      style={[styles.card, { backgroundColor: derived.glass, borderColor: derived.line }]}
    >
      <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
        Enter barcode
      </Text>

      <Text testID="scanner-web-notice" style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>
        Camera barcode scanning is unavailable on Web. Enter an EAN/UPC barcode below or search by name.
      </Text>

      <TextField
        label="Barcode (EAN / UPC)"
        keyboardType="number-pad"
        placeholder="e.g. 4006381333931"
        helperText="8, 12, 13, or 14 digits"
        clearable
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
        label="Lookup barcode"
        size="md"
        loading={lookupLoading}
        testID="scanner-manual-submit-button"
        onPress={handleSubmit}
      />

      <View style={styles.actionRow}>
        <Button
          label="Search by name"
          variant="secondary"
          size="md"
          testID="scanner-search-by-name-button"
          onPress={onSearchByName}
        />

        <Button
          label="Create custom food"
          variant="ghost"
          size="md"
          testID="scanner-create-custom-food-button"
          onPress={onCreateCustomFood}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: SPACING.md,
    padding: SPACING.xl,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.card,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
});
