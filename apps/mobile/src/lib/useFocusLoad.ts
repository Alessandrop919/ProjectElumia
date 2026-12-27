import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { parseApiError } from '@/lib/api-error';

/** What a generated API client call resolves to. */
interface RequestResult<T> {
  data?: T;
  error?: unknown;
  response?: { status: number };
}

/**
 * Loads screen data on every focus; the latest request wins, and an error keeps the data.
 * A new `request` identity loads again, so memoize it (`useCallback` or module level).
 */
export function useFocusLoad<T>(
  request: () => Promise<RequestResult<T>>,
  errorMessage: string,
) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const current = ++requestRef.current;
    try {
      const result = await request();
      if (current !== requestRef.current) {
        return;
      }
      if (result.data !== undefined) {
        setData(result.data);
        setError(null);
      } else if (result.response?.status !== 401) {
        setError(parseApiError(result.error, errorMessage).message);
      }
    } catch (err) {
      if (current === requestRef.current) {
        setError(parseApiError(err, errorMessage).message);
      }
    } finally {
      if (current === requestRef.current) {
        setLoading(false);
      }
    }
  }, [request, errorMessage]);

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(load);
    }, [load]),
  );

  const retry = () => {
    setError(null);
    setLoading(true);
    void load();
  };

  // `reload` is stable and keeps the data on screen, for changes made outside this screen.
  return { data, loading, error, retry, reload: load };
}
