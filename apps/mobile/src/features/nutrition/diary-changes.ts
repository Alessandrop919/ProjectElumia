// Tells a mounted diary that entries changed from outside it, such as a toast's Undo on a
// screen that is already gone: US-0032 AC-9/AC-13.
import { useEffect } from 'react';

const listeners = new Set<() => void>();

export function notifyDiaryChanged(): void {
  listeners.forEach((listener) => listener());
}

/** `onChange` must be stable (`useCallback`). */
export function useDiaryChanges(onChange: () => void): void {
  useEffect(() => {
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, [onChange]);
}
