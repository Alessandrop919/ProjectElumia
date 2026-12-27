/**
 * The height the active workout pill takes, so `Toast`, which lives outside the tabs, can
 * clear it at any text size. `0` while no pill shows.
 */
import { useSyncExternalStore } from 'react';

let space = 0;
const listeners = new Set<() => void>();

export function setPillSpace(height: number): void {
  if (height === space) return;
  space = height;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const read = () => space;

export function usePillSpace(): number {
  return useSyncExternalStore(subscribe, read, read);
}
