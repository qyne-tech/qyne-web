import { useState, type JSX } from 'react';
import { useUsageSummary } from '../../../hooks/useUsage';
import type { UsageDays, UsageFeature, UsageSummary } from '../../../lib/usage-api';
import {
  byMostUsed,
  bySlowest,
  chosenFeatures,
  formatCount,
  formatDay,
  formatHour,
  formatLoad,
  formatPlural,
  formatWeekday,
  timesUsed,
} from '../../../lib/usage-report';
import { Card } from '../../primitives/Card';
import { ColumnChart } from './ColumnChart';
import { MeterList, Panel, Segmented, UsageContent, type MeterItem } from './Parts';
import { dataCell, headCell, nameCell, table } from './styles';

/** Features in each short list. */
const LIST_LENGTH = 6;

/** The whole picture for the chosen days: how much, when, what, and how fast. */
export function OverviewView({ days }: { days: UsageDays }): JSX.Element {
  return (
    <UsageContent read={useUsageSummary(days)}>{(s) => <Overview summary={s} />}</UsageContent>
  );
}

function usedItem(feature: UsageFeature): MeterItem {
  const times = timesUsed(feature);
  return { id: feature.key, label: feature.label, value: times, figure: formatCount(times) };
}

function Overview({ summary }: { summary: UsageSummary }) {
  const ranked = byMostUsed(chosenFeatures(summary.features));
  const isUnused = timesUsed(ranked[0]) === 0;
  const least = ranked.slice(-LIST_LENGTH).reverse();
  const slowest = bySlowest(summary.features).slice(0, LIST_LENGTH);
  const busiest = summary.hours.reduce((top, h) => (h.clicks > top.clicks ? h : top));

  return (
    <div className="grid gap-4">
      <Figures summary={summary} />
      <DailyUse summary={summary} />
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Most used" note="times used">
          {isUnused ? (
            <p className="text-sm text-muted">Nothing was used on these days.</p>
          ) : (
            <MeterList items={ranked.slice(0, LIST_LENGTH).map(usedItem)} />
          )}
        </Panel>
        <Panel title="Least used" note="times used">
          <MeterList items={least.map(usedItem)} max={timesUsed(ranked[0])} />
        </Panel>
        <Panel
          title="Busiest hours"
          note={
            busiest.clicks > 0
              ? `athletes’ own local time, busiest at ${formatHour(busiest.hour)}`
              : 'athletes’ own local time'
          }
        >
          <ColumnChart
            label="Clicks by hour of the day"
            columns={summary.hours.map(({ hour, clicks }) => ({
              id: String(hour),
              value: clicks,
              tick: formatHour(hour),
              title: `${formatHour(hour)} to ${formatHour(hour + 1)}`,
              figure: formatPlural(clicks, 'click'),
            }))}
          />
        </Panel>
        <Panel title="Slowest screens" note="slowest 5% of loads take at least">
          {slowest.length > 0 ? (
            <MeterList
              items={slowest.map((f) => ({
                id: f.key,
                label: f.label,
                value: f.loadP95Ms,
                figure: formatLoad(f.loadP95Ms),
              }))}
            />
          ) : (
            <p className="text-sm text-muted">No loads were timed on these days.</p>
          )}
        </Panel>
      </div>
    </div>
  );
}

function Figures({ summary: { totals, daily } }: { summary: UsageSummary }) {
  // One athlete on one day, counted for every day they came.
  const visits = daily.reduce((sum, d) => sum + d.activeUsers, 0);
  const figures = [
    {
      label: 'Active athletes',
      value: formatCount(totals.activeUsers),
      note: 'in this period',
    },
    {
      label: 'Screens opened',
      value: formatCount(totals.opens),
      note: `${formatCount(Math.round(totals.opens / daily.length))} a day`,
    },
    { label: 'Clicks', value: formatCount(totals.clicks), note: 'opens, tabs and taps' },
    {
      label: 'Clicks per athlete',
      value: visits > 0 ? (totals.clicks / visits).toFixed(1) : '0',
      note: 'on a day they use the app',
    },
  ];
  return (
    <dl className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      {figures.map((figure) => (
        <Card key={figure.label} interactive={false} className="px-[18px] py-4">
          <dt className="text-[13px] text-muted">{figure.label}</dt>
          <dd>
            <span className="mt-1 block text-3xl font-medium tracking-[-0.03em]">
              {figure.value}
            </span>
            <span className="text-[13px] text-faint">{figure.note}</span>
          </dd>
        </Card>
      ))}
    </dl>
  );
}

const DAILY_SHOWN = [
  { value: 'clicks', label: 'Clicks' },
  { value: 'athletes', label: 'Active athletes' },
  { value: 'table', label: 'Table' },
] as const;

function DailyUse({ summary: { daily } }: { summary: UsageSummary }) {
  const [shown, setShown] = useState<(typeof DAILY_SHOWN)[number]['value']>('clicks');
  return (
    <Panel
      title="Use per day"
      aside={
        <Segmented label="Use per day as" options={DAILY_SHOWN} value={shown} onChange={setShown} />
      }
    >
      {shown === 'table' ? (
        <div className="max-h-[260px] overflow-auto">
          <table className={table}>
            <thead>
              <tr>
                <th className={`${headCell} sticky top-0 bg-surface text-left`}>Day</th>
                <th className={`${headCell} sticky top-0 bg-surface`}>Active athletes</th>
                <th className={`${headCell} sticky top-0 bg-surface`}>Clicks</th>
              </tr>
            </thead>
            <tbody>
              {daily.map((d) => (
                <tr key={d.day}>
                  <th scope="row" className={nameCell}>
                    {formatWeekday(d.day)}
                  </th>
                  <td className={dataCell}>{formatCount(d.activeUsers)}</td>
                  <td className={dataCell}>{formatCount(d.clicks)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ColumnChart
          label={shown === 'clicks' ? 'Clicks per day' : 'Active athletes per day'}
          columns={daily.map((d) => ({
            id: d.day,
            value: shown === 'clicks' ? d.clicks : d.activeUsers,
            tick: formatDay(d.day),
            title: formatWeekday(d.day),
            figure: `${formatPlural(d.clicks, 'click')}, ${formatPlural(d.activeUsers, 'athlete')}`,
          }))}
        />
      )}
    </Panel>
  );
}
