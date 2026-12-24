/**
 * What the Telemetry section works out from the service's figures: the days a
 * choice covers, rankings, and how each figure is written. Pure, so it is
 * tested without a page.
 */
import { CmsApiError } from './cms-api';
import type {
  UsageDays,
  UsageEvent,
  UsageFeature,
  UsageGroup,
  UsageRangeTab,
  UsageRangeUse,
} from './usage-api';

const DAY_MS = 86_400_000;

/** How long the service keeps clicks: an older day would read as zero, not as unknown. */
const USAGE_KEPT_DAYS = 180;

/** A slowest-5% load over this is worth watching. */
export const WATCH_LOAD_MS = 2_000;
/** And over this is slow. */
export const SLOW_LOAD_MS = 3_000;

/** Shown for a figure there is none of in the chosen days. */
const NOTHING = '–';

// ── Days ────────────────────────────────────────────────────────────────────

/** The last few days up to today, which moves on at midnight, or two fixed dates. */
export type DaysChoice = { kind: 'last'; count: number } | ({ kind: 'dates' } & UsageDays);

function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function addDays(day: string, count: number): string {
  return new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);
}

/** The first and last day of a choice. */
export function resolveDays(choice: DaysChoice, now: Date = new Date()): UsageDays {
  if (choice.kind === 'dates') return { from: choice.from, to: choice.to };
  const to = dayKey(now);
  return { from: addDays(to, 1 - choice.count), to };
}

/** The first and last day that can be asked for. */
export function selectableDays(now: Date = new Date()): UsageDays {
  return resolveDays({ kind: 'last', count: USAGE_KEPT_DAYS }, now);
}

/**
 * The range after one end of it is set. The other end moves along when it
 * would otherwise be on the wrong side.
 */
export function withDay(days: UsageDays, end: 'from' | 'to', day: string): UsageDays {
  const next = { ...days, [end]: day };
  return next.from <= next.to ? next : { from: day, to: day };
}

/** How many days a range covers, both ends included. */
export function countDays({ from, to }: UsageDays): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
}

/** Whether a day is within a range. */
export function includesDay({ from, to }: UsageDays, day: string): boolean {
  return day >= from && day <= to;
}

// ── Features ────────────────────────────────────────────────────────────────

/** What the page calls each group of features. */
export const GROUP_LABEL: Record<UsageGroup, string> = {
  account: 'Account',
  metric: 'Metric',
  action: '+ menu',
  device: 'Device',
};

/** A range tab as the app writes it: "1W". */
export function rangeLabel(range: UsageRangeTab): string {
  return range.toUpperCase();
}

/** Attempts that ended, either way: a sign-up, a log-in or a device connection. */
export function attempts(feature: Pick<UsageFeature, 'succeeded' | 'failed'>): number {
  return feature.succeeded + feature.failed;
}

/**
 * How many times a feature was used: its screen opened or, for a button with
 * no screen of its own (Connect WHOOP), the button tapped. The usual log-in
 * form is neither, only its successes are known, so attempts count when there
 * were more of them. By opens alone those would always rank as unused.
 */
export function timesUsed(
  feature: Pick<UsageFeature, 'opens' | 'clicks' | 'succeeded' | 'failed'>,
): number {
  return Math.max(feature.opens || feature.clicks, attempts(feature));
}

/** Most used first. */
export function byMostUsed(features: readonly UsageFeature[]): UsageFeature[] {
  return [...features].sort((a, b) => timesUsed(b) - timesUsed(a));
}

/**
 * The features an athlete chooses to use. Signing up and logging in happen
 * once, so they would always fill the least used.
 */
export function chosenFeatures(features: readonly UsageFeature[]): UsageFeature[] {
  return features.filter((f) => f.group !== 'account');
}

/** The features whose loads were timed, slowest first. */
export function bySlowest(
  features: readonly UsageFeature[],
): Array<UsageFeature & { loadP50Ms: number; loadP95Ms: number }> {
  return features
    .filter(
      (f): f is UsageFeature & { loadP50Ms: number; loadP95Ms: number } =>
        f.loadP50Ms !== null && f.loadP95Ms !== null,
    )
    .sort((a, b) => b.loadP95Ms - a.loadP95Ms);
}

/** The columns of the feature table. */
export type FeatureSortKey =
  'label' | 'group' | 'used' | 'clicks' | 'users' | 'activeDays' | 'medianTimeMs' | 'lastUsedAt';

/** The column the feature table is sorted by, and which way. */
export interface FeatureSort {
  key: FeatureSortKey;
  descending: boolean;
}

/** What was never measured sorts below everything that was. */
function sortValue(feature: UsageFeature, key: FeatureSortKey): string | number {
  switch (key) {
    case 'used':
      return timesUsed(feature);
    case 'group':
      return GROUP_LABEL[feature.group];
    case 'medianTimeMs':
      return feature.medianTimeMs ?? -1;
    case 'lastUsedAt':
      return feature.lastUsedAt === null ? 0 : Date.parse(feature.lastUsedAt);
    default:
      return feature[key];
  }
}

/** The feature table's rows in order. */
export function sortFeatures(
  features: readonly UsageFeature[],
  { key, descending }: FeatureSort,
): UsageFeature[] {
  const direction = descending ? -1 : 1;
  return [...features].sort((a, b) => {
    const [x, y] = [sortValue(a, key), sortValue(b, key)];
    const order =
      typeof x === 'string' && typeof y === 'string' ? x.localeCompare(y) : Number(x) - Number(y);
    return order * direction;
  });
}

/** The sort after a column's heading is picked: again turns it round. */
export function nextSort(current: FeatureSort, key: FeatureSortKey): FeatureSort {
  if (current.key === key) return { key, descending: !current.descending };
  return { key, descending: key !== 'label' && key !== 'group' };
}

