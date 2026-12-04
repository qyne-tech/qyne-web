import { useCallback } from 'react';
import { useQuery, type QueryKey } from '@tanstack/react-query';
import type { Loadable } from './useArticles';

/** Stands in for a `null` key; never fetched, since the query is disabled. */
const NO_KEY = ['cms', 'none'] as const;

/**
 * One CMS read from the page's query cache, as a settled `Loadable`: a new
 * `key` loads (or answers from memory if it was loaded before), and a `null`
 * key loads nothing yet. After a write the page calls `reload`, which
 * resolves once the fresh value is in; the current value stays on screen
 * until then.
 */
export function useCmsResource<T>(
  key: QueryKey | null,
  load: () => Promise<T>,
): { state: Loadable<T>; reload: () => Promise<void> } {
  const query = useQuery({ queryKey: key ?? NO_KEY, queryFn: load, enabled: key !== null });
  const { refetch } = query;

  const reload = useCallback(async () => {
    if (key !== null) await refetch();
  }, [key, refetch]);

  const state: Loadable<T> =
    key === null || query.status === 'pending'
      ? { status: 'loading' }
      : query.status === 'error'
        ? { status: 'error' }
        : { status: 'ready', data: query.data };
  return { state, reload };
}
