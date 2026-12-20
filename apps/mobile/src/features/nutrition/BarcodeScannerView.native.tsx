import {
  type BarcodeScanningResult,
  type BarcodeType,
  CameraView,
  useCameraPermissions,
} from 'expo-camera';
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import type { BarcodeScannerViewProps } from '@/features/nutrition/BarcodeScannerView';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

const SUPPORTED_BARCODE_TYPES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e'];
const BARCODE_RE = /^(?:\d{8}|\d{12}|\d{13}|\d{14})$/;
const INVALID_BARCODE_MESSAGE = 'Enter an 8, 12, 13, or 14-digit EAN/UPC barcode.';

export function BarcodeScannerView({
  onBarcodeDetected,
  paused = false,
  lookupLoading = false,
  onSearchByName,
  onCreateCustomFood,
}: BarcodeScannerViewProps) {
  const { colors } = useTheme();
  const isFocused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();

  const [cameraUnavailable, setCameraUnavailable] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualBarcode, setManualBarcode] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const scanLockRef = useRef(false);

  useEffect(() => {
    if (!paused && isFocused) {
      scanLockRef.current = false;
    }
  }, [paused, isFocused]);

  const handleBarCodeScanned = (result: BarcodeScanningResult) => {
    if (!isFocused || paused || scanLockRef.current) {
      return;
    }
    const code = result.data?.trim() ?? '';
    if (!code) {
      return;
    }
    scanLockRef.current = true;
    onBarcodeDetected(code);
  };

  const handleManualSubmit = () => {
    const trimmed = manualBarcode.trim();
    if (!BARCODE_RE.test(trimmed)) {
      setManualError(INVALID_BARCODE_MESSAGE);
      return;
    }
    setManualError(null);
    onBarcodeDetected(trimmed);
  };

  const renderActionBar = (showEnableCamera: boolean) => (
    <View style={styles.actionRow}>
      {showEnableCamera ? (
        <Button
          label="Enable Camera"
          variant="primary"
          size="sm"
          testID="scanner-enable-camera-button"
          onPress={() => void requestPermission()}
        />
      ) : null}

      <Button
        label={manualOpen ? 'Hide EAN/UPC' : 'Enter EAN/UPC Manually'}
        variant="secondary"
        size="sm"
        testID="scanner-manual-toggle-button"
        onPress={() => setManualOpen((prev) => !prev)}
      />

      <Button
        label="Search by Name"
        variant="ghost"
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
  );

  const renderManualPanel = () => {
    if (!manualOpen) {
      return null;
    }

    return (
      <View
        testID="scanner-manual-panel"
        style={[styles.manualPanel, { borderTopColor: colors.hairline }]}
      >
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
          onSubmitEditing={handleManualSubmit}
          editable={!lookupLoading}
          testID="scanner-manual-input"
        />

        <Button
          label="Lookup Barcode"
          size="sm"
          loading={lookupLoading}
          testID="scanner-manual-submit-button"
          onPress={handleManualSubmit}
        />
      </View>
    );
  };

  if (permission === null && !cameraUnavailable) {
    return (
      <ObservatoryCard
        code="SCN.01 // CAMERA ACCESS"
        telemetry="CHECKING"
        testID="scanner-permission-loading-card"
      >
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={colors.brandAmber} />
          <Text style={[styles.monoNotice, { color: colors.inkSecondary }]}>
            CHECKING CAMERA PERMISSION...
          </Text>
        </View>
        {renderActionBar(false)}
        {renderManualPanel()}
      </ObservatoryCard>
    );
  }

  if (cameraUnavailable || !permission?.granted) {
    const canAskAgain = Boolean(!cameraUnavailable && permission && permission.canAskAgain !== false);
    const cardCode = cameraUnavailable
      ? 'SCN.01 // CAMERA UNAVAILABLE'
      : 'SCN.01 // CAMERA PERMISSION';
    const cardTelemetry = cameraUnavailable ? 'OFFLINE' : 'DENIED';
    const fallbackMessage = cameraUnavailable
      ? 'Camera hardware is unavailable on this device. Enter an EAN/UPC barcode manually or search by name.'
      : canAskAgain
        ? 'Allow camera access to scan EAN/UPC food barcodes, or use one of the fallback options below.'
        : 'Camera permission is denied. Enter an EAN/UPC barcode manually, search by name, or create a custom food.';

    return (
      <ObservatoryCard code={cardCode} telemetry={cardTelemetry} testID="scanner-fallback-card">
        <Text testID="scanner-fallback-message" style={[styles.bodyText, { color: colors.inkSecondary }]}>
          {fallbackMessage}
        </Text>
        {renderActionBar(canAskAgain)}
        {renderManualPanel()}
      </ObservatoryCard>
    );
  }

  return (
    <ObservatoryCard
      code="SCN.01 // CAMERA VIEWFINDER"
      telemetry={isFocused ? (paused ? 'PAUSED' : 'ACTIVE') : 'BLURRED'}
      testID="scanner-camera-card"
    >
      <View
        style={[
          styles.viewfinderBox,
          { borderColor: colors.hairline, backgroundColor: colors.recessed },
        ]}
      >
        {isFocused ? (
          <CameraView
            testID="scanner-camera-view"
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: SUPPORTED_BARCODE_TYPES }}
            onBarcodeScanned={paused ? undefined : handleBarCodeScanned}
            onMountError={() => setCameraUnavailable(true)}
          />
        ) : (
          <View testID="scanner-camera-unmounted" style={styles.blurredOverlay}>
            <Text style={[styles.monoNotice, { color: colors.inkMuted }]}>CAMERA RELEASED</Text>
          </View>
        )}

        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.reticleLayer]}>
          <View style={[styles.reticleBox, { borderColor: colors.brandAmber }]} />
        </View>
      </View>

      <Text style={[styles.monoNotice, { color: colors.inkSecondary }]}>
        Align an EAN-13, EAN-8, UPC-A, or UPC-E barcode within the reticle.
      </Text>

      {renderActionBar(false)}
      {renderManualPanel()}
    </ObservatoryCard>
  );
}

const styles = StyleSheet.create({
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  bodyText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
  monoNotice: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 12,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  viewfinderBox: {
    position: 'relative',
    width: '100%',
    height: 240,
    borderWidth: 1,
    borderRadius: 2,
    overflow: 'hidden',
  },
  camera: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  blurredOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reticleLayer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  reticleBox: {
    width: '72%',
    height: 112,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 2,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  manualPanel: {
    borderTopWidth: 1,
    paddingTop: 12,
    gap: 10,
  },
});
