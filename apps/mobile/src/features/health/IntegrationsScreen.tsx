import {
  deleteHealthData,
  getSamsungHealthIntegration,
  type SamsungHealthIntegrationResponse,
} from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { TelemetryTag } from '@/components/TelemetryTag';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { ConfirmModal } from '@/features/workouts/ConfirmModal';
import { apiClient } from '@/lib/api';

import { CONSENT_ERROR, SUPERSEDED_MESSAGE, useSamsungImport } from './useSamsungImport';

const LOAD_ERROR = 'Unable to load your integrations. Check your connection and try again.';
const DELETE_ERROR = 'Unable to delete imported data. Check your connection and try again.';
const CONSENT_HREF = '/(app)/profile/integrations/consent' as Href;

function formatTimestamp(iso: string | null): string {
  if (!iso) {
    return '—';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} · ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function IntegrationsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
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

  return (
    <ScreenContainer
      centered={false}
      title="Integrations"
      subtitle="Bring your workout history from other apps."
      testID="integrations-screen"
    >
      <Button
        label="Back"
        variant="ghost"
        size="sm"
        testID="integrations-back"
        onPress={() => router.back()}
        style={styles.back}
      />

      <ErrorBanner message={loadError} onRetry={() => void load()} testID="integrations-error" />

      {data === null && !loadError ? (
        <View style={styles.loading} testID="integrations-loading">
          <ActivityIndicator size="small" color={colors.brandAmber} />
        </View>
      ) : null}

      {data ? (
        <ObservatoryCard
          code="SAMSUNG HEALTH"
          testID="integrations-samsung-card"
          headerRight={
            <TelemetryTag
              label="consent"
              value={data.consented_at ? 'given' : 'none'}
              tone={data.consented_at ? 'amber' : 'muted'}
              testID="integrations-consent-tag"
            />
          }
        >
          {empty ? (
            <Text style={[styles.body, { color: colors.inkSecondary }]} testID="integrations-empty">
              No data imported yet
            </Text>
          ) : null}
          <Text style={[styles.meta, { color: colors.inkPrimary }]} testID="integrations-last-import">
            Last import: {formatTimestamp(data.last_import_at)}
          </Text>
          <Text style={[styles.meta, { color: colors.inkPrimary }]} testID="integrations-count">
            Imported activities: {data.external_activity_count}
          </Text>
          <Text style={[styles.meta, { color: colors.inkPrimary }]} testID="integrations-archived-count">
            Archived records: {data.archived_record_count}
          </Text>

          {canImport ? (
            <Button
              label="Import"
              loading={importing}
              disabled={deleting}
              testID="integrations-import"
              onPress={pressImport}
            />
          ) : (
            <Text style={[styles.body, { color: colors.inkSecondary }]} testID="integrations-ios-note">
              Importing runs on Android or Web. Your imported activities are shown here on iOS too.
            </Text>
          )}

          {state.status === 'reading' ? (
            <Text style={[styles.body, { color: colors.inkSecondary }]}>Reading the export…</Text>
          ) : null}
          {state.status === 'uploading' || state.status === 'cancelled' ? (
            <View style={styles.result} testID="integrations-progress">
              <Text
                style={[styles.meta, { color: colors.inkPrimary }]}
                accessibilityRole="progressbar"
                accessibilityLabel={`Import progress: ${state.progress.committed} of ${state.progress.total} chunks`}
                accessibilityValue={{ min: 0, max: state.progress.total, now: state.progress.committed }}
                testID="integrations-progress-overall"
              >
                {state.status === 'cancelled' ? 'Import cancelled' : 'Importing'}: {state.progress.committed} of{' '}
                {state.progress.total} chunks
              </Text>
              {state.progress.categories.map((row) => (
                <Text
                  key={row.category}
                  style={[styles.meta, { color: colors.inkSecondary }]}
                  accessibilityLabel={`${row.category}: ${row.committed} of ${row.total} chunks`}
                  testID={`integrations-progress-${row.category}`}
                >
                  {row.category}: {row.committed}/{row.total}
                </Text>
              ))}
              {state.status === 'uploading' ? (
                <Button
                  label="Cancel"
                  variant="ghost"
                  size="sm"
                  accessibilityLabel="Cancel import"
                  testID="integrations-cancel"
                  onPress={importer.cancel}
                />
              ) : (
                <Text style={[styles.body, { color: colors.inkSecondary }]} testID="integrations-cancelled">
                  Progress is saved. Press Import to resume from the first missing chunk.
                </Text>
              )}
            </View>
          ) : null}
          {state.status === 'superseded' ? (
            <ErrorBanner message={SUPERSEDED_MESSAGE} testID="integrations-superseded" />
          ) : null}

          {state.status === 'error' ? (
            <ErrorBanner
              message={state.consentRequired ? CONSENT_ERROR : state.message}
              onRetry={() => (state.consentRequired ? pressImport() : void importer.start())}
              testID="integrations-import-error"
            />
          ) : null}

          {state.status === 'done' ? (
            <View style={styles.result} testID="integrations-import-result">
              {state.result.categories.map((row) => (
                <Text
                  key={row.category}
                  style={[styles.meta, { color: colors.inkPrimary }]}
                  testID={`integrations-result-${row.category}`}
                >
                  {row.category} · Added: {row.added} · Updated: {row.updated} · Unchanged: {row.unchanged} ·
                  Skipped: {row.skipped}
                </Text>
              ))}
              {state.result.notSent > 0 ? (
                <Text style={[styles.meta, { color: colors.inkSecondary }]} testID="integrations-result-not-sent">
                  Too large to send: {state.result.notSent}
                </Text>
              ) : null}
            </View>
          ) : null}

          <ErrorBanner
            message={deleteError}
            onDismiss={() => setDeleteError(null)}
            testID="integrations-delete-error"
          />
          <Button
            label="Delete imported data"
            variant="danger"
            loading={deleting}
            disabled={importing || empty}
            testID="integrations-delete"
            onPress={() => setConfirmVisible(true)}
          />
        </ObservatoryCard>
      ) : null}

      <ConfirmModal
        visible={confirmVisible}
        code="DELETE // IMPORTED DATA"
        title="Delete imported data?"
        body="This permanently deletes everything imported from Samsung Health. Your consent and your Elumia workouts are kept."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setConfirmVisible(false)}
        testIDPrefix="integrations-delete-confirm"
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start' },
  loading: { alignItems: 'center', paddingVertical: 32 },
  body: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  meta: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 12,
    lineHeight: 17,
    ...TABULAR_NUMS,
  },
  result: { gap: 2 },
});
