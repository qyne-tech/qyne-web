import { useRef, useState, type JSX } from 'react';
import type { UsageDays } from '../../../lib/usage-api';
import {
  includesDay,
  resolveDays,
  selectableDays,
  withDay,
  type DaysChoice,
} from '../../../lib/usage-report';
import { Segmented } from './Parts';

const PRESETS = [
  { value: 1, label: 'Today' },
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
];

/** The days every figure on the page covers: the last few, or any two dates. */
export function DaysPicker({
  choice,
  onChange,
}: {
  choice: DaysChoice;
  onChange: (choice: DaysChoice) => void;
}): JSX.Element {
  const days = resolveDays(choice);
  const allowed = selectableDays();
  const setEnd = (end: keyof UsageDays) => (day: string) =>
    onChange({ kind: 'dates', ...withDay(days, end, day) });

  return (
    <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
      <Segmented
        label="Days shown"
        options={PRESETS}
        value={choice.kind === 'last' ? choice.count : null}
        onChange={(count) => onChange({ kind: 'last', count })}
      />
      <div className="flex items-center gap-1.5 text-[13px] text-faint">
        <DayInput label="From" value={days.from} allowed={allowed} onChange={setEnd('from')} />
        to
        <DayInput label="To" value={days.to} allowed={allowed} onChange={setEnd('to')} />
      </div>
    </div>
  );
}

/**
 * One date. Picked from the calendar it is used at once. Typed, it passes
 * through dates nobody meant (the 2 of 20, the year 0002), so it is used on
 * Enter or on leaving; one that cannot be asked for goes back to what it was.
 */
function DayInput({
  label,
  value,
  allowed,
  onChange,
}: {
  label: string;
  value: string;
  allowed: UsageDays;
  onChange: (day: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const isTyping = useRef(false);
  const commit = (day: string | null) => {
    setDraft(null);
    if (day && day !== value && includesDay(allowed, day)) onChange(day);
  };
  return (
    <input
      type="date"
      aria-label={label}
      value={draft ?? value}
      min={allowed.from}
      max={allowed.to}
      onPointerDown={() => {
        isTyping.current = false;
      }}
      onKeyDown={(e) => {
        isTyping.current = true;
        if (e.key === 'Enter') commit(draft);
      }}
      onChange={(e) => {
        if (isTyping.current) setDraft(e.target.value);
        else commit(e.target.value);
      }}
      onBlur={() => commit(draft)}
      className="h-[38px] rounded-md border border-border bg-surface-2 px-2 text-[13px] text-ink [color-scheme:dark] focus:border-primary focus:outline-none"
    />
  );
}
