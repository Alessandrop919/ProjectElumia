import type { WorkoutTemplateWriteRequest } from '@elumia/api-client';
import { getWorkoutTemplate, updateWorkoutTemplate } from '@elumia/api-client';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';

import { TemplateEditorScreen } from '@/features/workouts/TemplateEditorScreen';
import { apiClient } from '@/lib/api';

export default function EditTemplateScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();
  const templateId = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';
  const detailHref = `/(app)/workouts/templates/${templateId}`;

  const loadDraft = useCallback(async () => {
    const result = await getWorkoutTemplate({
      client: apiClient,
      path: { template_id: templateId },
    });
    if (result.response?.status === 401) {
      return null;
    }
    if (!result.data) {
      throw result.error;
    }
    return result.data;
  }, [templateId]);

  return (
    <TemplateEditorScreen
      key={templateId}
      testID="edit-template-screen"
      title="Edit template"
      discardTitle="Discard your changes?"
      discardBody="The saved template stays as it was."
      loadDraft={loadDraft}
      save={(body: WorkoutTemplateWriteRequest) =>
        updateWorkoutTemplate({ client: apiClient, path: { template_id: templateId }, body })
      }
      // dismissTo returns to the detail below; from a direct URL it replaces the editor.
      onSaved={() => router.dismissTo(detailHref as Href)}
      fallbackHref={detailHref}
    />
  );
}
