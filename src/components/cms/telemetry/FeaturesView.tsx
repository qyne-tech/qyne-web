import { Fragment, useState, type JSX } from 'react';
import { ArrowDown, ArrowUp, ChevronRight } from 'lucide-react';
import { useUsageSummary } from '../../../hooks/useUsage';
import type { UsageDays, UsageFeature, UsageGroup } from '../../../lib/usage-api';
import {
  attempts,
  controlName,
  formatCount,
  formatInstant,
  formatLoad,
  formatStay,
  GROUP_LABEL,
  nextSort,
  opensOn,
  rangeCount,
  rangeLabel,
  sortFeatures,
  timesUsed,
  type FeatureSort,
  type FeatureSortKey,
} from '../../../lib/usage-report';
import { cn } from '../../../lib/utils';
import { Card } from '../../primitives/Card';
import { Meter, MeterList, Segmented, Tag, UsageContent } from './Parts';
import { dataCell, headCell, nameCell, table } from './styles';

const COLUMNS: ReadonlyArray<{ key: FeatureSortKey; label: string }> = [
  { key: 'label', label: 'Feature' },
  { key: 'group', label: 'Group' },
  { key: 'used', label: 'Times used' },
  { key: 'clicks', label: 'Clicks' },
  { key: 'users', label: 'Athletes' },
  { key: 'activeDays', label: 'Days used' },
  { key: 'medianTimeMs', label: 'Typical visit' },
  { key: 'lastUsedAt', label: 'Last used' },
];

const GROUPS: ReadonlyArray<{ value: UsageGroup | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'account', label: GROUP_LABEL.account },
  { value: 'metric', label: GROUP_LABEL.metric },
  { value: 'action', label: GROUP_LABEL.action },
  { value: 'device', label: GROUP_LABEL.device },
];

/** Every counted feature in one sortable table, the unused ones as well. */
export function FeaturesView({ days }: { days: UsageDays }): JSX.Element {
  return (
    <UsageContent read={useUsageSummary(days)}>
      {(summary) => <Features features={summary.features} />}
    </UsageContent>
  );
}

