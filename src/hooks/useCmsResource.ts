import { useCallback, useEffect, useRef, useState } from 'react';
import type { Loadable } from './useArticles';

/**
 * One CMS read, as a settled `Loadable`, keyed: a new `key` loads again, and a
 * `null` key loads nothing yet. Not cached: after a write the page calls
 * `reload`, which resolves once the fresh value is in, and the current value
 * stays on screen until then. Only the latest request may set the state.
 */
export function useCmsResource<T>(
  key: string | null,
  load: () => Promise<T>,
): { state: Loadable<T>; reload: () => Promise<void> } {
  const [state, setState] = useState<{ key: string; value: Loadable<T> }>();
  const latestRequest = useRef(0);
  const loadRef = useRef(load);

  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  const run = useCallback(async (forKey: string) => {
    const request = ++latestRequest.current;
    const value: Loadable<T> = await loadRef.current().then(
      (data) => ({ status: 'ready', data }),
      () => ({ status: 'error' }),
    );
    if (request === latestRequest.current) setState({ key: forKey, value });
  }, []);

  useEffect(() => {
    if (key !== null) void run(key);
  }, [key, run]);

  const reload = useCallback(async () => {
    if (key !== null) await run(key);
  }, [key, run]);

  return { state: state?.key === key ? state.value : { status: 'loading' }, reload };
}
