import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { fieldClass, fieldErrorClass } from '../../primitives/field-styles';
import { searchOptions } from '../../../lib/exercise-form';
import type { FormOption } from '../../../lib/exercise-library-api';
import { cn } from '../../../lib/utils';

/**
 * Search as you type over a master list (muscles, equipment, goals, ...).
 * Clicking shows nothing; the suggestions appear from the first letter and
 * narrow with each one: "kn" → "Knee …". Each shows its parent in grey (a
 * muscle's group). Up/down move, Enter picks, Esc closes, Backspace on an
 * empty box removes the last pick.
 */
export function SearchPicker({
  id,
  options,
  picked,
  onPick,
  onRemove,
  placeholder = 'Type to search…',
  hasError,
  isSingle = false,
  autoFocus = false,
  initialText = '',
}: {
  id: string;
  options: readonly FormOption[];
  /** The codes picked, in order. */
  picked: readonly string[];
  onPick: (code: string) => void;
  onRemove: (code: string) => void;
  placeholder?: string;
  hasError?: boolean;
  /** One value only: picking replaces it, and the box hides while it is set. */
  isSingle?: boolean;
  /** Focus the box when shown: in a sheet cell's editor. */
  autoFocus?: boolean;
  /** Start with this typed: the key that opened a sheet cell's editor. */
  initialText?: string;
}) {
  const [typed, setTyped] = useState(initialText);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);
  const [active, setActive] = useState(0);
  const listId = useId();
  const suggestions = searchOptions(options, typed, picked);
  const isOpen = suggestions.length > 0;
  const byCode = new Map(options.map((o) => [o.code, o]));
  const showInput = !isSingle || picked.length === 0;

  const pick = (code: string) => {
    onPick(code);
    setTyped('');
    setActive(0);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && isOpen) {
      event.preventDefault();
      setActive((i) => Math.min(i + 1, suggestions.length - 1));
    } else if (event.key === 'ArrowUp' && isOpen) {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === 'Enter') {
      // Never submits the form: Enter here means "pick".
      event.preventDefault();
      const choice = suggestions[active];
      if (choice) pick(choice.code);
    } else if (event.key === 'Escape' && typed !== '') {
      // Closes the list without closing the dialog around it.
      event.preventDefault();
      event.stopPropagation();
      setTyped('');
    } else if (event.key === 'Backspace' && typed === '' && picked.length > 0) {
      onRemove(picked[picked.length - 1]);
    }
  };

  return (
    <div className="relative">
      {picked.length > 0 && (
        <ul className={cn('flex flex-wrap gap-1.5', showInput && 'mb-2')}>
          {picked.map((code) => {
            const option = byCode.get(code);
            return (
              <li
                key={code}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface-2 pr-1 pl-2.5 text-[13px] text-ink"
              >
                {option?.name ?? code}
                {option && !option.active && <span className="text-warning">(retired)</span>}
                <button
                  type="button"
                  onClick={() => onRemove(code)}
                  aria-label={`Remove ${option?.name ?? code}`}
                  className="grid size-6 place-items-center rounded text-faint hover:bg-surface hover:text-ink"
                >
                  <X aria-hidden className="size-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {showInput && (
        <input
          ref={inputRef}
          id={id}
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => setTyped('')}
          placeholder={placeholder}
          autoComplete="off"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={isOpen ? `${listId}-${active}` : undefined}
          className={cn(fieldClass, hasError && fieldErrorClass)}
        />
      )}
      {isOpen && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-border bg-surface py-1 shadow-raised"
        >
          {suggestions.map((option, i) => {
            const context = Object.values(option.parents).find((p) => p !== null);
            return (
              <li
                key={option.code}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                // mousedown, not click: the input's blur would clear the list first.
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(option.code);
                }}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  'flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-sm',
                  i === active ? 'bg-surface-2 text-ink' : 'text-muted',
                )}
              >
                <span>{option.name}</span>
                {context && <span className="shrink-0 text-xs text-faint">{context.name}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
