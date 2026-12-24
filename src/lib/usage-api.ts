/**
 * The Telemetry section's reads from qyne-service: how athletes use the app.
 * Every request goes through `cmsRequest`, so the admin token is attached in
 * one place, and the service answers admins only.
 *
 * "Usage" in code, "Telemetry" on the tab: in the service, telemetry already
 * means band readings.
 */
import { cmsRequest } from './cms-api';

/** Where a feature sits in the app. */
export type UsageGroup = 'account' | 'metric' | 'action' | 'device';
/** The range tabs, as the service spells them. */
export type UsageRangeTab = '1d' | '1w' | '1m' | '3m' | '1y';
type UsageAction = 'open' | 'range' | 'tap' | 'result' | 'leave';

/** The days a read covers, both included, as `YYYY-MM-DD`: each athlete's own calendar days. */
export interface UsageDays {
  from: string;
  to: string;
}

/** One range tab of a feature. */
export interface UsageRangeUse {
  range: UsageRangeTab;
  /** Times the screen opened on this tab by itself. */
  opens: number;
  /** Times an athlete picked it. */
  taps: number;
  loads: number;
  loadP50Ms: number | null;
  loadP95Ms: number | null;
}

/** One counted part of the app, over the chosen days. */
export interface UsageFeature {
  key: string;
  label: string;
  group: UsageGroup;
  opens: number;
  /** Opens, range tabs and other controls. */
  clicks: number;
  users: number;
  activeDays: number;
  medianTimeMs: number | null;
  succeeded: number;
  failed: number;
  /** UTC instant of the last click in these days, which a result alone is not. */
  lastUsedAt: string | null;
  loads: number;
  loadP50Ms: number | null;
  loadP95Ms: number | null;
  /** All five, in tab order, or empty when no tab was used. */
  ranges: UsageRangeUse[];
  /** The other controls, most used first. */
  taps: Array<{ detail: string; count: number }>;
}

interface UsageDay {
  day: string;
  activeUsers: number;
  clicks: number;
}

/** Usage over some days, by feature, day and hour. */
export interface UsageSummary extends UsageDays {
  totals: { activeUsers: number; opens: number; clicks: number };
  /** Every counted feature, unused ones included. */
  features: UsageFeature[];
  /** Every day of the range, oldest first. */
  daily: UsageDay[];
  /** All 24 hours, by each athlete's own clock. */
  hours: Array<{ hour: number; clicks: number }>;
}

/** One athlete who used the app. */
export interface UsageAthlete {
  userId: string;
  /** `null` when their profile has no name. */
  name: string | null;
  clicks: number;
  activeDays: number;
  /** UTC instant. */
  lastUsedAt: string;
  /** The key of the feature they opened most. */
  topFeature: string | null;
}

interface UsageAthletesPage {
  /** Athletes on every page. */
  total: number;
  users: UsageAthlete[];
}

/** One thing an athlete did. */
export interface UsageEvent {
  id: string;
  /** The athlete's own clock, with no offset: show it as it is. */
  localTime: string;
  feature: string;
  action: UsageAction;
  /** The range tab, the control's name, or how an attempt ended. */
  detail: string | null;
  durationMs: number | null;
  platform: 'ios' | 'android';
  appVersion: string;
}

interface UsageEventsPage {
  /** Newest first. */
  events: UsageEvent[];
  hasMore: boolean;
}

/** Athletes per page. */
const ATHLETES_PAGE_SIZE = 50;
/** Clicks per page of a timeline. */
const EVENTS_PAGE_SIZE = 100;

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) search.set(name, String(value));
  }
  return search.toString();
}

/** Usage per feature, day and hour: every athlete's, or one's. */
export function getUsageSummary({ from, to }: UsageDays, userId?: string): Promise<UsageSummary> {
  return cmsRequest('GET', `/usage/summary?${query({ from, to, userId })}`);
}

/** The athletes who used the app, most active first. */
export function listUsageAthletes(
  { from, to }: UsageDays,
  offset: number,
): Promise<UsageAthletesPage> {
  return cmsRequest(
    'GET',
    `/usage/users?${query({ from, to, limit: ATHLETES_PAGE_SIZE, offset })}`,
  );
}

/** What one athlete did, click by click. */
export function listUsageEvents(
  { from, to }: UsageDays,
  userId: string,
  offset: number,
): Promise<UsageEventsPage> {
  return cmsRequest(
    'GET',
    `/usage/events?${query({ from, to, userId, limit: EVENTS_PAGE_SIZE, offset })}`,
  );
}