/** What a range tab's count is of: picks alone, or the opens on it as well. */
export type RangeCount = 'picks' | 'views';

/** One tab's picks or views. */
export function rangeCount(use: UsageRangeUse, count: RangeCount): number {
  return count === 'picks' ? use.taps : use.taps + use.opens;
}

function topRange(
  ranges: readonly UsageRangeUse[],
  of: (use: UsageRangeUse) => number,
): UsageRangeTab | null {
  let top: UsageRangeUse | null = null;
  for (const use of ranges) if (of(use) > (top ? of(top) : 0)) top = use;
  return top?.range ?? null;
}

/** The tab a screen opens on by itself, or `null` when it was not opened. */
export function opensOn(ranges: readonly UsageRangeUse[]): UsageRangeTab | null {
  return topRange(ranges, (use) => use.opens);
}

/** The tab athletes pick most, or `null` when none was picked. */
export function mostPicked(ranges: readonly UsageRangeUse[]): UsageRangeTab | null {
  return topRange(ranges, (use) => use.taps);
}

/** How many times one named control was tapped. */
export function tapsOn(feature: UsageFeature, detail: string): number {
  return feature.taps.find((t) => t.detail === detail)?.count ?? 0;
}

/** How a load time is judged. */
export type LoadSpeed = 'fine' | 'watch' | 'slow';

/** Judges a screen by its slowest 5% of loads. */
export function loadSpeed(p95Ms: number): LoadSpeed {
  if (p95Ms > SLOW_LOAD_MS) return 'slow';
  return p95Ms > WATCH_LOAD_MS ? 'watch' : 'fine';
}

// ── Charts ──────────────────────────────────────────────────────────────────

/** The top of an axis: a round number at or just above the largest value. */
export function axisTop(largest: number): number {
  if (largest <= 4) return 4;
  const power = 10 ** Math.floor(Math.log10(largest));
  const step = [1, 2, 3, 4, 5, 6, 8, 10].find((s) => s * power >= largest) ?? 10;
  return step * power;
}

/** Up to `most` positions along a row, evenly apart and starting at the first. */
export function spreadTicks(length: number, most: number): number[] {
  const step = Math.max(1, Math.ceil(length / most));
  return Array.from({ length: Math.ceil(length / step) }, (_, i) => i * step);
}

// ── Wording ─────────────────────────────────────────────────────────────────

/** "1,200". */
export function formatCount(count: number): string {
  return count.toLocaleString('en');
}

/** "3 athletes", "1 athlete". */
export function formatPlural(count: number, noun: string): string {
  return `${formatCount(count)} ${noun}${count === 1 ? '' : 's'}`;
}

/** A load time: "1.4 s". */
export function formatLoad(ms: number | null): string {
  if (ms === null) return NOTHING;
  return ms > 0 && ms < 50 ? '<0.1 s' : `${(ms / 1000).toFixed(1)} s`;
}

/** Time spent on a screen: "22 s", "1 min 5 s". */
export function formatStay(ms: number | null): string {
  if (ms === null) return NOTHING;
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  const rest = seconds % 60;
  return `${Math.floor(seconds / 60)} min${rest === 0 ? '' : ` ${rest} s`}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "22 Dec". */
export function formatDay(day: string): string {
  const date = new Date(Date.parse(day));
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

/** "Tue 22 Dec". */
export function formatWeekday(day: string): string {
  return `${WEEKDAYS[new Date(Date.parse(day)).getUTCDay()]} ${formatDay(day)}`;
}

/** An instant on the reader's own clock: "23 Dec, 15:14". */
export function formatInstant(instant: string | null): string {
  if (instant === null) return NOTHING;
  const date = new Date(instant);
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${formatDay(dayKey(date))}, ${String(date.getHours()).padStart(2, '0')}:${minutes}`;
}

/** "09:00"; 24 is midnight again. */
export function formatHour(hour: number): string {
  return `${String(hour % 24).padStart(2, '0')}:00`;
}

/** The app's name for a control, `strength_training`, as words. */
export function controlName(detail: string): string {
  const words = detail.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** An athlete as the page names them: a profile without a name still needs telling apart. */
export function athleteName(name: string | null, userId: string): string {
  return name?.trim() || `No name (${userId.slice(0, 8)})`;
}

/** One line of a timeline: "Opened", the feature, "on 1W". */
interface EventLine {
  before: string;
  after: string;
  result: 'worked' | 'failed' | null;
}

/** What an athlete did, around the feature's name. */
export function describeEvent({ action, detail }: UsageEvent): EventLine {
  switch (action) {
    case 'open':
      return {
        before: 'Opened',
        after: detail ? `on ${detail.toUpperCase()}` : '',
        result: null,
      };
    case 'range':
      return { before: '', after: `switched to ${(detail ?? '').toUpperCase()}`, result: null };
    case 'tap':
      return { before: '', after: `tapped ${controlName(detail ?? '')}`, result: null };
    case 'leave':
      return { before: 'Left', after: '', result: null };
    case 'result':
      return { before: '', after: '', result: detail === 'failed' ? 'failed' : 'worked' };
  }
}

/** Why a read failed, in words that say what to do about it. */
export function usageErrorMessage(error: unknown): string {
  if (!(error instanceof CmsApiError)) return 'The figures could not be loaded.';
  switch (error.status) {
    case 401:
      return 'Your sign-in has expired. Sign out and sign in again.';
    case 403:
      return 'This account is not an admin on this qyne-service.';
    case 404:
      return 'This qyne-service does not record app usage yet. It needs the version that has the usage routes.';
    default:
      return error.message;
  }
}
