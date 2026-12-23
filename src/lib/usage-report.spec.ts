import { describe, expect, it } from 'vitest';
import { CmsApiError } from './cms-api';
import type { UsageEvent, UsageFeature, UsageRangeUse } from './usage-api';
import {
  athleteName,
  axisTop,
  byMostUsed,
  bySlowest,
  chosenFeatures,
  controlName,
  countDays,
  describeEvent,
  formatDay,
  formatHour,
  formatInstant,
  formatLoad,
  formatPlural,
  formatStay,
  formatWeekday,
  loadSpeed,
  mostPicked,
  nextSort,
  opensOn,
  rangeCount,
  resolveDays,
  selectableDays,
  sortFeatures,
  spreadTicks,
  tapsOn,
  timesUsed,
  usageErrorMessage,
  withDay,
} from './usage-report';

function feature(key: string, over: Partial<UsageFeature> = {}): UsageFeature {
  return {
    key,
    label: key,
    group: 'metric',
    opens: 0,
    clicks: 0,
    users: 0,
    activeDays: 0,
    medianTimeMs: null,
    succeeded: 0,
    failed: 0,
    lastUsedAt: null,
    loads: 0,
    loadP50Ms: null,
    loadP95Ms: null,
    ranges: [],
    taps: [],
    ...over,
  };
}

function use(range: UsageRangeUse['range'], opens: number, taps: number): UsageRangeUse {
  return { range, opens, taps, loads: 0, loadP50Ms: null, loadP95Ms: null };
}

const keys = (features: UsageFeature[]) => features.map((f) => f.key);

describe('the days a choice covers', () => {
  it('counts back from today, today included', () => {
    const now = new Date(2026, 11, 23, 9);
    expect(resolveDays({ kind: 'last', count: 1 }, now)).toEqual({
      from: '2026-12-23',
      to: '2026-12-23',
    });
    expect(resolveDays({ kind: 'last', count: 7 }, now)).toEqual({
      from: '2026-12-17',
      to: '2026-12-23',
    });
  });

  it('uses the reader’s calendar day at both ends of it', () => {
    const today = { from: '2026-03-01', to: '2026-03-01' };
    expect(resolveDays({ kind: 'last', count: 1 }, new Date(2026, 2, 1, 0, 5))).toEqual(today);
    expect(resolveDays({ kind: 'last', count: 1 }, new Date(2026, 2, 1, 23, 55))).toEqual(today);
  });

  it('crosses months and years', () => {
    expect(resolveDays({ kind: 'last', count: 30 }, new Date(2027, 0, 5)).from).toBe('2026-12-07');
  });

  it('offers no day the service has already deleted', () => {
    const allowed = selectableDays(new Date(2026, 11, 23));
    expect(countDays(allowed)).toBe(180);
    expect(allowed.to).toBe('2026-12-23');
  });

  it('moves the other end along instead of turning the range round', () => {
    const days = { from: '2026-12-10', to: '2026-12-15' };
    expect(withDay(days, 'from', '2026-12-12')).toEqual({ from: '2026-12-12', to: '2026-12-15' });
    expect(withDay(days, 'from', '2026-12-20')).toEqual({ from: '2026-12-20', to: '2026-12-20' });
    expect(withDay(days, 'to', '2026-12-01')).toEqual({ from: '2026-12-01', to: '2026-12-01' });
  });
});

