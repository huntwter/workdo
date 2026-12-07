import { useCallback, useEffect, useRef, useState } from 'react';

export function useAsyncResource<T>(
  fetcher: () => Promise<T>,
  enabled = true
) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const reload = useCallback(async (isRefresh = false) => {
    if (!enabled) return;
    if (isRefresh) {
      setRefreshing(true);
    }
    setError(null);
    try {
      const next = await fetcherRef.current();
      setData(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    fetcherRef
      .current()
      .then((next) => {
        if (!active) return;
        setData(next);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Request failed');
      })
      .finally(() => {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      });

    return () => {
      active = false;
    };
  }, [enabled]);

  return { data, setData, loading, refreshing, error, reload };
}
