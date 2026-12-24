import { useState, type JSX } from 'react';
import { axisTop, formatCount, spreadTicks } from '../../../lib/usage-report';
import { cn } from '../../../lib/utils';

interface Column {
  id: string;
  value: number;
  /** Under the axis, where there is room. */
  tick: string;
  /** What the column is, in the tooltip and to a screen reader. */
  title: string;
  /** Its figure in words: "212 clicks". */
  figure: string;
}

/** The most names the axis carries. */
const MAX_TICKS = 7;
/** Past this many columns there is no room for a gap between them. */
const GAPLESS_FROM = 120;

/**
 * Columns over time, one colour. Hovering one shows its figure; with
 * `onSelect` each is a button, and the others dim while one is selected.
 */
export function ColumnChart({
  label,
  columns,
  selectedId = null,
  onSelect,
}: {
  /** What the chart shows, for a screen reader. */
  label: string;
  columns: readonly Column[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
}): JSX.Element {
  const [shownIndex, setShownIndex] = useState<number | null>(null);
  const top = axisTop(Math.max(...columns.map((c) => c.value), 0));
  const lines = [top, top / 2].filter(Number.isInteger);
  const shown = shownIndex === null ? undefined : columns[shownIndex];
  const centre = (index: number) => (index + 0.5) / columns.length;

  return (
    <div className="ml-9">
      <div
        className={cn(
          'relative flex h-[180px] items-end border-b border-border',
          columns.length < GAPLESS_FROM && 'gap-0.5',
        )}
        role={onSelect && 'group'}
        aria-label={onSelect && label}
        onPointerLeave={() => setShownIndex(null)}
      >
        {lines.map((line) => (
          <div
            key={line}
            aria-hidden
            className="absolute inset-x-0 border-t border-border/70"
            style={{ bottom: `${(line / top) * 100}%` }}
          >
            <span className="absolute -top-[9px] right-full mr-2 font-mono text-xs leading-[18px] text-faint">
              {formatCount(line)}
            </span>
          </div>
        ))}

        {columns.map((column, index) => {
          const fill = column.value > 0 && (
            <span
              className={cn(
                'block min-h-0.5 w-full max-w-6 rounded-t-sm bg-primary transition-opacity',
                index === shownIndex && 'bg-primary-light',
                selectedId !== null && selectedId !== column.id && 'opacity-35',
              )}
              style={{ height: `${(column.value / top) * 100}%` }}
            />
          );
          const shared = {
            className: 'relative flex h-full min-w-0 flex-1 items-end justify-center',
            onPointerEnter: () => setShownIndex(index),
          };
          return onSelect ? (
            <button
              key={column.id}
              type="button"
              {...shared}
              aria-label={`${column.title}, ${column.figure}`}
              aria-pressed={selectedId === column.id}
              onFocus={() => setShownIndex(index)}
              onBlur={() => setShownIndex(null)}
              onClick={() => onSelect(column.id)}
            >
              {fill}
            </button>
          ) : (
            <div key={column.id} aria-hidden {...shared}>
              {fill}
            </div>
          );
        })}

        {shown && shownIndex !== null && (
          <div
            aria-hidden
            className="pointer-events-none absolute bottom-full z-raised mb-1 rounded-md border border-border bg-surface-2 px-2.5 py-1.5 text-[13px] whitespace-nowrap shadow-raised"
            // Shifted by as much as it is along, so it never leaves the chart.
            style={{
              left: `${centre(shownIndex) * 100}%`,
              transform: `translateX(-${centre(shownIndex) * 100}%)`,
            }}
          >
            <span className="block text-muted">{shown.title}</span>
            {shown.figure}
          </div>
        )}
      </div>

      <div aria-hidden className="relative mt-2 h-[18px] font-mono text-xs text-faint">
        {spreadTicks(columns.length, MAX_TICKS).map((index, position) => (
          <span
            key={columns[index].id}
            // Every other name on a phone, where all of them would touch.
            className={cn('absolute whitespace-nowrap', position % 2 === 1 && 'max-sm:hidden')}
            style={
              columns.length <= MAX_TICKS
                ? { left: `${centre(index) * 100}%`, transform: 'translateX(-50%)' }
                : {
                    left: `${centre(index) * 100}%`,
                    transform: `translateX(-${centre(index) * 100}%)`,
                  }
            }
          >
            {columns[index].tick}
          </span>
        ))}
      </div>

      {!onSelect && (
        <ul aria-label={label} className="sr-only">
          {columns.map((column) => (
            <li key={column.id}>
              {column.title}: {column.figure}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
