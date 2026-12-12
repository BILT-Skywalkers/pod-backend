import { useCallback, useEffect, useState } from "react";
import { api } from "./api.ts";

/** Loads on mount, and again every `pollMs` if set. Keeps showing old data if a refresh fails. */
export function useApi<T>(path: string, pollMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () =>
      api<T>(path).then(
        (d) => {
          setData(d);
          setError(null);
        },
        (e: Error) => setError(e.message),
      ),
    [path],
  );
  useEffect(() => {
    void load();
    if (!pollMs) return;
    const t = setInterval(() => document.visibilityState === "visible" && void load(), pollMs);
    return () => clearInterval(t);
  }, [load, pollMs]);
  return { data, setData, error, load };
}
