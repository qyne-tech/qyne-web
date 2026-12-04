import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { OptionList } from './OptionList';
import { ChoiceToggles } from '../FormBits';
import { EquipmentEditor } from '../EquipmentEditor';
import { SearchPicker } from '../SearchPicker';
import { SubstitutePicker } from '../SubstitutePicker';
import { Button } from '../../../primitives/Button';
import { toggle } from '../../../../lib/exercise-form';
import type {
  EquipmentGroup,
  ExerciseForm,
  FormOptions,
  SheetLabels,
} from '../../../../lib/exercise-library-api';
import { columnOptions, labelOptions, type SheetColumn } from '../../../../lib/exercise-sheet';

/** Whether the lists a column edits with are here yet. */
export type ListState = 'ready' | 'loading' | 'error';

/** Kinds that show a list to pick from, and so wait for it. Search kinds accept typing at once. */
const WAITS_FOR_LIST = new Set<SheetColumn['kind']>(['pick-one', 'pick-many', 'level', 'unit', 'equipment']);

/** How an edit ends: kept or dropped, and where the selection goes next. */
export type EditEnd = 'stay' | 'down' | 'right' | 'left' | 'cancel';

/**
 * The editor of one sheet cell, opened in place. Text is typed in the cell;
 * lists open a panel under it. A list edit applies as it is made; text is
 * kept on Enter or Tab and dropped on Esc, as in a spreadsheet.
 */
export function CellEditor({
  column,
  row,
  options,
  labels,
  listState = 'ready',
  onRetry,
  initialText,
  onChange,
  onEnd,
}: {
  column: SheetColumn;
  row: ExerciseForm;
  options: FormOptions;
  /** The row's own names for its codes: shown while the column's list loads. */
  labels?: SheetLabels;
  /** The column's lists: loaded on the cursor reaching the column, usually before the edit opens. */
  listState?: ListState;
  onRetry?: () => void;
  /** A key typed on the selected cell starts the edit with it. */
  initialText?: string;
  onChange: (value: ExerciseForm[keyof ExerciseForm]) => void;
  onEnd: (end: EditEnd) => void;
}) {
  const value = row[column.key];
  const isListReady = listState === 'ready';
  // Until the list is here, the row's own names stand in, so picked values still read as names.
  const list = isListReady ? columnOptions(column, options) : labelOptions(column, labels);
  const note = isListReady ? null : <ListNote state={listState} onRetry={onRetry} />;

  if (!isListReady && WAITS_FOR_LIST.has(column.kind)) {
    return (
      <Panel width={240} onClose={() => onEnd('stay')}>
        {note}
      </Panel>
    );
  }

  switch (column.kind) {
    case 'text':
    case 'code':
      return (
        <TextEditor
          initial={initialText ?? (typeof value === 'string' ? value : '')}
          isCode={column.kind === 'code'}
          onCommit={(text, end) => {
            onChange(column.isRequired ? text : text.trim() === '' ? null : text);
            onEnd(end);
          }}
          onCancel={() => onEnd('cancel')}
        />
      );
    case 'pick-one':
    case 'fixed':
    case 'unit':
    case 'level':
      return (
        <Panel width={240} onClose={() => onEnd('stay')}>
          <OptionList
            options={list}
            value={value === null || value === undefined ? null : String(value)}
            onPick={(code) => {
              onChange(column.kind === 'level' ? (code === null ? null : Number(code)) : code);
              onEnd('stay');
            }}
            onClose={() => onEnd('stay')}
          />
        </Panel>
      );
    case 'search-one':
      return (
        <Panel width={300} onClose={() => onEnd('stay')}>
          <div className="p-2.5">
            <SearchPicker
              id={`cell-${column.key}`}
              isSingle
              options={list}
              picked={typeof value === 'string' && value ? [value] : []}
              onPick={(code) => {
                onChange(code);
                onEnd('stay');
              }}
              onRemove={() => onChange(null)}
              autoFocus
              initialText={initialText}
            />
            {note}
          </div>
        </Panel>
      );
    case 'search-many': {
      const picked = (value as string[] | undefined) ?? [];
      return (
        <Panel width={320} onClose={() => onEnd('stay')} done>
          <div className="p-2.5">
            <SearchPicker
              id={`cell-${column.key}`}
              options={list}
              picked={picked}
              onPick={(code) => onChange([...picked, code])}
              onRemove={(code) => onChange(picked.filter((c) => c !== code))}
              autoFocus
              initialText={initialText}
            />
            {note}
          </div>
        </Panel>
      );
    }
    case 'pick-many': {
      const picked = (value as string[] | undefined) ?? [];
      return (
        <Panel width={320} onClose={() => onEnd('stay')} done>
          <div className="p-3">
            <ChoiceToggles label={column.label} options={list} value={picked} onToggle={(code) => onChange(toggle(picked, code))} />
          </div>
        </Panel>
      );
    }
    case 'equipment':
      return (
        <Panel width={460} onClose={() => onEnd('stay')} done>
          <div className="p-3">
            <EquipmentEditor options={list} groups={(value as EquipmentGroup[] | undefined) ?? []} onChange={onChange} />
          </div>
        </Panel>
      );
    case 'substitutes':
      return (
        <Panel width={380} onClose={() => onEnd('stay')} done>
          <div className="p-3">
            <SubstitutePicker
              currentCode={row.exerciseCode}
              picked={(value as string[] | undefined) ?? []}
              onChange={onChange}
            />
          </div>
        </Panel>
      );
    case 'yes-no':
      // Toggled straight from the cell; there is nothing to open.
      return null;
  }
}

