import type { JSX } from 'react';
import { useUsageAthletes, useUsageSummary } from '../../../hooks/useUsage';
import type { UsageDays } from '../../../lib/usage-api';
import {
  athleteName,
  controlName,
  countDays,
  formatCount,
  formatInstant,
  formatPlural,
} from '../../../lib/usage-report';
import { cn } from '../../../lib/utils';
import { Card } from '../../primitives/Card';
import { Empty, LoadMore, Meter, UsageContent } from './Parts';
import { dataCell, headCell, nameCell, table } from './styles';

/** An athlete the page has opened. */
export interface PickedAthlete {
  userId: string;
  name: string;
}

/** The athletes who used the app, most active first. */
export function AthletesView({
  days,
  onPick,
}: {
  days: UsageDays;
  onPick: (athlete: PickedAthlete) => void;
}): JSX.Element {
  const athletes = useUsageAthletes(days);
  // Only for the features' names, which this list has as keys. Without it the
  // key itself is legible enough.
  const features = useUsageSummary(days).data?.features;
  const featureLabel = (key: string) =>
    features?.find((f) => f.key === key)?.label ?? controlName(key);
  const dayCount = countDays(days);

  return (
    <UsageContent read={athletes}>
      {(list) => {
        if (list.length === 0) {
          return (
            <Card interactive={false}>
              <Empty>No athlete used the app on these days.</Empty>
            </Card>
          );
        }
        const mostClicks = Math.max(...list.map((a) => a.clicks), 1);
        return (
          <div className="grid gap-3">
            <Card interactive={false} className="min-w-0">
              <div className="overflow-x-auto">
                <table className={table}>
                  <thead>
                    <tr>
                      <th scope="col" className={cn(headCell, 'text-left')}>
                        Athlete
                      </th>
                      <th scope="col" className={headCell}>
                        Clicks
                      </th>
                      <th scope="col" className={headCell}>
                        Days active
                      </th>
                      <th scope="col" className={headCell}>
                        Uses most
                      </th>
                      <th scope="col" className={headCell}>
                        Last used
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((athlete) => {
                      const name = athleteName(athlete.name, athlete.userId);
                      return (
                        // The button in the first cell is the control; its click arrives here too.
                        <tr
                          key={athlete.userId}
                          onClick={() => onPick({ userId: athlete.userId, name })}
                          className="cursor-pointer transition-colors hover:bg-surface-2"
                        >
                          <th scope="row" className={nameCell}>
                            <button type="button">{name}</button>
                          </th>
                          <td className={dataCell}>
                            <span className="flex items-center justify-end gap-2.5">
                              <Meter share={athlete.clicks / mostClicks} className="w-24" />
                              <span className="min-w-10">{formatCount(athlete.clicks)}</span>
                            </span>
                          </td>
                          <td className={dataCell}>
                            {athlete.activeDays} of {dayCount}
                          </td>
                          <td className={cn(dataCell, 'font-sans')}>
                            {athlete.topFeature ? featureLabel(athlete.topFeature) : '–'}
                          </td>
                          <td className={dataCell}>{formatInstant(athlete.lastUsedAt)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {athletes.hasMore && (
                <LoadMore isLoading={athletes.isLoadingMore} onClick={athletes.loadMore} />
              )}
            </Card>
            <p className="text-[13px] text-faint">
              {formatPlural(athletes.total, 'athlete')} used the app in this period. Last used is in
              your local time.
            </p>
          </div>
        );
      }}
    </UsageContent>
  );
}
