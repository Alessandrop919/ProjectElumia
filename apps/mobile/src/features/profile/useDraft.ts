import { useCallback, useState } from 'react';

/**
 * Form field that follows the saved value until the user edits it, so a profile
 * update from elsewhere refreshes untouched fields and keeps unsaved edits.
 */
export function useDraft<T extends string>(saved: T): [T, (next: T) => void, () => void] {
  const [draft, setDraft] = useState<T | null>(null);
  const reset = useCallback(() => setDraft(null), []);
  // The saved value caught up, so there is no unsaved edit left to protect.
  if (draft === saved) setDraft(null);
  return [draft ?? saved, (next) => setDraft(next === saved ? null : next), reset];
}
