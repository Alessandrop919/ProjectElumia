// First Light native barcode scanner view with camera-only permission handling: US-0032 AC-6.
import {
  type BarcodeScanningResult,
  type BarcodeType,
  CameraView,
  useCameraPermissions,
} from 'expo-camera';
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { ScannerViewProps } from '@/features/nutrition/ScannerView';
import { useTheme } from '@/features/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { TextField } from '@/ui/primitives/TextField';
import { LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const SUPPORTED_BARCODE_TYPES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e'];
const BARCODE_RE = /^(?:\d{8}|\d{12}|\d{13}|\d{14})$/;
const INVALID_BARCODE_MESSAGE = 'Enter an 8, 12, 13, or 14-digit EAN/UPC barcode.';
const VIEWFINDER_HEIGHT = 240;
const RETICLE_HEIGHT = 112;

export function ScannerView({
  onBarcodeDetected,
  paused = false,
  lookupLoading = false,
  onSearchByName,
  onCreateCustomFood,
}: ScannerViewProps) {
  const { palette, derived } = useTheme().firstLight;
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

  const renderActionBar = (showEnableCamera: boolean) => (
    <View style={styles.actionRow}>
      {showEnableCamera ? (
        <Button
          label="Enable camera"
          variant="primary"
          size="md"
          testID="scanner-enable-camera-button"
          onPress={() => void requestPermission()}
        />
      ) : null}

      <Button
        label={manualOpen ? 'Hide EAN/UPC' : 'Enter EAN/UPC manually'}
        variant="secondary"
        size="md"
        testID="scanner-manual-toggle-button"
        onPress={() => setManualOpen((prev) => !prev)}
      />

      <Button
        label="Search by name"
        variant="ghost"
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
  );

  const renderManualPanel = () => {
    if (!manualOpen) {
      return null;
    }

    return (
      <View
        testID="scanner-manual-panel"
        style={[styles.manualPanel, { borderTopColor: derived.line }]}
      >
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
          onSubmitEditing={handleManualSubmit}
          editable={!lookupLoading}
          testID="scanner-manual-input"
        />

        <Button
          label="Lookup barcode"
          size="md"
          loading={lookupLoading}
          testID="scanner-manual-submit-button"
          onPress={handleManualSubmit}
        />
      </View>
    );
  };

  if (permission === null && !cameraUnavailable) {
    return (
      <View
        testID="scanner-permission-loading-card"
        style={[styles.card, { backgroundColor: derived.glass, borderColor: derived.line }]}
      >
        <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
          Camera scanner
        </Text>
        <SkeletonGroup
          testID="scanner-permission-skeleton"
          label="Checking camera permission"
          style={styles.skeletonGroup}
        >
          <Skeleton height={VIEWFINDER_HEIGHT} radius="control" />
          <Skeleton width="72%" height={18} />
        </SkeletonGroup>
        {renderActionBar(false)}
        {renderManualPanel()}
      </View>
    );
  }

  if (cameraUnavailable || !permission?.granted) {
    const canAskAgain = Boolean(!cameraUnavailable && permission && permission.canAskAgain !== false);
    const heading = cameraUnavailable ? 'Camera unavailable' : 'Camera access';
    const fallbackMessage = cameraUnavailable
      ? 'Camera hardware is unavailable on this device. Enter an EAN/UPC barcode manually or search by name.'
      : canAskAgain
        ? 'Allow camera access to scan EAN/UPC food barcodes, or use one of the options below.'
        : 'Camera permission is denied. Enter an EAN/UPC barcode manually, search by name, or create a custom food.';

    return (
      <View
        testID="scanner-fallback-card"
        style={[styles.card, { backgroundColor: derived.glass, borderColor: derived.line }]}
      >
        <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
          {heading}
        </Text>
        <Text testID="scanner-fallback-message" style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>
          {fallbackMessage}
        </Text>
        {renderActionBar(canAskAgain)}
        {renderManualPanel()}
      </View>
    );
  }

  return (
    <View
      testID="scanner-camera-card"
      style={[styles.card, { backgroundColor: derived.glass, borderColor: derived.line }]}
    >
      <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
        Camera scanner
      </Text>

      <View
        style={[
          styles.viewfinderBox,
          { borderColor: derived.line, backgroundColor: derived.glass },
        ]}
      >
        {isFocused ? (
          <CameraView
            testID="scanner-camera-view"
            accessibilityLabel="Barcode camera viewfinder"
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: SUPPORTED_BARCODE_TYPES }}
            onBarcodeScanned={paused ? undefined : handleBarCodeScanned}
            onMountError={() => setCameraUnavailable(true)}
          />
        ) : (
          <View testID="scanner-camera-unmounted" style={styles.blurredOverlay}>
            <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
              Camera paused while screen is inactive
            </Text>
          </View>
        )}

        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.reticleLayer]}>
          <View style={[styles.reticleBox, { borderColor: palette.halo }]} />
        </View>
      </View>

      <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
        Align an EAN-13, EAN-8, UPC-A, or UPC-E barcode within the frame.
      </Text>

      {renderActionBar(false)}
      {renderManualPanel()}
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
  skeletonGroup: {
    gap: SPACING.md,
  },
  viewfinderBox: {
    position: 'relative',
    width: '100%',
    height: VIEWFINDER_HEIGHT,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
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
    paddingHorizontal: SPACING.lg,
  },
  reticleLayer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  reticleBox: {
    width: '72%',
    height: RETICLE_HEIGHT,
    borderWidth: LINE_WIDTH,
    borderStyle: 'dashed',
    borderRadius: RADIUS.control,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  manualPanel: {
    borderTopWidth: LINE_WIDTH,
    paddingTop: SPACING.md,
    gap: SPACING.md,
  },
});
