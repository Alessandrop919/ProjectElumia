import type { WorkoutTemplateWriteRequest } from '@elumia/api-client';
import {
  createWorkoutTemplate,
  getWorkoutTemplate,
  listWorkoutTemplates,
} from '@elumia/api-client';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';

import { findFreeCopyName, TemplateEditorScreen } from '@/features/workouts/TemplateEditor';
import { apiClient } from '@/lib/api';

export default function NewTemplateScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ from_template?: string }>();
  const sourceId = Array.isArray(params.from_template)
    ? params.from_template[0]
    : params.from_template;

  const loadCopy = useCallback(async () => {
    const [source, list] = await Promise.all([
      getWorkoutTemplate({ client: apiClient, path: { template_id: sourceId ?? '' } }),
      listWorkoutTemplates({ client: apiClient }),
    ]);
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

  return (
    <TemplateEditorScreen
      testID="new-template-screen"
      kicker={sourceId ? 'TEMPLATE // DUPLICATE' : 'TEMPLATE // NEW'}
      title="New Template"
      discardTitle="Discard this template?"
      discardBody="What you entered has not been saved."
      loadDraft={sourceId ? loadCopy : undefined}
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
