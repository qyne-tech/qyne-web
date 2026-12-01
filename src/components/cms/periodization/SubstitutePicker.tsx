import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { StatusTag } from './FormBits';
import { fieldClass, fieldErrorClass } from '../../primitives/field-styles';
import { move } from '../../../lib/exercise-form';
import { listExercises, type ExerciseSummary } from '../../../lib/exercise-library-api';
import { cn } from '../../../lib/utils';

/** Wait this long after the last key before asking the service. */
const SEARCH_DELAY_MS = 250;
/** The library can grow to thousands, so the search starts at two letters. */
const MIN_LETTERS = 2;

/**
 * The exercises that can stand in for this one, best first. Searched on the
 * service, not in the browser, because the library is large. A published
 * exercise may list only published substitutes; the service says so on save.
 */
export function SubstitutePicker({
  currentCode,
  picked,
  onChange,
  hasError,
}: {
  /** The exercise being edited: never its own substitute. */
  currentCode: string;
  picked: readonly string[];
  onChange: (codes: string[]) => void;
  hasError?: boolean;
}) {
  const [typed, setTyped] = useState('');
  const [found, setFound] = useState<ExerciseSummary[]>([]);
  const [known, setKnown] = useState<Record<string, ExerciseSummary>>({});

  useEffect(() => {
    const query = typed.trim();
    if (query.length < MIN_LETTERS) return;
    let isLive = true;
    const timer = setTimeout(() => {
      listExercises({ q: query, limit: 10 }).then(
        (page) => {
          if (!isLive) return;
          setFound(page.items);
          setKnown((k) => ({ ...k, ...Object.fromEntries(page.items.map((i) => [i.exerciseCode, i])) }));
        },
        () => isLive && setFound([]),
      );
    }, SEARCH_DELAY_MS);
    return () => {
      isLive = false;
      clearTimeout(timer);
    };
  }, [typed]);

  const suggestions =
    typed.trim().length < MIN_LETTERS
      ? []
      : found.filter((e) => e.exerciseCode !== currentCode && !picked.includes(e.exerciseCode));

  const add = (code: string) => {
    onChange([...picked, code]);
    setTyped('');
  };

  return (
    <div className="relative">
      {picked.length > 0 && (
        <ol className="mb-2 flex flex-col gap-1.5">
          {picked.map((code, i) => {
            const exercise = known[code];
            return (
              <li
                key={code}
                className="flex items-center gap-2 rounded-md border border-border bg-surface-2 px-2.5 py-1.5 text-sm"
              >
                <span className="w-5 font-mono text-xs text-faint">{i + 1}</span>
                <span className="flex-1 text-ink">{exercise?.name ?? code}</span>
                {exercise && <StatusTag status={exercise.status} />}
                <IconButton label="Move up" onClick={() => onChange(move(picked, i, -1))} disabled={i === 0}>
                  <ArrowUp aria-hidden className="size-3.5" />
                </IconButton>
                <IconButton
                  label="Move down"
                  onClick={() => onChange(move(picked, i, 1))}
                  disabled={i === picked.length - 1}
                >
                  <ArrowDown aria-hidden className="size-3.5" />
                </IconButton>
                <IconButton label={`Remove ${exercise?.name ?? code}`} onClick={() => onChange(picked.filter((c) => c !== code))}>
                  <X aria-hidden className="size-3.5" />
                </IconButton>
              </li>
            );
          })}
        </ol>
      )}
      <input
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (suggestions[0]) add(suggestions[0].exerciseCode);
          }
        }}
        onBlur={() => setTyped('')}
        placeholder="Type two letters of an exercise…"
        autoComplete="off"
        aria-label="Search exercises to add as a substitute"
        className={cn(fieldClass, hasError && fieldErrorClass)}
      />
      {suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-border bg-surface py-1 shadow-raised"
        >
          {suggestions.map((e) => (
            <li
              key={e.exerciseCode}
              role="option"
              aria-selected={false}
              onMouseDown={(event) => {
                event.preventDefault();
                add(e.exerciseCode);
              }}
              className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-sm text-muted hover:bg-surface-2 hover:text-ink"
            >
              <span>{e.name}</span>
              <StatusTag status={e.status} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="grid size-7 place-items-center rounded text-faint hover:bg-surface hover:text-ink disabled:opacity-30"
    >
      {children}
    </button>
  );
}
