import { useState, type ReactNode, type JSX } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { UsageDays } from '../../../lib/usage-api';
import { resolveDays, type DaysChoice } from '../../../lib/usage-report';
import { cn } from '../../../lib/utils';
import { AthleteDetail } from './AthleteDetail';
import { AthletesView, type PickedAthlete } from './AthletesView';
import { ConnectionsView } from './ConnectionsView';
import { DaysPicker } from './DaysPicker';
import { FeaturesView } from './FeaturesView';
import { OverviewView } from './OverviewView';
import { RangesView } from './RangesView';
import { SpeedView } from './SpeedView';

const VIEWS = [
  {
    id: 'overview',
    label: 'Overview',
    blurb: 'Everything athletes did in the chosen days.',
  },
  {
    id: 'features',
    label: 'Features',
    blurb: 'Every tracked feature. Select one to see its tabs, taps and speed.',
  },
  {
    id: 'ranges',
    label: 'Time ranges',
    blurb:
      'Which tabs athletes pick inside each metric. The tab a screen opens on by itself is not counted as a pick.',
  },
  {
    id: 'speed',
    label: 'Loading speed',
    blurb: 'From opening a screen, or picking a tab, to its figures showing.',
  },
  {
    id: 'connections',
    label: 'Sign-up and connections',
    blurb: 'Who gets through sign-up, and whether each connection worked.',
  },
  {
    id: 'athletes',
    label: 'Athletes',
    blurb: 'Most active first. Select one to see what they used and every click.',
  },
] as const;

type ViewId = (typeof VIEWS)[number]['id'];

/**
 * The CMS's Telemetry section: how athletes use the app, read from
 * qyne-service's admin-only usage routes. It only reads. One choice of days
 * covers every view, and none of it changes the URL.
 */
export function TelemetryCms(): JSX.Element {
  const [viewId, setViewId] = useState<ViewId>('overview');
  const [choice, setChoice] = useState<DaysChoice>({ kind: 'last', count: 7 });
  const [athlete, setAthlete] = useState<PickedAthlete | null>(null);
  const view = VIEWS.find((v) => v.id === viewId) ?? VIEWS[0];
  const days = resolveDays(choice);

  const openView = (id: ViewId) => {
    setViewId(id);
    setAthlete(null);
  };

  return (
    <div className="grid gap-7 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-10">
      <nav
        aria-label="Telemetry views"
        className="flex gap-0.5 overflow-x-auto lg:sticky lg:top-28 lg:flex-col lg:self-start"
      >
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => openView(v.id)}
            aria-current={v.id === viewId ? 'true' : undefined}
            className={cn(
              'shrink-0 rounded-md px-3 py-2 text-left text-sm whitespace-nowrap transition-colors focus-visible:-outline-offset-2',
              v.id === viewId
                ? 'bg-surface-2 text-ink'
                : 'text-muted hover:bg-surface hover:text-ink',
            )}
          >
            {v.label}
          </button>
        ))}
      </nav>

      <div className="min-w-0">
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          {athlete ? (
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => setAthlete(null)}
                className="inline-flex items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline"
              >
                <ArrowLeft aria-hidden className="size-4" />
                All athletes
              </button>
              <h2 className="mt-2 text-h3 break-words text-ink">{athlete.name}</h2>
            </div>
          ) : (
            <div className="min-w-0">
              <h2 className="text-h3 text-ink">{view.label}</h2>
              <p className="mt-1 text-sm text-muted">{view.blurb}</p>
            </div>
          )}
          <DaysPicker choice={choice} onChange={setChoice} />
        </div>
        {/* A new athlete starts afresh: one's figures never stand in for another's. */}
        {athlete ? (
          <AthleteDetail key={athlete.userId} userId={athlete.userId} days={days} />
        ) : (
          viewContent(viewId, days, setAthlete)
        )}
      </div>
    </div>
  );
}

function viewContent(
  viewId: ViewId,
  days: UsageDays,
  onPickAthlete: (athlete: PickedAthlete) => void,
): ReactNode {
  switch (viewId) {
    case 'overview':
      return <OverviewView days={days} />;
    case 'features':
      return <FeaturesView days={days} />;
    case 'ranges':
      return <RangesView days={days} />;
    case 'speed':
      return <SpeedView days={days} />;
    case 'connections':
      return <ConnectionsView days={days} />;
    case 'athletes':
      return <AthletesView days={days} onPick={onPickAthlete} />;
  }
}
