// Template new and edit routes: loading, saving, and the discard guard around
// `TemplateEditorView`. US-0033 AC-6, AC-7, AC-11.
import type { WorkoutTemplateDetailResponse, WorkoutTemplateWriteRequest } from '@elumia/api-client';
import { type Href, Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { parseApiError } from '@/lib/api-error';
import { Dialog } from '@/ui/primitives/Dialog';

import { DraftNotFoundError, EMPTY_DRAFT, type TemplateDraft } from './template-form';
import { TemplateEditorView } from './TemplateEditorView';

export interface TemplateEditorScreenProps {
  testID: string;
  title: string;
  discardTitle: string;
  discardBody: string;
  /**
   * Builds the starting values; omitted for an empty form. `null` means a 401: the session handler
   * takes over, so nothing is shown. Must be referentially stable.
   */
  loadDraft?: () => Promise<TemplateDraft | null>;
  save: (payload: WorkoutTemplateWriteRequest) => Promise<{
    data?: WorkoutTemplateDetailResponse;
    error?: unknown;
    response?: Response;
  }>;
  onSaved: (templateId: string) => void;
  /** Where Back goes when there is no screen below (direct URL). */
  fallbackHref: string;
}

const SAVE_ERROR = 'Unable to save template. Check your connection and try again.';
const LOAD_ERROR = 'Unable to load template. Check your connection and try again.';

/** Give it a `key` per source: the form is seeded once. */
export function TemplateEditorScreen({
  testID,
  title,
  discardTitle,
  discardBody,
  loadDraft,
  save,
  onSaved,
  fallbackHref,
}: TemplateEditorScreenProps) {
  const router = useRouter();
  const { me } = useAuth();
  const unitSystem = me?.profile?.unit_system ?? 'metric';

  const [draft, setDraft] = useState<TemplateDraft | null>(loadDraft ? null : EMPTY_DRAFT);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [discardVisible, setDiscardVisible] = useState(false);
  const inFlightRef = useRef(false);
  const navigatingRef = useRef(false);

  useEffect(() => {
    if (!loadDraft) {
      return;
    }
    // A retry or another source drops the answer of the request before it.
    let cancelled = false;
    void (async () => {
      try {
        const loaded = await loadDraft();
        if (!cancelled && loaded) {
          setDraft(loaded);
        }
      } catch (err) {
        if (cancelled) {
          return;
        }
        if (err instanceof DraftNotFoundError) {
          setNotFound(err.message);
        } else {
          setLoadError(parseApiError(err, LOAD_ERROR).message);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadDraft, attempt]);

  useFocusEffect(
    useCallback(() => {
      // react-native-web has no BackHandler and logs an error when it is used.
      if (Platform.OS === 'web') {
        return;
      }
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        // A save in flight: swallow Back, there is nothing safe to offer yet.
        if (inFlightRef.current) {
          return true;
        }
        if (!dirty || navigatingRef.current) {
          return false;
        }
        setDiscardVisible(true);
        return true;
      });
      return () => subscription.remove();
    }, [dirty]),
  );

  const handleSave = async (payload: WorkoutTemplateWriteRequest) => {
    if (inFlightRef.current || navigatingRef.current) {
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    setSaveError(null);

    try {
      const result = await save(payload);
      if (result.data) {
        navigatingRef.current = true;
        onSaved(result.data.id);
        return;
      }
      if (result.response?.status !== 401) {
        setSaveError(parseApiError(result.error, SAVE_ERROR).message);
      }
    } catch (err) {
      setSaveError(parseApiError(err, SAVE_ERROR).message);
    } finally {
      if (!navigatingRef.current) {
        inFlightRef.current = false;
        setSubmitting(false);
      }
    }
  };

  const leave = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(fallbackHref as Href);
    }
  };

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: !dirty && !submitting }} />
      <TemplateEditorView
        testID={testID}
        title={title}
        unitSystem={unitSystem}
        draft={draft}
        notFound={notFound}
        loadError={loadError}
        onRetryLoad={() => {
          setLoadError(null);
          setAttempt((previous) => previous + 1);
        }}
        submitting={submitting}
        saveError={saveError}
        onDismissSaveError={() => setSaveError(null)}
        onSave={(payload) => void handleSave(payload)}
        onDirtyChange={setDirty}
        onBack={() => {
          if (dirty) {
            setDiscardVisible(true);
            return;
          }
          leave();
        }}
      />
      <Dialog
        testID="template-discard-changes"
        visible={discardVisible}
        title={discardTitle}
        message={discardBody}
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        onCancel={() => setDiscardVisible(false)}
        onConfirm={() => {
          setDiscardVisible(false);
          leave();
        }}
      />
    </>
  );
}
