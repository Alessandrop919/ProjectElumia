import type { WorkoutTemplateWriteRequest } from '@elumia/api-client';
import {
  createWorkoutTemplate,
  getWorkout,
  getWorkoutTemplate,
  listWorkoutTemplates,
} from '@elumia/api-client';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';

import {
  DraftNotFoundError,
  draftFromSession,
  findFreeCopyName,
} from '@/features/workouts/template-form';
import { TemplateEditorScreen } from '@/features/workouts/TemplateEditorScreen';
import { apiClient } from '@/lib/api';

export default function NewTemplateScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ from_template?: string; from_session?: string }>();
  const sourceId = Array.isArray(params.from_template)
    ? params.from_template[0]
    : params.from_template;
  const sessionId = Array.isArray(params.from_session)
    ? params.from_session[0]
    : params.from_session;

  const loadCopy = useCallback(async () => {
    const [source, list] = await Promise.all([
      getWorkoutTemplate({ client: apiClient, path: { template_id: sourceId ?? '' } }),
      listWorkoutTemplates({ client: apiClient }),
    ]);
    if (source.response?.status === 401 || list.response?.status === 401) {
      return null;
    }
    if (!source.data) {
      throw source.error;
    }
    if (!list.data) {
      throw list.error;
    }
    return {
      name: findFreeCopyName(
        source.data.name,
        list.data.map((template) => template.name),
      ),
      exercises: source.data.exercises,
    };
  }, [sourceId]);

  const loadFromSession = useCallback(async () => {
    const source = await getWorkout({
      client: apiClient,
      path: { session_id: sessionId ?? '' },
    });
    if (source.response?.status === 401) {
      return null;
    }
    if (!source.data) {
      if (source.response?.status === 404) {
        throw new DraftNotFoundError('Session not found. It may have been deleted.');
      }
      throw source.error;
    }
    return draftFromSession(source.data);
  }, [sessionId]);

  return (
    <TemplateEditorScreen
      key={`${sourceId}|${sessionId}`}
      testID="new-template-screen"
      title="New template"
      discardTitle="Discard this template?"
      discardBody="What you entered has not been saved."
      loadDraft={sourceId ? loadCopy : sessionId ? loadFromSession : undefined}
      save={(body: WorkoutTemplateWriteRequest) =>
        createWorkoutTemplate({ client: apiClient, body })
      }
      onSaved={(templateId) =>
        router.replace(`/(app)/workouts/templates/${templateId}` as Href)
      }
      fallbackHref="/(app)/workouts?view=templates"
    />
  );
}
