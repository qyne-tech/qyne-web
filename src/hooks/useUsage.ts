import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { cmsKeys } from '../lib/cms-query';
import {
  getUsageSummary,
  listUsageAthletes,
  listUsageEvents,
  type UsageAthlete,
  type UsageDays,
  type UsageEvent,
  type UsageSummary,
} from '../lib/usage-api';

/**
 * How long a usage read stays current. The rest of the CMS only changes when
 * this page writes it, so its data never goes stale; usage arrives from
 * athletes' phones all day, so going back to a view after this asks again.
 */
const USAGE_STALE_MS = 60_000;

/** A usage read as the page shows it. */
export interface UsageRead<T> {
  /** The last answer. It stays, `isUpdating`, while other days are on their way. */
  data: T | undefined;
  error: unknown;
  isUpdating: boolean;
  retry: () => void;
}

/** A list read a page at a time. */
interface UsageList<T> extends UsageRead<T[]> {
  hasMore: boolean;
  isLoadingMore: boolean;
  loadMore: () => void;
}

/** Usage per feature, day and hour. `userId` narrows it to one athlete. */
export function useUsageSummary(
  days: UsageDays,
  userId: string | null = null,
): UsageRead<UsageSummary> {
  const query = useQuery({
    queryKey: cmsKeys.usageSummary(days, userId),
    queryFn: () => getUsageSummary(days, userId ?? undefined),
    staleTime: USAGE_STALE_MS,
    placeholderData: keepPreviousData,
  });
  return {
    data: query.data,
    error: query.error,
    isUpdating: query.isPlaceholderData,
    retry: () => void query.refetch(),
  };
}

/**
 * Paging is by position, so an athlete or a click that arrives in between
 * moves the rest down and the next page repeats some. Each is kept once.
 */
function onlyOnce<T>(items: T[], idOf: (item: T) => string): T[] {
  return [...new Map(items.map((item) => [idOf(item), item])).values()];
}

/** The athletes who used the app, most active first. `total` counts every page. */
export function useUsageAthletes(days: UsageDays): UsageList<UsageAthlete> & { total: number } {
  const query = useInfiniteQuery({
    queryKey: cmsKeys.usageAthletes(days),
    queryFn: ({ pageParam }) => listUsageAthletes(days, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.users.length, 0);
      return last.users.length > 0 && loaded < last.total ? loaded : undefined;
    },
    staleTime: USAGE_STALE_MS,
    placeholderData: keepPreviousData,
  });
  return {
    data:
      query.data &&
      onlyOnce(
        query.data.pages.flatMap((p) => p.users),
        (u) => u.userId,
      ),
    total: query.data?.pages.at(-1)?.total ?? 0,
    error: query.error,
    isUpdating: query.isPlaceholderData,
    retry: () => void query.refetch(),
    hasMore: query.hasNextPage,
    isLoadingMore: query.isFetchingNextPage,
    loadMore: () => void query.fetchNextPage(),
  };
}

/** What one athlete did, newest first. */
export function useUsageEvents(days: UsageDays, userId: string): UsageList<UsageEvent> {
  const query = useInfiniteQuery({
    queryKey: cmsKeys.usageEvents(days, userId),
    queryFn: ({ pageParam }) => listUsageEvents(days, userId, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, pages) =>
      last.hasMore ? pages.reduce((sum, page) => sum + page.events.length, 0) : undefined,
    staleTime: USAGE_STALE_MS,
    placeholderData: keepPreviousData,
  });
  return {
    data:
      query.data &&
      onlyOnce(
        query.data.pages.flatMap((p) => p.events),
        (e) => e.id,
      ),
    error: query.error,
    isUpdating: query.isPlaceholderData,
    retry: () => void query.refetch(),
    hasMore: query.hasNextPage,
    isLoadingMore: query.isFetchingNextPage,
    loadMore: () => void query.fetchNextPage(),
  };
}
