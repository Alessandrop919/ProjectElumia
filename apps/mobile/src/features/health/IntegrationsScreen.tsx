// First Light Integrations: US-0034 AC-4, AC-5, AC-6, AC-8, AC-9.
import {
  deleteHealthData,
  getSamsungHealthIntegration,
  type SamsungHealthIntegrationResponse,
} from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { Button } from '@/ui/primitives/Button';
import { Dialog } from '@/ui/primitives/Dialog';
import { Icon } from '@/ui/primitives/Icon';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { Screen } from '@/ui/shell/Screen';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

import { ImportStatus } from './ImportStatus';
import { useSamsungImport } from './useSamsungImport';

const LOAD_ERROR = 'Unable to load your integrations. Check your connection and try again.';
const DELETE_ERROR = 'Unable to delete imported data. Check your connection and try again.';
const CONSENT_HREF = '/(app)/profile/integrations/consent' as Href;

function formatTimestamp(iso: string | null): string {
  const date = new Date(iso ?? '');
  if (Number.isNaN(date.getTime())) {
    return iso || '—';
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  const day = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${day} · ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function IntegrationsScreen() {
  const router = useRouter();
  const { palette, spectrum } = useTheme().firstLight;
  const importer = useSamsungImport();
  const [data, setData] = useState<SamsungHealthIntegrationResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const requestRef = useRef(0);
  // Set when Import sent the user to the consent screen: accepting it continues the import.
  const awaitingConsentRef = useRef(false);

  const { start: startImport } = importer;

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    setLoadError(null);
    try {
      const result = await getSamsungHealthIntegration({ client: apiClient });
      if (request !== requestRef.current) {
        return;
      }
      if (result.data) {
        setData(result.data);
        if (awaitingConsentRef.current) {
          awaitingConsentRef.current = false;
          if (result.data.consented_at) {
            void startImport();
          }
        }
        return;
      }
      if (result.response?.status !== 401) {
        setLoadError(parseApiError(result.error, LOAD_ERROR).message);
      }
    } catch (err) {
      if (request === requestRef.current) {
        setLoadError(parseApiError(err, LOAD_ERROR).message);
      }
    }
  }, [startImport]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // The entry (last import, count, Delete) must reflect the import that just finished.
  const importDone = importer.state.status === 'done';
  useEffect(() => {
    if (importDone) {
      void Promise.resolve().then(load);
    }
  }, [importDone, load]);

  // iOS has no live regions; web and Android announce the region around the error.
  useEffect(() => {
    if (deleteError && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(deleteError, { queue: true });
    }
  }, [deleteError]);

  const pressImport = () => {
    if (!data) {
      return;
    }
    if (!data.consented_at) {
      // Web only opens the file chooser right after a user click: there the user presses Import
      // again once consent is saved.
      awaitingConsentRef.current = Platform.OS !== 'web';
      router.push(CONSENT_HREF);
      return;
    }
    void importer.start();
  };

  const confirmDelete = async () => {
    setConfirmVisible(false);
    setDeleting(true);
    setDeleteError(null);
    try {
      const result = await deleteHealthData({ client: apiClient });
      if (result.response?.status === 401) {
        return;
      }
      if (result.error || !result.response?.ok) {
        setDeleteError(parseApiError(result.error, DELETE_ERROR).message);
        return;
      }
      importer.reset();
      await load();
    } catch (err) {
      setDeleteError(parseApiError(err, DELETE_ERROR).message);
    } finally {
      setDeleting(false);
    }
  };

  const { state } = importer;
  const importing = state.status === 'reading' || state.status === 'uploading';
  const canImport = Platform.OS !== 'ios';
  const empty =
    data !== null &&
    data.external_activity_count === 0 &&
    data.archived_record_count === 0 &&
    !data.last_import_at;

  const secondary = [TYPE_ROLES.body, { color: palette.inkSecondary }];
  const rows = data
    ? [
        {
          testID: 'integrations-last-import',
          label: 'Last import',
          value: formatTimestamp(data.last_import_at),
        },
        {
          testID: 'integrations-count',
          label: 'Activities',
          value: data.external_activity_count.toLocaleString('en-US'),
        },
        {
          testID: 'integrations-archived-count',
          label: 'Archived records',
          value: data.archived_record_count.toLocaleString('en-US'),
        },
      ]
    : [];

  return (
    <Screen testID="integrations-screen">
      <View style={styles.header}>
        <IconButton
          testID="integrations-back"
          icon="back"
          label="Back to profile"
          onPress={() => router.back()}
        />
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.title, styles.fill, { color: palette.ink }]}
        >
          Integrations
        </Text>
      </View>

      <LoadError message={loadError} onRetry={() => void load()} testID="integrations-error" />

      {data === null && !loadError ? (
        <SkeletonGroup
          testID="integrations-loading"
          label="Loading your integrations"
          style={styles.section}
        >
          <Skeleton width="55%" height={27} radius="pill" />
          <Skeleton height={88} />
          <Skeleton height={44} radius="pill" />
        </SkeletonGroup>
      ) : null}

      {data ? (
        <View testID="integrations-samsung-card" style={styles.section}>
          <View style={styles.spread}>
            <View style={styles.heading}>
              <Icon name="integrations" color={palette.inkSecondary} />
              <Text
                accessibilityRole="header"
                style={[TYPE_ROLES.heading, styles.shrink, { color: palette.ink }]}
              >
                Samsung Health
              </Text>
            </View>
            <Text testID="integrations-consent-tag-text" style={secondary}>
              {data.consented_at ? 'Consent given' : 'Consent not given'}
            </Text>
          </View>

          {empty ? (
            <Text testID="integrations-empty" style={secondary}>
              No data imported yet
            </Text>
          ) : null}
          <View>
            {rows.map(({ testID, label, value }) => (
              <View key={testID} style={styles.spread}>
                <Text style={secondary}>{label}</Text>
                <Text testID={testID} style={[TYPE_ROLES.value, { color: palette.ink }]}>
                  {value}
                </Text>
              </View>
            ))}
          </View>

          {canImport ? (
            <Button
              label="Import"
              loading={importing}
              disabled={deleting}
              testID="integrations-import"
              onPress={pressImport}
            />
          ) : (
            <Text testID="integrations-ios-note" style={secondary}>
              Importing runs on Android or Web. Your imported activities are shown here on iOS too.
            </Text>
          )}

          <ImportStatus
            state={state}
            onCancel={importer.cancel}
            onRetry={() =>
              state.status === 'error' && state.consentRequired
                ? pressImport()
                : void importer.start()
            }
          />

          {/* Mounted before its text, so that the error is announced. */}
          <View
            collapsable={false}
            role="status"
            aria-live="polite"
            style={!deleteError && styles.outOfFlow}
          >
            {deleteError ? (
              <View testID="integrations-delete-error" style={styles.header}>
                <Text
                  testID="integrations-delete-error-message"
                  style={[TYPE_ROLES.body, styles.fill, { color: spectrum.dangerText }]}
                >
                  {deleteError}
                </Text>
                <IconButton
                  testID="integrations-delete-error-dismiss"
                  icon="close"
                  label="Dismiss error"
                  onPress={() => setDeleteError(null)}
                />
              </View>
            ) : null}
          </View>

          <Button
            label="Delete imported data"
            variant="danger"
            loading={deleting}
            disabled={importing || empty}
            testID="integrations-delete"
            onPress={() => setConfirmVisible(true)}
          />
        </View>
      ) : null}

      <Dialog
        testID="integrations-delete-confirm"
        visible={confirmVisible}
        title="Delete imported data?"
        message="This permanently deletes everything imported from Samsung Health. Your consent and your Elumia workouts are kept."
        cancelLabel="Cancel"
        confirmLabel="Delete"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setConfirmVisible(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  fill: {
    flexGrow: 1,
    flexShrink: 1,
  },
  section: {
    gap: SPACING.md,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: SPACING.sm,
  },
  shrink: {
    flexShrink: 1,
  },
  // Wraps at large text sizes instead of clipping.
  spread: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  outOfFlow: {
    position: 'absolute',
  },
});