function Features({ features }: { features: readonly UsageFeature[] }) {
  const [group, setGroup] = useState<UsageGroup | 'all'>('all');
  const [sort, setSort] = useState<FeatureSort>({ key: 'used', descending: true });
  const [openKey, setOpenKey] = useState<string | null>(null);

  const listed = sortFeatures(
    features.filter((f) => group === 'all' || f.group === group),
    sort,
  );
  const mostTimes = Math.max(...listed.map(timesUsed), 1);
  const unusedCount = listed.filter((f) => timesUsed(f) === 0).length;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Feature group" options={GROUPS} value={group} onChange={setGroup} />
        <p className="text-[13px] text-faint">{unusedCount} not used in this period</p>
      </div>
      <Card interactive={false} className="min-w-0 overflow-x-auto">
        <table className={table}>
          <thead>
            <tr>
              {COLUMNS.map((column) => (
                <SortableHeading
                  key={column.key}
                  label={column.label}
                  isText={column.key === 'label' || column.key === 'group'}
                  order={
                    sort.key !== column.key ? null : sort.descending ? 'descending' : 'ascending'
                  }
                  onSort={() => setSort((was) => nextSort(was, column.key))}
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {listed.map((feature) => {
              const isOpen = feature.key === openKey;
              return (
                <Fragment key={feature.key}>
                  <FeatureRow
                    feature={feature}
                    mostTimes={mostTimes}
                    isOpen={isOpen}
                    onToggle={() => setOpenKey(isOpen ? null : feature.key)}
                  />
                  {isOpen && (
                    <tr>
                      <td colSpan={COLUMNS.length} className="border-b border-border bg-bg p-5">
                        <FeatureDetail feature={feature} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </Card>
      <p className="text-[13px] text-faint">
        Times used counts a screen being opened or, for a button with no screen of its own, its
        taps. Log-ins, sign-ups and connections count by their attempts when there were more of
        those. Last used is the last time on these days, in your local time.
      </p>
    </div>
  );
}

function SortableHeading({
  label,
  isText,
  order,
  onSort,
}: {
  label: string;
  isText: boolean;
  /** `null` when the table is sorted by another column. */
  order: 'ascending' | 'descending' | null;
  onSort: () => void;
}) {
  const Arrow = order === 'descending' ? ArrowDown : ArrowUp;
  return (
    <th scope="col" aria-sort={order ?? undefined} className={cn(headCell, isText && 'text-left')}>
      <button
        type="button"
        onClick={onSort}
        className={cn('inline-flex items-center gap-1 hover:text-ink', order && 'text-ink')}
      >
        {label}
        {order && <Arrow aria-hidden className="size-3.5" />}
      </button>
    </th>
  );
}

function FeatureRow({
  feature,
  mostTimes,
  isOpen,
  onToggle,
}: {
  feature: UsageFeature;
  mostTimes: number;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const times = timesUsed(feature);
  // The service tells athletes and days by clicks, so for a feature known only
  // by its results they are not zero but unknown.
  const isResultsOnly = feature.clicks === 0 && attempts(feature) > 0;
  return (
    // The button in the first cell is the control; its click arrives here too.
    <tr
      onClick={onToggle}
      className={cn(
        'cursor-pointer transition-colors hover:bg-surface-2',
        times === 0 && 'opacity-60',
      )}
    >
      <th scope="row" className={nameCell}>
        <button type="button" aria-expanded={isOpen} className="inline-flex items-center gap-1.5">
          <ChevronRight
            aria-hidden
            className={cn('size-3.5 text-faint transition-transform', isOpen && 'rotate-90')}
          />
          {feature.label}
        </button>
      </th>
      <td className={cn(dataCell, 'text-left')}>
        <Tag>{GROUP_LABEL[feature.group]}</Tag>
      </td>
      <td className={dataCell}>
        <span className="flex items-center justify-end gap-2.5">
          <Meter share={times / mostTimes} className="w-24" />
          <span className="min-w-10">{formatCount(times)}</span>
        </span>
      </td>
      <td className={dataCell}>{formatCount(feature.clicks)}</td>
      <td className={dataCell}>{isResultsOnly ? '–' : formatCount(feature.users)}</td>
      <td className={dataCell}>{isResultsOnly ? '–' : feature.activeDays}</td>
      <td className={dataCell}>{formatStay(feature.medianTimeMs)}</td>
      <td className={dataCell}>{formatInstant(feature.lastUsedAt)}</td>
    </tr>
  );
}

function FeatureDetail({ feature }: { feature: UsageFeature }) {
  const home = opensOn(feature.ranges);
  return (
    <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
      <div>
        <h3 className="mb-2 text-[15px]">Time-range tabs</h3>
        {feature.ranges.length > 0 ? (
          <MeterList
            items={feature.ranges.map((use) => {
              const views = rangeCount(use, 'views');
              return {
                id: use.range,
                label: `${rangeLabel(use.range)}${use.range === home ? ' (opens here)' : ''}`,
                value: views,
                figure: formatCount(views),
              };
            })}
          />
        ) : (
          <p className="text-[13px] text-faint">No range tab was used.</p>
        )}
      </div>
      <div>
        <h3 className="mb-2 text-[15px]">Taps inside</h3>
        {feature.taps.length > 0 ? (
          <MeterList
            items={feature.taps.map((tap) => ({
              id: tap.detail,
              label: controlName(tap.detail),
              value: tap.count,
              figure: formatCount(tap.count),
            }))}
          />
        ) : (
          <p className="text-[13px] text-faint">No other control was tapped.</p>
        )}
        {feature.loadP50Ms !== null && (
          <p className="mt-3 text-[13px] text-faint">
            Loads in {formatLoad(feature.loadP50Ms)} typically, {formatLoad(feature.loadP95Ms)} or
            more for the slowest 5%.
          </p>
        )}
      </div>
    </div>
  );
}
