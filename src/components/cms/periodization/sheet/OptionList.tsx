import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Check } from 'lucide-react';
import type { FormOption } from '../../../../lib/exercise-library-api';
import { cn } from '../../../../lib/utils';

/**
 * A short list to pick one value from, opened inside a sheet cell: up and
 * down move, Enter picks, Esc closes, and typing a letter jumps to the first
 * option starting with it. Retired options show only when already held.
 */
export function OptionList({
  options,
  value,
  onPick,
  onClose,
  allowNone = true,
}: {
  options: readonly FormOption[];
  value: string | null;
  onPick: (code: string | null) => void;
  onClose: () => void;
  /** Offer "None" first, to empty the cell. */
  allowNone?: boolean;
}) {
  const shown = options.filter((o) => o.active || o.code === value);
  const entries: Array<{ code: string | null; name: string }> = [
    ...(allowNone ? [{ code: null, name: 'None' }] : []),
    ...shown.map((o) => ({ code: o.code, name: o.name })),
  ];
  const start = Math.max(
    entries.findIndex((e) => e.code === value),
    0,
  );
  const [active, setActive] = useState(start);
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();

  useEffect(() => {
    listRef.current?.focus();
  }, []);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((i) => Math.min(i + 1, entries.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      onPick(entries[active]?.code ?? null);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    } else if (event.key.length === 1) {
      const letter = event.key.toLowerCase();
      const found = entries.findIndex((e) => e.code !== null && e.name.toLowerCase().startsWith(letter));
      if (found >= 0) setActive(found);
    }
  };

  return (
    <ul
      ref={listRef}
      role="listbox"
      tabIndex={-1}
      aria-activedescendant={`${id}-${active}`}
      onKeyDown={onKeyDown}
      className="max-h-64 overflow-y-auto py-1 outline-none"
    >
      {entries.map((entry, i) => (
        <li
          key={entry.code ?? '(none)'}
          id={`${id}-${i}`}
          role="option"
          aria-selected={entry.code === value}
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(entry.code);
          }}
          onMouseEnter={() => setActive(i)}
          className={cn(
            'flex cursor-pointer items-center justify-between gap-3 px-3 py-1.5 text-[13px]',
            i === active ? 'bg-surface-2 text-ink' : 'text-muted',
            entry.code === null && 'text-faint',
          )}
        >
          {entry.name}
          {entry.code === value && <Check aria-hidden className="size-3.5 text-primary" />}
        </li>
      ))}
    </ul>
  );
}
