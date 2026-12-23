import { QueryClient, type QueryKey } from '@tanstack/react-query';
import {
  getFormOptions,
  listMasterRows,
  type FormMetricUnit,
  type FormOption,
  type FormOptions,
  type MasterRow,
  type MetricUnitRow,
} from './exercise-library-api';
import type { UsageDays } from './usage-api';

/**
 * The CMS's data in memory: one TanStack Query cache for the `/cms` page.
 * Data a screen loaded once is still there when the expert comes back to it,
 * and after a write the page marks what changed as stale, which reloads it.
 */

/** The pseudo-master that carries the units each metric allows. */
export const METRIC_UNITS = 'metric_units';

/** Every key the CMS caches under, from one place so a write can invalidate by prefix. */
export const cmsKeys = {
  all: ['cms'] as const,
  articles: (scope: string) => ['cms', 'articles', scope] as const,
  articlesAll: ['cms', 'articles'] as const,
  masters: ['cms', 'masters'] as const,
  /** One master's rows, retired included: a master tab, or a parent column's choices. */
  masterRows: (master: string) => ['cms', 'master-rows', master] as const,
  masterRowsAll: ['cms', 'master-rows'] as const,
  /** One of the exercise form's lists, as `form-options` answers it. */
  formList: (master: string) => ['cms', 'form-list', master] as const,
  formListsAll: ['cms', 'form-list'] as const,
  /** Every form list at once: the full form and the workbook. */
  everyFormList: ['cms', 'every-form-list'] as const,
  /** The exercise sheet's first page for one status tab, search and sort. */
  exercisePage: (params: { statuses: readonly string[]; query: string; sort: string }) =>
    ['cms', 'exercise-page', params] as const,
  /** Usage over some days: every athlete's, or one's. */
  usageSummary: (days: UsageDays, userId: string | null) =>
    ['cms', 'usage-summary', days.from, days.to, userId] as const,
  usageAthletes: (days: UsageDays) => ['cms', 'usage-athletes', days.from, days.to] as const,
  usageEvents: (days: UsageDays, userId: string) =>
    ['cms', 'usage-events', days.from, days.to, userId] as const,
} satisfies Record<string, QueryKey | ((...args: never[]) => QueryKey)>;

/**
 * The page's query client. Nothing refetches on its own: a CMS is edited
 * here, so data only changes when this page writes it, and those writes
 * invalidate what they changed. App usage is the exception, and sets its own
 * `staleTime` (`useUsage`). One retry rides out a blip; a second
 * failure shows the screen's Try again.
 */
export function createCmsQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: Infinity,
        gcTime: Infinity,
        retry: 1,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
      },
    },
  });
}

/** A form list's cached value: a master's options, or the metric-unit pairs. */
export type FormListData = FormOption[] | FormMetricUnit[];

/**
 * Lists asked for in the same tick go out as ONE `form-options` request.
 * TanStack Query asks per key, so the sheet's columns (and an invalidation
 * that refetches several lists at once) would otherwise send one request
 * each. A factory so tests can pass a fake `load`.
 */
export function createFormListBatcher(
  load: (masters: readonly string[]) => Promise<FormOptions> = getFormOptions,
): (master: string) => Promise<FormListData> {
  let waiting: Array<{ master: string; resolve: (data: FormListData) => void; reject: (error: unknown) => void }> = [];

  const flush = (): void => {
    const batch = waiting;
    waiting = [];
    load([...new Set(batch.map((w) => w.master))]).then(
      (answer) =>
        batch.forEach((w) => w.resolve(w.master === METRIC_UNITS ? answer.metricUnits : (answer.masters[w.master] ?? []))),
      (error: unknown) => batch.forEach((w) => w.reject(error)),
    );
  };

  return (master) =>
    new Promise((resolve, reject) => {
      if (waiting.length === 0) queueMicrotask(flush);
      waiting.push({ master, resolve, reject });
    });
}

const fetchFormList = createFormListBatcher();

/** The query for one form list: what a column of the sheet reads. */
export function formListQuery(master: string) {
  return { queryKey: cmsKeys.formList(master), queryFn: () => fetchFormList(master) };
}

/**
 * Every form list in one unfiltered request, for the full form and the
 * workbook. Each list lands in its own cache entry too, so a column reached
 * afterwards finds it loaded. Lists already cached are not asked for again.
 */
export function loadAllFormLists(
  client: QueryClient,
  load: (masters?: readonly string[]) => Promise<FormOptions> = getFormOptions,
): Promise<FormOptions> {
  // `fetchQuery` answers from the cache while it is current, and shares one
  // request between callers that ask at the same time.
  return client.fetchQuery({
    queryKey: cmsKeys.everyFormList,
    queryFn: async () => {
      const all = await load();
      for (const [master, options] of Object.entries(all.masters)) {
        client.setQueryData(cmsKeys.formList(master), options);
      }
      client.setQueryData(cmsKeys.formList(METRIC_UNITS), all.metricUnits);
      return all;
    },
  });
}

/**
 * A master was written: every form list and master read is stale. Lists on
 * screen reload now (in one request, through the batcher); the rest reload
 * when next used.
 */
export function invalidateLibraryLists(client: QueryClient): Promise<void> {
  return Promise.all([
    client.invalidateQueries({ queryKey: cmsKeys.formListsAll }),
    client.invalidateQueries({ queryKey: cmsKeys.everyFormList }),
    client.invalidateQueries({ queryKey: cmsKeys.masterRowsAll }),
  ]).then(() => undefined);
}

/** One master's rows, retired included, for the cache. */
export function masterRowsQuery(master: string) {
  return {
    queryKey: cmsKeys.masterRows(master),
    queryFn: (): Promise<MasterRow[] | MetricUnitRow[]> => listMasterRows(master, true),
  };
}
