import { useState, type JSX } from 'react';
import { useUsageSummary } from '../../../hooks/useUsage';
import type { UsageDays, UsageFeature } from '../../../lib/usage-api';
import {
  byMostUsed,
  formatCount,
  mostPicked,
  opensOn,
  rangeCount,
  rangeLabel,
  type RangeCount,
} from '../../../lib/usage-report';
import { cn } from '../../../lib/utils';
import { Card } from '../../primitives/Card';
import { Empty, MeterList, Panel, Segmented, UsageContent } from './Parts';
import { dataCell, headCell, nameCell, table } from './styles';

const COUNTS = [
  { value: 'picks', label: 'Picked by athletes' },
  { value: 'views', label: 'All views' },
] as const;

/** How strongly the least and the most used cells are tinted, in percent. */
const FAINTEST_TINT = 4;
const STRONGEST_TINT = 66;

/** Which range tabs athletes want in each metric. */
export function RangesView({ days }: { days: UsageDays }): JSX.Element {
  return (
    <UsageContent read={useUsageSummary(days)}>
      {(summary) => (
        <Ranges features={byMostUsed(summary.features.filter((f) => f.ranges.length > 0))} />
      )}
    </UsageContent>
  );
}

function Ranges({ features }: { features: readonly UsageFeature[] }) {
  const [count, setCount] = useState<RangeCount>('picks');
  if (features.length === 0) {
    return (
      <Card interactive={false}>
        <Empty>No screen with range tabs was opened on these days.</Empty>
      </Card>
    );
  }

  const tabs = features[0].ranges.map((use) => use.range);
  const totals = tabs.map((_, i) =>
    features.reduce((sum, f) => sum + rangeCount(f.ranges[i], count), 0),
  );
  const all = totals.reduce((sum, n) => sum + n, 0);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Count" options={COUNTS} value={count} onChange={setCount} />
        <p className="text-[13px] text-faint">
          All views also counts the tab each screen opens on.
        </p>
      </div>

      <Panel title="All metrics together" note={`share of ${count}`}>
        <MeterList
          items={tabs.map((tab, i) => ({
            id: tab,
            label: rangeLabel(tab),
            value: totals[i],
            figure: all > 0 ? `${Math.round((totals[i] / all) * 100)}%` : '0%',
          }))}
        />
      </Panel>

      <Card interactive={false} className="min-w-0 overflow-x-auto">
        <table className={table}>
          <thead>
            <tr>
              <th scope="col" className={cn(headCell, 'text-left')}>
                Metric
              </th>
              {tabs.map((tab) => (
                <th key={tab} scope="col" className={cn(headCell, 'text-center')}>
                  {rangeLabel(tab)}
                </th>
              ))}
              <th scope="col" className={cn(headCell, 'text-center')}>
                Opens on
              </th>
              <th scope="col" className={cn(headCell, 'text-center')}>
                Picked most
              </th>
            </tr>
          </thead>
          <tbody>
            {features.map((feature) => (
              <RangeRow key={feature.key} feature={feature} count={count} />
            ))}
          </tbody>
        </table>
      </Card>
      <p className="text-[13px] text-faint">
        Brighter means a larger share of that metric’s own {count}. A metric is listed once its
        range tabs have been used, so ECG, which has none, never is.
      </p>
    </div>
  );
}

function RangeRow({ feature, count }: { feature: UsageFeature; count: RangeCount }) {
  const total = feature.ranges.reduce((sum, use) => sum + rangeCount(use, count), 0);
  const home = opensOn(feature.ranges);
  const favourite = mostPicked(feature.ranges);
  return (
    <tr>
      <th scope="row" className={nameCell}>
        {feature.label}
      </th>
      {feature.ranges.map((use) => {
        const times = rangeCount(use, count);
        const share = total > 0 ? times / total : 0;
        const tint = Math.round(FAINTEST_TINT + share * (STRONGEST_TINT - FAINTEST_TINT));
        return (
          <td key={use.range} className="border-b border-border p-1">
            <span
              title={`${feature.label}, ${rangeLabel(use.range)}: ${formatCount(times)} ${count}, ${Math.round(share * 100)}%`}
              className="block min-w-12 rounded-sm px-1 py-2 text-center font-mono text-[13px] text-ink"
              style={{
                backgroundColor: `color-mix(in srgb, var(--color-primary) ${tint}%, var(--color-surface-2))`,
              }}
            >
              {formatCount(times)}
            </span>
          </td>
        );
      })}
      <td className={cn(dataCell, 'text-center')}>{home ? rangeLabel(home) : '–'}</td>
      <td className={cn(dataCell, 'text-center')}>{favourite ? rangeLabel(favourite) : '–'}</td>
    </tr>
  );
}
