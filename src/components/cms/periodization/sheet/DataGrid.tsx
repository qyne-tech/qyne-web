import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { CmsFieldError } from '../../../../lib/cms-api';
import {
  columnGroups,
  type GridColumn,
  type GridFocusRequest,
  type GridRowView,
} from '../../../../lib/data-grid';
import { moveSelection, type CellPosition, type MoveKey } from '../../../../lib/exercise-sheet';
import { cn } from '../../../../lib/utils';
import type { EditEnd } from './CellEditor';

const GUTTER_WIDTH = 64;

const MOVE_KEYS: Record<string, MoveKey> = {
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
};

/**
 * A spreadsheet: group bands over the headers, frozen first columns, a
 * status column on the right, and a formula bar showing the selected cell in
 * full with what is wrong with it. Arrows and Tab move; typing, Enter, F2 or
 * a double-click edit; Delete clears; Space flips a yes/no cell; Ctrl+S
 * saves. Leaving a row tells the page, which saves it.
 *
 * The page owns the rows: the grid shows them through `view`, `cellText` and
 * `renderEditor`, and reports every change back.
 */
export function DataGrid<Row>({
  label,
  columns,
  frozen,
  rows,
  view,
  cellText,
  lockedReason,
  renderEditor,
  onClear,
  onToggle,
  onRowLeave,
  onSaveAll,
  statusLabel,
  statusWidth,
  renderStatus,
  emptyText,
  focusRequest,
  onColumnSelect,
}: {
  /** The grid's accessible name. */
  label: string;
  columns: readonly GridColumn[];
  /** How many columns from the left stay in view. */
  frozen: number;
  rows: readonly Row[];
  /** How the grid shows a row; `index` is its place, for the row number. */
  view: (row: Row, index: number) => GridRowView;
  cellText: (row: Row, column: GridColumn) => string;
  /** Why a cell cannot be edited, or `null` when it can. */
  lockedReason: (row: Row, column: GridColumn) => string | null;
  renderEditor: (
    row: Row,
    column: GridColumn,
    initialText: string | undefined,
    onEnd: (end: EditEnd) => void,
  ) => ReactNode;
  onClear: (row: Row, column: GridColumn) => void;
  onToggle: (row: Row, column: GridColumn) => void;
  onRowLeave: (row: Row) => void;
  onSaveAll: () => void;
  statusLabel: string;
  statusWidth: number;
  renderStatus: (row: Row) => ReactNode;
  emptyText: string;
  focusRequest?: GridFocusRequest;
  /**
   * The cursor reached a column: the page can start loading what its cells
   * edit with, before the expert opens one. Keep it stable (useCallback).
   */
  onColumnSelect?: (column: GridColumn) => void;
}) {
  // The selection follows its row by key, so rows added or dropped above it
  // never move it onto another row.
  const [cursor, setCursor] = useState<{ key: string; column: number } | null>(null);
  const [editing, setEditing] = useState<{ initialText?: string } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const views = useMemo(() => rows.map((row, i) => view(row, i)), [rows, view]);
  const size = { rows: rows.length, columns: columns.length };
  const selected = useMemo<CellPosition | null>(() => {
    const row = cursor ? views.findIndex((v) => v.key === cursor.key) : -1;
    return cursor && row >= 0 ? { row, column: cursor.column } : null;
  }, [cursor, views]);
  const setSelected = (position: CellPosition) => {
    const key = views[position.row]?.key;
    if (key !== undefined) setCursor({ key, column: position.column });
  };

  // The page asks for a cell: a new row's first cell, ready to type in.
  const [handledNonce, setHandledNonce] = useState<number>();
  if (focusRequest && focusRequest.nonce !== handledNonce) {
    if (views.some((v) => v.key === focusRequest.rowKey)) {
      setHandledNonce(focusRequest.nonce);
      setCursor({ key: focusRequest.rowKey, column: focusRequest.column });
      setEditing(focusRequest.edit ? {} : null);
    }
  }

  // Leaving a row tells the page (which saves it). Tracked by key, so rows
  // added or removed above the selection do not count as leaving.
  const selectedKey = selected ? views[selected.row]?.key : undefined;
  const leftKey = useRef<string | undefined>(undefined);
  useEffect(() => {
    const previous = leftKey.current;
    leftKey.current = selectedKey;
    if (!previous || previous === selectedKey) return;
    const row = rows[views.findIndex((v) => v.key === previous)];
    if (row !== undefined) onRowLeave(row);
  }, [selectedKey, rows, views, onRowLeave]);

  const cursorColumn = selected ? columns[selected.column] : undefined;
  useEffect(() => {
    if (cursorColumn) onColumnSelect?.(cursorColumn);
  }, [cursorColumn, onColumnSelect]);

  // The selected cell stays in view as the selection moves.
  useEffect(() => {
    if (!selected) return;
    gridRef.current
      ?.querySelector(`[data-cell="${selected.row}:${selected.column}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selected]);

  const frozenLeft = useMemo(() => {
    const lefts: number[] = [];
    let left = GUTTER_WIDTH;
    columns.slice(0, frozen).forEach((c) => {
      lefts.push(left);
      left += c.width;
    });
    return lefts;
  }, [columns, frozen]);

  const groups = useMemo(() => columnGroups(columns), [columns]);

  const startEdit = (initialText?: string) => {
    if (!selected) return;
    const row = rows[selected.row];
    const column = columns[selected.column];
    if (row === undefined || !column || lockedReason(row, column) !== null) return;
    if (column.edit === 'none') return;
    if (column.edit === 'toggle') {
      onToggle(row, column);
      return;
    }
    setEditing({ initialText });
  };

  // After an edit, the keyboard goes back to the grid.
  const [refocus, setRefocus] = useState(0);
  useEffect(() => {
    if (refocus > 0) gridRef.current?.focus();
  }, [refocus]);

  const endEdit = (end: EditEnd) => {
    setEditing(null);
    if (selected && end !== 'stay' && end !== 'cancel') {
      const key: MoveKey = end === 'down' ? 'Enter' : end === 'right' ? 'Tab' : 'ShiftTab';
      setSelected(moveSelection(selected, key, size));
    }
    setRefocus((n) => n + 1);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (editing || !selected) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      onSaveAll();
      return;
    }
    const column = columns[selected.column];
    const row = rows[selected.row];
    const move = MOVE_KEYS[event.key] ?? (event.key === 'Tab' ? (event.shiftKey ? 'ShiftTab' : 'Tab') : undefined);
    if (move) {
      event.preventDefault();
      setSelected(moveSelection(selected, move, size));
    } else if (event.key === 'Enter' || event.key === 'F2') {
      event.preventDefault();
      startEdit();
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      if (row !== undefined && column && column.edit !== 'none' && lockedReason(row, column) === null) {
        onClear(row, column);
      }
    } else if (event.key === ' ' && column?.edit === 'toggle') {
      event.preventDefault();
      startEdit();
    } else if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      (column?.edit === 'text' || column?.edit === 'search')
    ) {
      event.preventDefault();
      startEdit(event.key);
    }
  };

  const selectedRow = selected ? rows[selected.row] : undefined;
  const selectedView = selected ? views[selected.row] : undefined;
  const selectedColumn = selected ? columns[selected.column] : undefined;
  const width = GUTTER_WIDTH + columns.reduce((n, c) => n + c.width, 0) + statusWidth;

  return (
    <div>
      {/* The formula bar: the selected cell in full, and what is wrong with it. */}
      <div className="flex min-h-12 items-start gap-3 rounded-t-lg border border-b-0 border-border bg-surface px-3.5 py-2.5 text-[13px]">
        {selectedRow !== undefined && selectedView && selectedColumn ? (
          <>
            <span className="shrink-0 rounded-sm bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-faint">
              {selectedView.label} · {selectedColumn.label}
            </span>
            <div className="min-w-0 flex-1">
              <p className="break-words text-ink">
                {cellText(selectedRow, selectedColumn) || <span className="text-faint">Empty</span>}
                {lockedReason(selectedRow, selectedColumn) && (
                  <span className="ml-2 text-faint">{lockedReason(selectedRow, selectedColumn)}</span>
                )}
              </p>
              {cellIssues(selectedView, selectedColumn).map((e, i) => (
                <p key={`${e.level}:${e.code}:${i}`} className={cn('mt-0.5', e.level === 'error' ? 'text-danger' : 'text-warning')}>
                  {e.message}
                </p>
              ))}
              {selectedView.problem && (
                <p className="mt-0.5 text-danger">
                  {selectedView.problem.message} {selectedView.problem.action}
                </p>
              )}
            </div>
          </>
        ) : (
          <span className="text-faint">
            Select a cell. Type or press Enter to edit; lists open under the cell. A row saves when you leave it, or with Ctrl+S.
          </span>
        )}
      </div>

      <div
        ref={gridRef}
        tabIndex={0}
        role="grid"
        aria-label={label}
        aria-rowcount={rows.length}
        onKeyDown={onKeyDown}
        className="max-h-[calc(100dvh-300px)] min-h-64 overflow-auto rounded-b-lg border border-border bg-bg outline-none focus-visible:border-primary/60"
      >
        <table className="border-separate border-spacing-0 text-[13px]" style={{ tableLayout: 'fixed', width }}>
          <colgroup>
            <col style={{ width: GUTTER_WIDTH }} />
            {columns.map((c) => (
              <col key={c.key} style={{ width: c.width }} />
            ))}
            <col style={{ width: statusWidth }} />
          </colgroup>
          <thead className="sticky top-0 z-20">
            <tr>
              <th className="sticky left-0 z-30 border-r border-b border-border bg-surface" />
              {groups.map((g, i) => (
                <th
                  key={`${g.group}:${i}`}
                  colSpan={g.span}
                  className={cn(
                    'border-r border-b border-border px-2.5 py-1.5 text-left',
                    i % 2 === 0 ? 'bg-surface' : 'bg-surface-2',
                    i === 0 && 'sticky z-30',
                  )}
                  style={i === 0 ? { left: GUTTER_WIDTH } : undefined}
                >
                  <span className="label text-faint">{g.group}</span>
                </th>
              ))}
              <th className="sticky right-0 z-30 border-b border-l border-border bg-surface" />
            </tr>
            <tr>
              <th className="sticky left-0 z-30 border-r border-b border-border bg-surface px-2 py-2 text-right font-mono text-[11px] font-normal text-faint">
                #
              </th>
              {columns.map((c, i) => (
                <th
                  key={c.key}
                  className={cn(
                    'truncate border-r border-b border-border bg-surface px-2.5 py-2 text-left text-xs font-medium text-muted',
                    i < frozen && 'sticky z-30',
                    i === frozen - 1 && 'shadow-[2px_0_0_var(--color-border)]',
                  )}
                  style={i < frozen ? { left: frozenLeft[i] } : undefined}
                  title={c.isRequired ? `${c.label}: needed` : c.label}
                >
                  {c.label}
                  {c.isRequired && <span aria-hidden className="ml-1 text-primary">•</span>}
                </th>
              ))}
              <th className="sticky right-0 z-30 border-b border-l border-border bg-surface px-2.5 py-2 text-left text-xs font-medium text-muted">
                {statusLabel}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={columns.length + 2} className="px-4 py-8 text-sm text-muted">
                  {emptyText}
                </td>
              </tr>
            )}
            {rows.map((row, r) => {
              const v = views[r];
              const isRowSelected = selected?.row === r;
              return (
                <tr key={v.key}>
                  <td
                    className={cn(
                      'sticky left-0 z-10 h-10 border-r border-b border-border px-2 text-right',
                      isRowSelected ? 'bg-surface-2' : 'bg-surface',
                    )}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden
                        className={cn(
                          'size-1.5 rounded-full',
                          v.state === 'error'
                            ? 'bg-danger'
                            : v.state === 'saving'
                              ? 'animate-pulse bg-info'
                              : v.state === 'dirty'
                                ? 'bg-warning'
                                : 'bg-transparent',
                        )}
                      />
                      <span className="font-mono text-[11px] text-faint">{v.label}</span>
                    </span>
                  </td>
                  {columns.map((column, c) => {
                    const isSelected = isRowSelected && selected?.column === c;
                    const issues = cellIssues(v, column);
                    const hasError = issues.some((e) => e.level === 'error');
                    const hasWarning = !hasError && issues.length > 0;
                    const text = cellText(row, column);
                    const locked = lockedReason(row, column) !== null;
                    return (
                      <td
                        key={column.key}
                        data-cell={`${r}:${c}`}
                        onMouseDown={() => {
                          if (!isSelected) {
                            setEditing(null);
                            setSelected({ row: r, column: c });
                          }
                        }}
                        onDoubleClick={() => startEdit()}
                        className={cn(
                          'relative h-10 cursor-cell border-r border-b border-border px-2.5',
                          c < frozen && 'sticky z-10',
                          c === frozen - 1 && 'shadow-[2px_0_0_var(--color-border)]',
                          hasError
                            ? 'bg-danger/10'
                            : isRowSelected
                              ? 'bg-surface-2/60'
                              : c < frozen
                                ? 'bg-surface'
                                : 'bg-bg',
                          locked || v.isMuted ? 'text-muted' : 'text-ink',
                          column.isMono && 'font-mono text-[12px]',
                        )}
                        style={c < frozen ? { left: frozenLeft[c] } : undefined}
                        title={hasError ? issues.map((e) => e.message).join(' ') : text || undefined}
                      >
                        <span className="block truncate">{text}</span>
                        {(hasError || hasWarning) && (
                          <span
                            aria-hidden
                            className={cn(
                              'absolute top-0 right-0 size-0 border-t-[7px] border-l-[7px] border-l-transparent',
                              hasError ? 'border-t-danger' : 'border-t-warning',
                            )}
                          />
                        )}
                        {isSelected && (
                          <span aria-hidden className="pointer-events-none absolute inset-0 z-10 ring-2 ring-primary ring-inset" />
                        )}
                        {isSelected && editing && renderEditor(row, column, editing.initialText, endEdit)}
                      </td>
                    );
                  })}
                  <td
                    className={cn(
                      'sticky right-0 z-10 h-10 border-b border-l border-border px-2.5',
                      isRowSelected ? 'bg-surface-2' : 'bg-surface',
                    )}
                  >
                    {renderStatus(row)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** A cell's errors, and the warnings no error repeats. */
function cellIssues(view: GridRowView, column: GridColumn): CmsFieldError[] {
  const root = (field: string) => /^[A-Za-z]+/.exec(field)?.[0] ?? '';
  const errors = view.errors.filter((e) => root(e.field) === column.key);
  const warnings = view.warnings.filter(
    (w) => root(w.field) === column.key && !errors.some((e) => e.field === w.field && e.code === w.code),
  );
  return [...errors, ...warnings];
}