describe('ranking features', () => {
  it('counts opens, or taps for a button with no screen', () => {
    expect(timesUsed(feature('hrv', { opens: 5, clicks: 12 }))).toBe(5);
    expect(timesUsed(feature('connect_whoop', { clicks: 3 }))).toBe(3);
    expect(timesUsed(feature('ecg'))).toBe(0);
  });

  it('counts log-ins through a form that is never opened as a screen', () => {
    expect(timesUsed(feature('log_in', { succeeded: 12 }))).toBe(12);
    expect(timesUsed(feature('log_in', { opens: 2, clicks: 2, succeeded: 12 }))).toBe(12);
    expect(timesUsed(feature('connect_band', { opens: 4, clicks: 9, failed: 1 }))).toBe(4);
  });

  it('does not rank a tapped button as unused', () => {
    const ranked = byMostUsed([
      feature('ecg'),
      feature('connect_whoop', { clicks: 4 }),
      feature('sleep', { opens: 9, clicks: 20 }),
    ]);
    expect(keys(ranked)).toEqual(['sleep', 'connect_whoop', 'ecg']);
  });

  it('leaves signing in out of what athletes choose', () => {
    expect(keys(chosenFeatures([feature('log_in', { group: 'account' }), feature('hrv')]))).toEqual(
      ['hrv'],
    );
  });

  it('lists only timed features, slowest first', () => {
    const slowest = bySlowest([
      feature('ecg'),
      feature('hrv', { loadP50Ms: 300, loadP95Ms: 900 }),
      feature('sleep', { loadP50Ms: 200, loadP95Ms: 2600 }),
    ]);
    expect(keys(slowest)).toEqual(['sleep', 'hrv']);
  });
});

describe('sorting the feature table', () => {
  const rows = [
    feature('b', { opens: 2, lastUsedAt: '2026-12-20T10:00:00.000Z', medianTimeMs: 0 }),
    feature('a', { opens: 9, lastUsedAt: '2026-12-22T10:00:00.000Z', medianTimeMs: 500 }),
    feature('c'),
  ];

  it('sorts by figure and by name', () => {
    expect(keys(sortFeatures(rows, { key: 'used', descending: true }))).toEqual(['a', 'b', 'c']);
    expect(keys(sortFeatures(rows, { key: 'label', descending: false }))).toEqual(['a', 'b', 'c']);
  });

  it('puts what was never measured below a measured zero', () => {
    expect(keys(sortFeatures(rows, { key: 'medianTimeMs', descending: true }))).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(keys(sortFeatures(rows, { key: 'lastUsedAt', descending: false }))).toEqual([
      'c',
      'b',
      'a',
    ]);
  });

  it('starts figures at the most and names at A, and turns round when picked again', () => {
    const byUse = { key: 'used', descending: true } as const;
    expect(nextSort(byUse, 'used')).toEqual({ key: 'used', descending: false });
    expect(nextSort(byUse, 'clicks')).toEqual({ key: 'clicks', descending: true });
    expect(nextSort(byUse, 'label')).toEqual({ key: 'label', descending: false });
  });
});

describe('range tabs', () => {
  const ranges = [use('1d', 0, 6), use('1w', 40, 2), use('1m', 0, 9)];

  it('tells the tab a screen opens on from the one athletes pick', () => {
    expect(opensOn(ranges)).toBe('1w');
    expect(mostPicked(ranges)).toBe('1m');
  });

  it('names none when none was used', () => {
    expect(opensOn([use('1d', 0, 3)])).toBeNull();
    expect(mostPicked([use('1d', 3, 0)])).toBeNull();
    expect(opensOn([])).toBeNull();
  });

  it('counts picks alone, or the opens as well', () => {
    expect(rangeCount(ranges[1], 'picks')).toBe(2);
    expect(rangeCount(ranges[1], 'views')).toBe(42);
  });
});

it('counts the taps on one control', () => {
  const whoop = feature('connect_whoop', { taps: [{ detail: 'connect', count: 3 }] });
  expect(tapsOn(whoop, 'connect')).toBe(3);
  expect(tapsOn(whoop, 'disconnect')).toBe(0);
});

it('grades a load by its slowest 5%', () => {
  expect([1999, 2000, 2001, 3000, 3001].map(loadSpeed)).toEqual([
    'fine',
    'fine',
    'watch',
    'watch',
    'slow',
  ]);
});

