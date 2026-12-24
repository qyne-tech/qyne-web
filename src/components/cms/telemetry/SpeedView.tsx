import { useState, type JSX } from 'react';
import { useUsageSummary } from '../../../hooks/useUsage';
import type { UsageDays } from '../../../lib/usage-api';
import {
  bySlowest,
  formatLoad,
  formatPlural,
  loadSpeed,
  rangeLabel,
  SLOW_LOAD_MS,
  WATCH_LOAD_MS,
  type LoadSpeed,
} from '../../../lib/usage-report';
import { cn } from '../../../lib/utils';
import { Card } from '../../primitives/Card';
import { Empty, Panel, Segmented, Tag, UsageContent } from './Parts';
import { dataCell, headCell, nameCell, table } from './styles';

type TimedFeature = ReturnType<typeof bySlowest>[number];

const SHOWN = [
  { value: 'screen', label: 'By screen' },
  { value: 'range', label: 'By time range' },
] as const;

const SPEED_TAG: Record<LoadSpeed, { label: string; tone: 'neutral' | 'warning' | 'danger' }> = {
  fine: { label: 'Fine', tone: 'neutral' },
  watch: { label: 'Watch', tone: 'warning' },
  slow: { label: 'Slow', tone: 'danger' },
};
const SPEED_TEXT: Record<LoadSpeed, string> = {
  fine: '',
  watch: 'text-warning',
  slow: 'text-danger',
};

/** How long athletes wait for each screen, and for each of its range tabs. */
export function SpeedView({ days }: { days: UsageDays }): JSX.Element {
  return (
    <UsageContent read={useUsageSummary(days)}>
      {(summary) => <Speed features={bySlowest(summary.features)} />}
    </UsageContent>
  );
}

function Speed({ features }: { features: readonly TimedFeature[] }) {
  const [shown, setShown] = useState<(typeof SHOWN)[number]['value']>('screen');
  if (features.length === 0) {
    return (
      <Card interactive={false}>
        <Empty>No loads were timed on these days.</Empty>
      </Card>
    );
  }
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Loading speed" options={SHOWN} value={shown} onChange={setShown} />
        <p className="text-[13px] text-faint">
          By the slowest 5%. Watch: over {WATCH_LOAD_MS / 1000} s. Slow: over {SLOW_LOAD_MS / 1000}{' '}
          s.
        </p>
      </div>
      {shown === 'screen' ? <ByScreen features={features} /> : <ByRange features={features} />}
    </div>
  );
}

function ByScreen({ features }: { features: readonly TimedFeature[] }) {
  // Slowest first, so the first row sets the scale, to the next whole second.
  const scaleSeconds = Math.max(1, Math.ceil(features[0].loadP95Ms / 1000));
  const at = (ms: number) => `${(ms / (scaleSeconds * 1000)) * 100}%`;
  return (
    <Panel
      title="Typical and slowest loads"
      aside={
        <div aria-hidden className="flex flex-wrap gap-4 text-[13px] text-muted">
          <span className="inline-flex items-center gap-2">
            <span className="size-2.5 rounded-full bg-primary" />
            Typical
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="size-2.5 rounded-full border-2 border-muted" />
            Slowest 5% start here
          </span>
          <span className="text-faint">Scale 0 to {scaleSeconds} s</span>
        </div>
      }
    >
      <ul>
        {features.map((feature) => {
          const tag = SPEED_TAG[loadSpeed(feature.loadP95Ms)];
          return (
            <li
              key={feature.key}
              title={`${feature.label}: ${formatPlural(feature.loads, 'load')} timed`}
              className="grid grid-cols-[minmax(0,1fr)_42px_42px_56px] items-center gap-x-3 gap-y-1 py-1.5 text-sm sm:grid-cols-[130px_minmax(0,1fr)_52px_52px_60px]"
            >
              <span className="truncate">{feature.label}</span>
              <span
                aria-hidden
                className="relative h-4 max-sm:order-last max-sm:col-span-full max-sm:mx-1.5"
              >
                <span className="absolute inset-x-0 top-[7px] h-0.5 bg-surface-2" />
                <span
                  className="absolute top-[7px] h-0.5 bg-faint"
                  style={{
                    left: at(feature.loadP50Ms),
                    width: at(feature.loadP95Ms - feature.loadP50Ms),
                  }}
                />
                <span
                  className="absolute top-[3px] size-2.5 -translate-x-1/2 rounded-full border-2 border-muted bg-surface"
                  style={{ left: at(feature.loadP95Ms) }}
                />
                <span
                  className="absolute top-[3px] size-2.5 -translate-x-1/2 rounded-full bg-primary ring-2 ring-surface"
                  style={{ left: at(feature.loadP50Ms) }}
                />
              </span>
              <span className="text-right font-mono text-[13px] text-muted">
                <span className="sr-only">Typically </span>
                {formatLoad(feature.loadP50Ms)}
              </span>
              <span className="text-right font-mono text-[13px] text-muted">
                <span className="sr-only">Slowest 5% at least </span>
                {formatLoad(feature.loadP95Ms)}
              </span>
              <span className="text-right">
                <Tag tone={tag.tone}>{tag.label}</Tag>
              </span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function ByRange({ features }: { features: readonly TimedFeature[] }) {
  const ranged = features.filter((f) => f.ranges.length > 0);
  if (ranged.length === 0) {
    return (
      <Card interactive={false}>
        <Empty>No range tab was timed on these days.</Empty>
      </Card>
    );
  }
  return (
    <Card interactive={false} className="min-w-0 overflow-x-auto">
      <table className={table}>
        <thead>
          <tr>
            <th scope="col" className={cn(headCell, 'text-left')}>
              Typical / slowest 5%
            </th>
            {ranged[0].ranges.map(({ range }) => (
              <th key={range} scope="col" className={headCell}>
                {rangeLabel(range)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ranged.map((feature) => (
            <tr key={feature.key}>
              <th scope="row" className={nameCell}>
                {feature.label}
              </th>
              {feature.ranges.map((use) => (
                <td key={use.range} className={dataCell}>
                  {use.loadP95Ms === null ? (
                    '–'
                  ) : (
                    <>
                      {formatLoad(use.loadP50Ms)} /{' '}
                      <span className={SPEED_TEXT[loadSpeed(use.loadP95Ms)]}>
                        {formatLoad(use.loadP95Ms)}
                      </span>
                    </>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
