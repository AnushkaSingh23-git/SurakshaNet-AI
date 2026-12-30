import { useCallback, useEffect, useRef, useState } from "react";
import { getErrorMessage } from "../lib/api";

/**
 * Loads data with `fetcher` and keeps it fresh by polling.
 * Polling pauses while the browser tab is hidden and resumes when it is visible again.
 * `fetcher` should be stable (wrap it in useCallback); changing it triggers a reload.
 */
export function usePolling(fetcher, { interval = 15000, onData } = {}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const onDataRef = useRef(onData);
  const requestId = useRef(0);

  useEffect(() => {
    onDataRef.current = onData;
  }, [onData]);

  const refresh = useCallback(
    async ({ silent = false } = {}) => {
      const id = ++requestId.current;
      if (!silent) setRefreshing(true);
      try {
        const result = await fetcher();
        // Ignore answers to requests that a newer one has replaced.
        if (id !== requestId.current) return;
        onDataRef.current?.(result);
        setData(result);
        setError(null);
        setLastUpdated(new Date());
      } catch (err) {
        if (id !== requestId.current) return;
        console.error(err);
        setError(getErrorMessage(err, "Could not load data."));
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [fetcher],
  );

  useEffect(() => {
    const tick = () => {
      if (!document.hidden) refresh({ silent: true });
    };
    // Defer the first load so no state is set synchronously inside the effect.
    const first = setTimeout(() => refresh({ silent: true }), 0);
    const timer = setInterval(tick, interval);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [interval, refresh]);

  return { data, setData, loading, refreshing, error, lastUpdated, refresh };
}