/** A list still loading, or one that failed, with a way to ask again. */
function ListNote({ state, onRetry }: { state: ListState; onRetry?: () => void }) {
  return state === 'error' ? (
    <p className="px-3 py-2.5 text-[13px] text-danger">
      The list could not be loaded.{' '}
      <button type="button" className="text-ink underline" onClick={onRetry}>
        Try again
      </button>
    </p>
  ) : (
    <p role="status" className="px-3 py-2.5 text-[13px] text-muted">
      Loading the list…
    </p>
  );
}

/** Text typed in the cell. Enter keeps it and moves down, Tab right, Esc drops it. */
export function TextEditor({
  initial,
  isCode,
  onCommit,
  onCancel,
}: {
  initial: string;
  isCode: boolean;
  onCommit: (text: string, end: EditEnd) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  const inputRef = useRef<HTMLInputElement>(null);
  const isDone = useRef(false);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    // A key that started the edit types over; F2 or a double-click edits at the end.
    input.setSelectionRange(input.value.length, input.value.length);
  }, []);

  const finish = (end: EditEnd) => {
    if (isDone.current) return;
    isDone.current = true;
    if (end === 'cancel') onCancel();
    else onCommit(text, end);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      finish('down');
    } else if (event.key === 'Tab') {
      event.preventDefault();
      finish(event.shiftKey ? 'left' : 'right');
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      finish('cancel');
    }
  };

  return (
    <input
      ref={inputRef}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={onKeyDown}
      onBlur={() => finish('stay')}
      spellCheck={!isCode}
      className={`absolute inset-0 z-20 h-full w-full bg-surface-2 px-2.5 text-[13px] text-ink outline-none ring-2 ring-primary ring-inset ${isCode ? 'font-mono' : ''}`}
    />
  );
}

/**
 * A panel under the cell for list editors. Closes on Esc or a click outside;
 * the edits it made are already applied.
 */
export function Panel({
  width,
  onClose,
  done,
  children,
}: {
  width: number;
  onClose: () => void;
  /** Show a Done button: for editors that stay open across several picks. */
  done?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onCloseRef.current();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  return (
    <div
      ref={ref}
      style={{ width }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
      className="absolute top-full left-0 z-30 mt-1 rounded-md border border-border bg-surface text-left shadow-raised"
    >
      {children}
      {done && (
        <div className="flex justify-end border-t border-border px-2.5 py-2">
          <Button size="sm" variant="secondary" onClick={onClose}>
            Done
          </Button>
        </div>
      )}
    </div>
  );
}