describe('chart axes', () => {
  it('tops out at a round number no smaller than the largest value', () => {
    expect([0, 3, 7, 11, 206, 463, 1000, 9100].map(axisTop)).toEqual([
      4, 4, 8, 20, 300, 500, 1000, 10000,
    ]);
  });

  it('spreads its names evenly, and never more than fit', () => {
    expect(spreadTicks(5, 7)).toEqual([0, 1, 2, 3, 4]);
    expect(spreadTicks(24, 7)).toEqual([0, 4, 8, 12, 16, 20]);
    expect(spreadTicks(90, 7)).toEqual([0, 13, 26, 39, 52, 65, 78]);
    expect(spreadTicks(1, 7)).toEqual([0]);
    expect(spreadTicks(0, 7)).toEqual([]);
  });
});

describe('wording', () => {
  it('writes load times', () => {
    expect([null, 0, 20, 1440].map(formatLoad)).toEqual(['–', '0.0 s', '<0.1 s', '1.4 s']);
  });

  it('writes time spent, never as 60 seconds', () => {
    expect([null, 21_600, 59_700, 65_000].map(formatStay)).toEqual([
      '–',
      '22 s',
      '1 min',
      '1 min 5 s',
    ]);
  });

  it('writes days, hours and instants', () => {
    expect(formatDay('2026-12-02')).toBe('2 Dec');
    expect(formatWeekday('2026-12-22')).toBe('Tue 22 Dec');
    expect(formatHour(9)).toBe('09:00');
    expect(formatHour(24)).toBe('00:00');
    expect(formatInstant(new Date(2026, 11, 23, 15, 4).toISOString())).toBe('23 Dec, 15:04');
    expect(formatInstant(null)).toBe('–');
  });

  it('writes counts of one and of many', () => {
    expect(formatPlural(1, 'click')).toBe('1 click');
    expect(formatPlural(1200, 'click')).toBe('1,200 clicks');
  });

  it('writes a control’s name as words', () => {
    expect(controlName('strength_training')).toBe('Strength training');
  });

  it('tells athletes without a name apart', () => {
    expect(athleteName('Asha', 'a1b2c3d4-0000')).toBe('Asha');
    expect(athleteName(null, 'a1b2c3d4-0000')).toBe('No name (a1b2c3d4)');
    expect(athleteName('  ', 'a1b2c3d4-0000')).toBe('No name (a1b2c3d4)');
  });
});

describe('a timeline line', () => {
  const event = (action: UsageEvent['action'], detail: string | null = null): UsageEvent => ({
    id: 'e1',
    localTime: '2026-12-23T11:42:04',
    feature: 'hrv',
    action,
    detail,
    durationMs: null,
    platform: 'ios',
    appVersion: '1.0.0',
  });

  it('says what each action was', () => {
    expect(describeEvent(event('open', '1w'))).toEqual({
      before: 'Opened',
      after: 'on 1W',
      result: null,
    });
    expect(describeEvent(event('open')).after).toBe('');
    expect(describeEvent(event('range', '3m')).after).toBe('switched to 3M');
    expect(describeEvent(event('tap', 'add_alarm')).after).toBe('tapped Add alarm');
    expect(describeEvent(event('leave')).before).toBe('Left');
    expect(describeEvent(event('result', 'success')).result).toBe('worked');
    expect(describeEvent(event('result', 'failed')).result).toBe('failed');
  });
});

describe('why a read failed', () => {
  it('explains what the reader can act on', () => {
    expect(usageErrorMessage(new CmsApiError(401, 'Unauthorized'))).toContain('sign in again');
    expect(usageErrorMessage(new CmsApiError(403, 'Forbidden'))).toContain('not an admin');
    expect(usageErrorMessage(new CmsApiError(404, 'Cannot GET /usage/summary'))).toContain(
      'does not record app usage yet',
    );
  });

  it('passes on the service’s own reason, and never a stray error’s', () => {
    expect(usageErrorMessage(new CmsApiError(400, 'to is before from'))).toBe('to is before from');
    expect(usageErrorMessage(new TypeError('x is undefined'))).toBe(
      'The figures could not be loaded.',
    );
  });
});
