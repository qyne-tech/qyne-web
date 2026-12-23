import { useState, type JSX } from 'react';
import { useUsageEvents, useUsageSummary } from '../../../hooks/useUsage';
import type { UsageDays, UsageEvent, UsageSummary } from '../../../lib/usage-api';
import {
  byMostUsed,
  chosenFeatures,
  controlName,
  describeEvent,
  formatCount,
  formatDay,
  formatPlural,
  formatStay,
  formatWeekday,
  includesDay,
  timesUsed,
} from '../../../lib/usage-report';
import { ColumnChart } from './ColumnChart';
import { Empty, LoadMore, MeterList, Panel, Tag, UsageContent } from './Parts';

/** One athlete: their use per day, what they used, and every click with its time. */
export function AthleteDetail({ userId, days }: { userId: string; days: UsageDays }): JSX.Element {
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  // A day left behind by a change of range is no longer picked.
  const day = pickedDay !== null && includesDay(days, pickedDay) ? pickedDay : null;
  const shownDays = day === null ? days : { from: day, to: day };

  const period = useUsageSummary(days, userId);
  const shown = useUsageSummary(shownDays, userId);
  const labels = new Map(period.data?.features.map((f) => [f.key, f.label]));

  return (
    <div className="grid gap-4">
      <UsageContent read={period}>
        {(summary) => (
          <Panel
            title="Clicks per day"
            note={day === null ? 'Select a day to see only that day' : undefined}
            aside={
              day !== null && (
                <button
                  type="button"
                  onClick={() => setPickedDay(null)}
                  className="text-[13px] text-primary underline-offset-4 hover:underline"
                >
                  Show all days
                </button>
              )
            }
          >
            <ColumnChart
              label="Clicks per day"
              columns={summary.daily.map((d) => ({
                id: d.day,
                value: d.clicks,
                tick: formatDay(d.day),
                title: formatWeekday(d.day),
                figure: formatPlural(d.clicks, 'click'),
              }))}
              selectedId={day}
              onSelect={(id) => setPickedDay(id === day ? null : id)}
            />
          </Panel>
        )}
      </UsageContent>
      {period.data && (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          <UsageContent read={shown}>
            {(summary) => <UsedFeatures summary={summary} />}
          </UsageContent>
          <Timeline
            userId={userId}
            days={shownDays}
            featureLabel={(key) => labels.get(key) ?? controlName(key)}
          />
        </div>
      )}
    </div>
  );
}

function UsedFeatures({ summary }: { summary: UsageSummary }) {
  const used = byMostUsed(summary.features).filter((f) => timesUsed(f) > 0);
  const unused = chosenFeatures(summary.features).filter((f) => timesUsed(f) === 0);
  return (
    // Named by the days the figures are of, not the ones still being asked for.
    <Panel
      title={
        summary.from === summary.to
          ? `Used on ${formatWeekday(summary.from)}`
          : 'Used in this period'
      }
      note="times used"
    >
      {used.length > 0 ? (
        <MeterList
          items={used.map((f) => ({
            id: f.key,
            label: f.label,
            value: timesUsed(f),
            figure: formatCount(timesUsed(f)),
          }))}
        />
      ) : (
        <p className="text-sm text-muted">Nothing was used.</p>
      )}
      {unused.length > 0 && (
        <p className="mt-3.5 text-[13px] text-faint">
          Not used: {unused.map((f) => f.label).join(', ')}
        </p>
      )}
    </Panel>
  );
}

function Timeline({
  userId,
  days,
  featureLabel,
}: {
  userId: string;
  days: UsageDays;
  featureLabel: (key: string) => string;
}) {
  const events = useUsageEvents(days, userId);
  return (
    <UsageContent read={events}>
      {(list) => (
        <Panel title="Every click" note="their local time, newest first" flush>
          {list.length === 0 ? (
            <Empty>No clicks on {days.from === days.to ? 'this day' : 'these days'}.</Empty>
          ) : (
            <div
              // Reachable by keyboard, so it can be scrolled without a mouse.
              tabIndex={0}
              role="region"
              aria-label="Every click"
              className="max-h-[600px] overflow-y-auto focus-visible:-outline-offset-2"
            >
              <p className="border-t border-border px-5 py-2 text-[13px] text-faint">
                {list[0].platform === 'ios' ? 'iPhone' : 'Android'}, app version{' '}
                {list[0].appVersion}
              </p>
              {groupByDay(list).map(([day, dayEvents]) => (
                <section key={day} aria-label={formatWeekday(day)}>
                  <h4 className="sticky top-0 bg-surface-2 px-5 py-1.5 text-[13px] text-muted">
                    {formatWeekday(day)}
                  </h4>
                  <ol>
                    {dayEvents.map((event) => (
                      <TimelineRow
                        key={event.id}
                        event={event}
                        label={featureLabel(event.feature)}
                      />
                    ))}
                  </ol>
                </section>
              ))}
              {events.hasMore && (
                <LoadMore isLoading={events.isLoadingMore} onClick={events.loadMore} />
              )}
            </div>
          )}
        </Panel>
      )}
    </UsageContent>
  );
}

/** The events under the athlete's own calendar day, in the order they came. */
function groupByDay(events: readonly UsageEvent[]): Array<[string, UsageEvent[]]> {
  const days = new Map<string, UsageEvent[]>();
  for (const event of events) {
    const day = event.localTime.slice(0, 10);
    const sameDay = days.get(day);
    if (sameDay) sameDay.push(event);
    else days.set(day, [event]);
  }
  return [...days];
}

function TimelineRow({ event, label }: { event: UsageEvent; label: string }) {
  const line = describeEvent(event);
  return (
    <li className="grid grid-cols-[68px_minmax(0,1fr)_auto] items-baseline gap-3 border-b border-border px-5 py-2.5 text-sm">
      <time dateTime={event.localTime} className="font-mono text-[13px] text-faint">
        {event.localTime.slice(11, 19)}
      </time>
      <span className="text-muted">
        {line.before} <span className="text-ink">{label}</span> {line.after}
        {line.result && (
          <Tag tone={line.result === 'worked' ? 'good' : 'danger'}>
            {line.result === 'worked' ? 'Worked' : 'Failed'}
          </Tag>
        )}
      </span>
      {event.action === 'leave' && (
        <span className="font-mono text-xs text-faint">after {formatStay(event.durationMs)}</span>
      )}
    </li>
  );
}
