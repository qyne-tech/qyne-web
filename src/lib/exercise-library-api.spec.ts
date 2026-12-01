import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkIdentity,
  createExercise,
  createMasterRow,
  deleteExercise,
  deleteMasterRow,
  getExercise,
  isMetricUnitRows,
  listExercises,
  listMasterRows,
  publishTogether,
  setExerciseStatus,
  updateExercise,
  updateMasterRow,
  validateExercise,
} from './exercise-library-api';

const fetchMock = vi.fn<typeof fetch>();

function respond(status: number, body?: unknown): void {
  fetchMock.mockResolvedValueOnce(
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    }),
  );
}

/** The last request: its URL, method and parsed JSON body. */
function sent(): { url: string; method: string; body: unknown } {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
  return {
    url: String(url),
    method: init?.method ?? 'GET',
    body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
  };
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('exercise requests', () => {
  it('lists with filters as comma lists, leaving out what is empty', async () => {
    respond(200, { items: [], nextCursor: null });
    await listExercises({ status: ['draft', 'published'], q: 'squat', sort: 'updated', limit: 50, goal: [] });
    expect(sent().url).toBe(
      '/cms-api/exercise-library/exercises?status=draft%2Cpublished&q=squat&sort=updated&limit=50',
    );
  });

  it('checks a code and a name for the exercise being edited', async () => {
    respond(200, { code: null, name: null });
    await checkIdentity({ code: 'goblet_squat', name: 'Goblet Squat', currentCode: 'old_code' });
    expect(sent().url).toBe(
      '/cms-api/exercise-library/exercises/check?code=goblet_squat&name=Goblet%20Squat&currentCode=old_code',
    );
  });

  it('validates, creates, reads and saves with the version in the body', async () => {
    const form = { exerciseCode: 'wall_sit', name: 'Wall Sit' };
    respond(200, { errors: [], warnings: [] });
    await validateExercise(form, 'wall_sit');
    expect(sent()).toEqual({
      url: '/cms-api/exercise-library/exercises/validate?currentCode=wall_sit',
      method: 'POST',
      body: form,
    });
    respond(201, {});
    await createExercise(form);
    expect(sent()).toMatchObject({ url: '/cms-api/exercise-library/exercises', method: 'POST' });
    respond(200, {});
    await getExercise('wall_sit');
    expect(sent()).toMatchObject({ url: '/cms-api/exercise-library/exercises/wall_sit', method: 'GET' });
    respond(200, {});
    await updateExercise('wall_sit', form, 3);
    expect(sent()).toEqual({
      url: '/cms-api/exercise-library/exercises/wall_sit',
      method: 'PUT',
      body: { ...form, rowVersion: 3 },
    });
  });

  it('publishes drafts that list each other in one request', async () => {
    respond(200, { published: [], refused: {} });
    await expect(publishTogether(['a_one', 'b_two'])).resolves.toEqual({ published: [], refused: {} });
    expect(sent()).toEqual({
      url: '/cms-api/exercise-library/exercises/publish-together',
      method: 'POST',
      body: { codes: ['a_one', 'b_two'] },
    });
  });

  it('changes status and deletes from the version read', async () => {
    respond(200, {});
    await setExerciseStatus('wall_sit', 'published', 2);
    expect(sent()).toEqual({
      url: '/cms-api/exercise-library/exercises/wall_sit/status',
      method: 'PATCH',
      body: { status: 'published', rowVersion: 2 },
    });
    respond(204);
    await expect(deleteExercise('wall_sit', 2)).resolves.toBeUndefined();
    expect(sent()).toMatchObject({
      url: '/cms-api/exercise-library/exercises/wall_sit?rowVersion=2',
      method: 'DELETE',
    });
  });
});

describe('master requests', () => {
  it('lists active rows, or every row when asked', async () => {
    respond(200, []);
    await listMasterRows('muscles', false);
    expect(sent().url).toBe('/cms-api/exercise-library/masters/muscles');
    respond(200, []);
    await listMasterRows('muscles', true);
    expect(sent().url).toBe('/cms-api/exercise-library/masters/muscles?includeRetired=true');
  });

  it('writes rows by code, the colon of a metric unit encoded', async () => {
    respond(201, {});
    await createMasterRow('muscles', { code: 'x', name: 'X', muscleGroup: 'thighs' });
    expect(sent()).toEqual({
      url: '/cms-api/exercise-library/masters/muscles',
      method: 'POST',
      body: { code: 'x', name: 'X', muscleGroup: 'thighs' },
    });
    respond(200, {});
    await updateMasterRow('metric_units', 'LOAD:kg', { version: '1', isDefault: true });
    expect(sent().url).toBe('/cms-api/exercise-library/masters/metric_units/LOAD%3Akg');
    respond(204);
    await deleteMasterRow('goals', 'a', '1796034036813123');
    expect(sent().url).toBe('/cms-api/exercise-library/masters/goals/a?version=1796034036813123');
  });

  it('tells metric-unit pairs from named rows', () => {
    expect(isMetricUnitRows([])).toBe(false);
    expect(
      isMetricUnitRows([
        { code: 'LOAD:kg', metric: 'LOAD', unit: 'kg', isDefault: true, version: '1', exercises: 0 },
      ]),
    ).toBe(true);
  });
});
