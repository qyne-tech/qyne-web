import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getUsageSummary, listUsageAthletes, listUsageEvents } from './usage-api';

const fetchMock = vi.fn<typeof fetch>();
const days = { from: '2026-12-17', to: '2026-12-23' };

/** The path and query of the only request sent. */
function sent(): { path: string; query: Record<string, string> } {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0];
  expect(init?.method).toBe('GET');
  const { pathname, searchParams } = new URL(String(url), 'http://cms.test');
  return { path: pathname.replace('/cms-api', ''), query: Object.fromEntries(searchParams) };
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(
    new Response('{}', { headers: { 'Content-Type': 'application/json' } }),
  );
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

it('asks for every athlete’s summary without naming one', async () => {
  await getUsageSummary(days);
  expect(sent()).toEqual({ path: '/usage/summary', query: days });
});

it('narrows the summary to one athlete', async () => {
  await getUsageSummary(days, 'u-1');
  expect(sent().query).toEqual({ ...days, userId: 'u-1' });
});

it('pages through the athletes', async () => {
  await listUsageAthletes(days, 50);
  expect(sent()).toEqual({ path: '/usage/users', query: { ...days, limit: '50', offset: '50' } });
});

it('pages through one athlete’s events', async () => {
  await listUsageEvents(days, 'u-1', 100);
  expect(sent()).toEqual({
    path: '/usage/events',
    query: { ...days, userId: 'u-1', limit: '100', offset: '100' },
  });
});
