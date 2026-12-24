import type { JSX, ReactNode } from 'react';
import { usageErrorMessage } from '../../../lib/usage-report';
import type { UsageRead } from '../../../hooks/useUsage';
import { cn } from '../../../lib/utils';
import { Button } from '../../primitives/Button';
import { Card } from '../../primitives/Card';

/** A titled card. `flush` lets a table or list reach the card's edges. */
export function Panel({
  title,
  note,
  aside,
  flush = false,
  children,
}: {
  title: string;
  note?: string;
  /** A control for the heading's right-hand side. */
  aside?: ReactNode;
  flush?: boolean;
  children: ReactNode;
}): JSX.Element {
  return (
    <Card interactive={false} className={cn('min-w-0', flush ? 'overflow-hidden' : 'p-5')}>
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-x-4 gap-y-2',
          flush ? 'px-5 pt-5 pb-3' : 'mb-4',
        )}
      >
        <h3 className="text-[15px]">{title}</h3>
        {note && <p className="text-[13px] text-faint">{note}</p>}
        {aside}
      </div>
      {children}
    </Card>
  );
}

/** A few choices side by side, one of them on. */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  /** `null` when none of them is on. */
  value: T | null;
  onChange: (value: T) => void;
}): JSX.Element {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex max-w-full overflow-x-auto rounded-md border border-border bg-surface"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            'h-9 shrink-0 px-3 text-[13px] whitespace-nowrap transition-colors not-first:border-l not-first:border-border focus-visible:-outline-offset-2',
            option.value === value ? 'bg-surface-2 text-ink' : 'text-muted hover:text-ink',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** A thin horizontal bar, `share` (0 to 1) of its track. */
export function Meter({ share, className }: { share: number; className?: string }): JSX.Element {
  return (
    <span
      aria-hidden
      className={cn('block h-2 overflow-hidden rounded-sm bg-surface-2', className)}
    >
      <span
        className="block h-full rounded-r-sm bg-primary"
        style={{ width: `${Math.min(1, Math.max(0, share)) * 100}%` }}
      />
    </span>
  );
}

/** One bar of a `MeterList`. */
export interface MeterItem {
  id: string;
  label: string;
  value: number;
  /** The figure as written at the end of the bar. */
  figure: string;
}

/** Named bars on one scale. `max` ties two lists to the same scale. */
export function MeterList({
  items,
  max,
}: {
  items: readonly MeterItem[];
  max?: number;
}): JSX.Element {
  const top = max ?? Math.max(...items.map((item) => item.value), 0);
  return (
    <ul>
      {items.map((item) => (
        <li
          key={item.id}
          className="grid grid-cols-[minmax(0,132px)_minmax(0,1fr)_56px] items-center gap-3 py-1.5 text-sm"
        >
          <span className="truncate" title={item.label}>
            {item.label}
          </span>
          <Meter share={top > 0 ? item.value / top : 0} />
          <span className="text-right font-mono text-[13px] text-muted">{item.figure}</span>
        </li>
      ))}
    </ul>
  );
}

type TagTone = 'neutral' | 'good' | 'warning' | 'danger';

const TAG_TONE: Record<TagTone, string> = {
  neutral: 'border-border text-muted',
  good: 'border-primary/30 text-primary',
  warning: 'border-warning/30 text-warning',
  danger: 'border-danger/35 text-danger',
};

/** A small outlined label. */
export function Tag({
  tone = 'neutral',
  children,
}: {
  tone?: TagTone;
  children: ReactNode;
}): JSX.Element {
  return (
    <span className={cn('inline-block rounded-sm border px-1.5 font-sans text-xs', TAG_TONE[tone])}>
      {children}
    </span>
  );
}

/** In place of a list with nothing in it. */
export function Empty({ children }: { children: ReactNode }): JSX.Element {
  return <p className="px-5 py-9 text-center text-sm text-muted">{children}</p>;
}

/**
 * A read on the page: loading, failed with a retry, or its data. Figures for
 * other days stay, dimmed, until the new ones are in; and when a later read
 * fails, the figures already here stay under the reason.
 */
export function UsageContent<T>({
  read,
  children,
}: {
  read: UsageRead<T>;
  children: (data: T) => ReactNode;
}): JSX.Element {
  const failure = read.error !== null && (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-danger/40 bg-danger/8 px-3.5 py-2.5 text-[13px]"
    >
      <span>{usageErrorMessage(read.error)}</span>
      <Button size="sm" variant="secondary" onClick={read.retry}>
        Try again
      </Button>
    </div>
  );
  if (read.data === undefined) {
    return failure || <p className="text-sm text-muted">Loading…</p>;
  }
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {failure}
      <div
        aria-busy={read.isUpdating}
        className={cn('min-w-0 transition-opacity', read.isUpdating && 'opacity-50')}
      >
        {children(read.data)}
      </div>
    </div>
  );
}

/** Under a list that has another page. */
export function LoadMore({
  isLoading,
  onClick,
}: {
  isLoading: boolean;
  onClick: () => void;
}): JSX.Element {
  return (
    <div className="flex justify-center p-4">
      <Button size="sm" variant="secondary" disabled={isLoading} onClick={onClick}>
        {isLoading ? 'Loading…' : 'Load more'}
      </Button>
    </div>
  );
}
