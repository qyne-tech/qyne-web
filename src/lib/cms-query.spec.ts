import { describe, expect, it, vi } from 'vitest';
import {
  cmsKeys,
  createCmsQueryClient,
  createFormListBatcher,
  invalidateLibraryLists,
  loadAllFormLists,
  METRIC_UNITS,
} from './cms-query';
import type { FormOptions } from './exercise-library-api';

const option = (code: string) => ({ code, name: code, description: null, active: true, parents: {} });

const answer: FormOptions = {
  masters: { muscles: [option('quadriceps')], goals: [option('strength')] },
  metricUnits: [{ metric: 'TIME', unit: 's', isDefault: true }],
};

describe('the form-list batcher', () => {
  it('sends the lists asked for in one tick as one request', async () => {
    const load = vi.fn().mockResolvedValue(answer);
    const fetchList = createFormListBatcher(load);

    const [muscles, units, again] = await Promise.all([
      fetchList('muscles'),
      fetchList(METRIC_UNITS),
      fetchList('muscles'),
    ]);

    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith(['muscles', METRIC_UNITS]);
    expect(muscles).toEqual([option('quadriceps')]);
    expect(units).toEqual(answer.metricUnits);
    expect(again).toBe(muscles);
  });

  it('answers a list the service left out with an empty one', async () => {
    const fetchList = createFormListBatcher(vi.fn().mockResolvedValue(answer));
    await expect(fetchList('tags')).resolves.toEqual([]);
  });

  it('sends a later tick as its own request', async () => {
    const load = vi.fn().mockResolvedValue(answer);
    const fetchList = createFormListBatcher(load);
    await fetchList('muscles');
    await fetchList('goals');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('fails every list in a failed request', async () => {
    const fetchList = createFormListBatcher(vi.fn().mockRejectedValue(new Error('down')));
    const results = await Promise.allSettled([fetchList('muscles'), fetchList('goals')]);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
  });
});

describe('loading every form list', () => {
  it('fills each list’s own cache entry, and asks once for callers at the same time', async () => {
    const client = createCmsQueryClient();
    const load = vi.fn().mockResolvedValue(answer);

    const [first, second] = await Promise.all([loadAllFormLists(client, load), loadAllFormLists(client, load)]);

    expect(load).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
    expect(client.getQueryData(cmsKeys.formList('muscles'))).toEqual([option('quadriceps')]);
    expect(client.getQueryData(cmsKeys.formList(METRIC_UNITS))).toEqual(answer.metricUnits);
  });

  it('answers from memory the second time', async () => {
    const client = createCmsQueryClient();
    const load = vi.fn().mockResolvedValue(answer);
    await loadAllFormLists(client, load);
    await loadAllFormLists(client, load);
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe('a master write', () => {
  it('marks the form lists and master rows stale, and loads them again when next asked', async () => {
    const client = createCmsQueryClient();
    const load = vi.fn().mockResolvedValue(answer);
    await loadAllFormLists(client, load);
    client.setQueryData(cmsKeys.masterRows('muscles'), []);

    await invalidateLibraryLists(client);

    expect(client.getQueryState(cmsKeys.formList('muscles'))?.isInvalidated).toBe(true);
    expect(client.getQueryState(cmsKeys.masterRows('muscles'))?.isInvalidated).toBe(true);
    await loadAllFormLists(client, load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('leaves the articles alone', async () => {
    const client = createCmsQueryClient();
    client.setQueryData(cmsKeys.articles('all'), []);
    await invalidateLibraryLists(client);
    expect(client.getQueryState(cmsKeys.articles('all'))?.isInvalidated).toBe(false);
  });
});
