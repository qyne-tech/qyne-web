import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Maximize2, Plus, Search, Trash2 } from 'lucide-react';
import { CellEditor, type EditEnd } from './CellEditor';
import { DataGrid } from './DataGrid';
import type { GridColumn, GridFocusRequest, GridRowView } from '../../../../lib/data-grid';
import { ConfirmDialog } from '../ConfirmDialog';
import { ExerciseFormModal } from '../ExerciseFormModal';
import { useFormLists } from '../../../../hooks/useFormLists';
import { cmsKeys, loadAllFormLists } from '../../../../lib/cms-query';
import { ErrorBanner, StatusTag } from '../FormBits';
import { Button } from '../../../primitives/Button';
import { fieldClass } from '../../../primitives/field-styles';
import { CmsApiError, type CmsFieldError } from '../../../../lib/cms-api';
import { emptyExercise, fieldRoot, suggestCode, toPayload } from '../../../../lib/exercise-form';
import {
  createExercise,
  deleteExercise,
  getSheetRows,
  listExercises,
  publishTogether,
  setExerciseStatus,
  updateExercise,
  type ExerciseForm,
  type ExerciseStatus,
  type SheetLabels,
  type SheetRow,
  type StatusCounts,
} from '../../../../lib/exercise-library-api';
import {
  clearedValue,
  columnMasters,
  FROZEN_COLUMNS,
  formatCell,
  publishGroup,
  SHEET_COLUMNS,
  type CellKind,
  type SheetColumn,
} from '../../../../lib/exercise-sheet';
import { cn } from '../../../../lib/utils';

const SEARCH_DELAY_MS = 300;
const PAGE_SIZE = 50;

const TABS: Array<{ id: string; label: string; statuses: ExerciseStatus[] }> = [
  { id: 'active', label: 'Drafts and published', statuses: ['draft', 'published'] },
  { id: 'draft', label: 'Drafts', statuses: ['draft'] },
  { id: 'published', label: 'Published', statuses: ['published'] },
  { id: 'archived', label: 'Archived', statuses: ['archived'] },
];

/** How each kind of cell is edited in the grid. */
const EDIT_BY_KIND: Record<CellKind, GridColumn['edit']> = {
  text: 'text',
  code: 'text',
  'search-one': 'search',
  'search-many': 'search',
  'pick-one': 'panel',
  'pick-many': 'panel',
  fixed: 'panel',
  level: 'panel',
  unit: 'panel',
  equipment: 'panel',
  substitutes: 'panel',
  'yes-no': 'toggle',
};

const GRID_COLUMNS: GridColumn[] = SHEET_COLUMNS.map((c) => ({
  key: c.key,
  label: c.label,
  group: c.group,
  width: c.width,
  isRequired: c.isRequired,
  isMono: c.kind === 'code',
  edit: EDIT_BY_KIND[c.kind],
}));

const sheetColumn = (column: GridColumn): SheetColumn =>
  SHEET_COLUMNS.find((c) => c.key === column.key) ?? SHEET_COLUMNS[0];

/** An exercise row an import could not save, to fix in the sheet. */
export interface ImportedExerciseRow {
  /** The row in the workbook's exercises tab. */
  excelRow: number;
  form: ExerciseForm;
  errors: CmsFieldError[];
}

/** One row of the sheet: what is stored, what is typed, and how its last save went. */
interface RowState {
  /** Stable across saves and code changes. */
  key: string;
  stored: { exerciseCode: string; status: ExerciseStatus; rowVersion: number } | null;
  values: ExerciseForm;
  /** The form as last saved, to tell an edited row. */
  snapshot: string;
  isSaving: boolean;
  errors: CmsFieldError[];
  warnings: CmsFieldError[];
  /**
   * `isStale`: someone else saved it first. `together`: a publish refused only
   * for draft substitutes; these codes can be published as one group.
   */
  problem?: { message: string; isStale?: boolean; together?: string[] };
  /** The workbook row it came from, when an import put it here. */
  excelRow?: number;
  /** Names of the codes it was loaded with, shown until a column's list is loaded. */
  labels?: SheetLabels;
}

function fromSheetRow(row: SheetRow): RowState {
  // `labels` is for showing the row, never part of the form that is saved.
  const { status, rowVersion, warnings, labels, ...values } = row;
  const form = { ...emptyExercise(), ...values };
  return {
    key: row.exerciseCode,
    stored: { exerciseCode: row.exerciseCode, status, rowVersion },
    values: form,
    snapshot: JSON.stringify(toPayload(form)),
    isSaving: false,
    errors: [],
    warnings,
    labels,
  };
}

const isDirty = (row: RowState) => JSON.stringify(toPayload(row.values)) !== row.snapshot;
/** A new row nobody typed into: dropped when left, never saved. */
const isUntouchedNew = (row: RowState) => row.stored === null && !isDirty(row);

/**
 * The exercise library as a spreadsheet, the way the expert's workbook lays
 * it out. A row saves when you leave it (or with Ctrl+S); what the service
 * refuses turns the cell red, and the bar above the sheet says why. Rows an
 * import could not save land at the top, red, with their Excel row number.
 */
export function ExerciseSheet({
  reloadKey,
  imported,
}: {
  /** Changes when something was written elsewhere: the sheet reloads. */
  reloadKey: number;
  /** Rows an import could not save; a new `nonce` puts them in the sheet. */
  imported?: { nonce: number; rows: ImportedExerciseRow[] };
}) {
  const [tab, setTab] = useState(TABS[0]);
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'name' | 'updated'>('name');
  const [rows, setRows] = useState<RowState[]>([]);
  const [counts, setCounts] = useState<StatusCounts>();
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [formCode, setFormCode] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<RowState | null>(null);
  const [sheetError, setSheetError] = useState<string>();
  const [focusRequest, setFocusRequest] = useState<GridFocusRequest>();
  /** Bumped by Try again, after the first page failed to load. */
  const [attempt, setAttempt] = useState(0);
  // No list is loaded up front: rows come with their names, and a column's
  // list loads when the cursor reaches it, or the full form or import needs all.
  const queryClient = useQueryClient();
  const lists = useFormLists();
  const options = lists.options;
  const ensureLists = lists.ensure;
  const onColumnSelect = useCallback(
    (column: GridColumn) => ensureLists(columnMasters(sheetColumn(column))),
    [ensureLists],
  );
  const rowsRef = useRef(rows);
  const newRowCount = useRef(0);

  // A layout effect: it runs before the grid's effects, so a row left in the
  // same keystroke that edited it (Enter) is saved with the edit.
  useLayoutEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(typed.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  // Page 1 of the list, then those rows whole, in one call. Through the
  // query cache only so that callers at the same moment share one request
  // (React runs this effect twice in dev); `staleTime: 0` keeps it as fresh
  // as before: every change of tab, search or sort asks the service again.
  useEffect(() => {
    let isLive = true;
    void (async () => {
      try {
        const { page, full } = await queryClient.fetchQuery({
          queryKey: cmsKeys.exercisePage({ statuses: tab.statuses, query, sort }),
          queryFn: async () => {
            const page = await listExercises({ status: tab.statuses, q: query, sort, limit: PAGE_SIZE });
            const full = page.items.length > 0 ? await getSheetRows(page.items.map((i) => i.exerciseCode)) : [];
            return { page, full };
          },
          staleTime: 0,
          gcTime: 0,
          retry: false,
        });
        if (!isLive) return;
        // Rows an import left to fix stay on top across a reload.
        setRows((current) => [
          ...current.filter((r) => r.excelRow !== undefined && isDirty(r)),
          ...full.map(fromSheetRow).filter((r) => !current.some((c) => c.excelRow !== undefined && c.key === r.key)),
        ]);
        setNextCursor(page.nextCursor);
        setCounts(page.counts);
        setLoadState('ready');
      } catch {
        if (isLive) setLoadState('error');
      }
    })();
    return () => {
      isLive = false;
    };
  }, [tab, query, sort, reloadKey, attempt, queryClient]);

  // Rows an import could not save: on top, red, with their Excel row.
  const [handledImport, setHandledImport] = useState<number>();
  useEffect(() => {
    if (!imported || imported.nonce === handledImport) return;
    setHandledImport(imported.nonce);
    void (async () => {
      const codes = imported.rows.map((r) => r.form.exerciseCode).filter(Boolean);
      const stored = codes.length > 0 ? await getSheetRows(codes.slice(0, 100)).catch(() => []) : [];
      const byCode = new Map(stored.map((s) => [s.exerciseCode, fromSheetRow(s)]));
      const injected = imported.rows.map((r): RowState => {
        const existing = byCode.get(r.form.exerciseCode);
        const form = { ...emptyExercise(), ...r.form };
        return {
          key: existing?.key ?? `import-${imported.nonce}-${r.excelRow}`,
          stored: existing?.stored ?? null,
          values: form,
          snapshot: existing?.snapshot ?? JSON.stringify(toPayload(emptyExercise())),
          isSaving: false,
          errors: r.errors.filter((e) => e.field !== ''),
          warnings: [],
          problem: r.errors.some((e) => e.field === '')
            ? { message: r.errors.filter((e) => e.field === '').map((e) => e.message).join(' ') }
            : undefined,
          excelRow: r.excelRow,
        };
      });
      setRows((current) => [...injected, ...current.filter((c) => !injected.some((i) => i.key === c.key))]);
    })();
  }, [imported, handledImport]);

  const unsaved = rows.filter((r) => isDirty(r) && !isUntouchedNew(r));

  useEffect(() => {
    if (unsaved.length === 0) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [unsaved.length]);

  const patchRow = useCallback((key: string, patch: (row: RowState) => RowState) => {
    setRows((current) => current.map((r) => (r.key === key ? patch(r) : r)));
  }, []);

  const refreshCounts = useCallback(() => {
    void listExercises({ status: tab.statuses, q: query, sort, limit: 1 }).then(
      (page) => setCounts(page.counts),
      () => undefined,
    );
  }, [tab, query, sort]);

  /** Save one row; resolves with its stored state, or `null` when refused. */
  const saveRow = useCallback(
    async (key: string): Promise<RowState['stored']> => {
      const row = rowsRef.current.find((r) => r.key === key);
      if (!row) return null;
      if (!isDirty(row)) return row.stored;
      const values =
        row.stored === null && row.values.exerciseCode.trim() === ''
          ? { ...row.values, exerciseCode: suggestCode(row.values.name) }
          : row.values;
      const payload = toPayload(values);
      patchRow(key, (r) => ({ ...r, values, isSaving: true, problem: undefined }));
      try {
        const saved = row.stored
          ? await updateExercise(row.stored.exerciseCode, payload, row.stored.rowVersion)
          : await createExercise(payload);
        const stored = { exerciseCode: saved.exerciseCode, status: saved.status, rowVersion: saved.rowVersion };
        patchRow(key, (r) => ({
          ...r,
          stored,
          snapshot: JSON.stringify(payload),
          isSaving: false,
          errors: [],
          warnings: saved.warnings,
          excelRow: undefined,
        }));
        if (row.stored === null) refreshCounts();
        return stored;
      } catch (caught) {
        const error = caught instanceof CmsApiError ? caught : null;
        patchRow(key, (r) => ({
          ...r,
          isSaving: false,
          errors: error?.fieldErrors.filter((e) => e.field !== '') ?? [],
          problem:
            error?.code === 'stale_version'
              ? { message: error.message, isStale: true }
              : error && error.fieldErrors.some((e) => e.field !== '')
                ? { message: `${error.message} The red cells say why.` }
                : { message: caught instanceof Error ? caught.message : 'The row could not be saved.' },
        }));
        return null;
      }
    },
    [patchRow, refreshCounts],
  );

  const saveAll = useCallback(async () => {
    for (const row of rowsRef.current.filter((r) => isDirty(r) && !isUntouchedNew(r))) {
      await saveRow(row.key);
    }
  }, [saveRow]);

  // Leaving a row saves it; an untouched new row is simply dropped.
  const onRowLeave = useCallback(
    (row: RowState) => {
      const current = rowsRef.current.find((r) => r.key === row.key);
      if (!current) return;
      if (isUntouchedNew(current)) {
        setRows((all) => all.filter((r) => r.key !== current.key));
        return;
      }
      if (isDirty(current)) void saveRow(current.key);
    },
    [saveRow],
  );

  const reloadRow = async (key: string, code: string) => {
    try {
      const [fresh] = await getSheetRows([code]);
      if (fresh) patchRow(key, () => ({ ...fromSheetRow(fresh), key }));
    } catch (caught) {
      setSheetError(caught instanceof Error ? caught.message : 'The row could not be reloaded.');
    }
  };

  const changeStatus = async (row: RowState, status: ExerciseStatus) => {
    const stored = isDirty(row) ? await saveRow(row.key) : row.stored;
    if (!stored) return;
    patchRow(row.key, (r) => ({ ...r, isSaving: true, problem: undefined }));
    try {
      const saved = await setExerciseStatus(stored.exerciseCode, status, stored.rowVersion);
      patchRow(row.key, (r) => ({
        ...r,
        isSaving: false,
        errors: [],
        warnings: status === 'published' ? [] : r.warnings,
        stored: { ...stored, status: saved.status, rowVersion: saved.rowVersion },
      }));
      refreshCounts();
    } catch (caught) {
      const error = caught instanceof CmsApiError ? caught : null;
      const together =
        status === 'published' && error?.code === 'invalid_fields'
          ? publishGroup(stored.exerciseCode, row.values.substitutes ?? [], error.fieldErrors)
          : undefined;
      patchRow(row.key, (r) => ({
        ...r,
        isSaving: false,
        errors: error?.fieldErrors.filter((e) => e.field !== '') ?? [],
        problem: {
          together,
          message: together
            ? 'Its substitutes are drafts, so it cannot be published on its own.'
            :
            error?.code === 'invalid_fields'
              ? 'Not ready to publish: the red cells say what is missing.'
              : caught instanceof Error
                ? caught.message
                : 'The status could not be changed.',
        },
      }));
    }
  };

  /** Publishes a row with its draft substitutes, all or none; other rows in view reload. */
  const publishWith = async (row: RowState, codes: string[]) => {
    patchRow(row.key, (r) => ({ ...r, isSaving: true, problem: undefined }));
    try {
      const result = await publishTogether(codes);
      const refused = Object.entries(result.refused);
      if (refused.length > 0) {
        patchRow(row.key, (r) => ({
          ...r,
          isSaving: false,
          errors: result.refused[row.stored?.exerciseCode ?? ''] ?? [],
          problem: {
            message: `Nothing was published: ${refused
              .map(([code, errors]) => `${code} (${errors.map((e) => e.message).join(' ')})`)
              .join('; ')}`,
          },
        }));
        return;
      }
      for (const saved of result.published) {
        const inView = rowsRef.current.find((r) => r.stored?.exerciseCode === saved.exerciseCode);
        if (inView) await reloadRow(inView.key, saved.exerciseCode);
      }
      refreshCounts();
    } catch (caught) {
      patchRow(row.key, (r) => ({
        ...r,
        isSaving: false,
        problem: { message: caught instanceof Error ? caught.message : 'They could not be published.' },
      }));
    }
  };

  // The row views are built once; the action reaches the current filter through this.
  const publishWithRef = useRef(publishWith);
  useLayoutEffect(() => {
    publishWithRef.current = publishWith;
  });

  const loadMore = async () => {
    if (!nextCursor) return;
    try {
      const page = await listExercises({ status: tab.statuses, q: query, sort, limit: PAGE_SIZE, cursor: nextCursor });
      const full = page.items.length > 0 ? await getSheetRows(page.items.map((i) => i.exerciseCode)) : [];
      setRows((current) => [...current, ...full.map(fromSheetRow).filter((r) => !current.some((c) => c.key === r.key))]);
      setNextCursor(page.nextCursor);
    } catch (caught) {
      setSheetError(caught instanceof Error ? caught.message : 'The next rows could not be loaded.');
    }
  };

  const addRow = () => {
    newRowCount.current += 1;
    const key = `new-${newRowCount.current}`;
    setRows((current) => [
      {
        key,
        stored: null,
        values: emptyExercise(),
        snapshot: JSON.stringify(toPayload(emptyExercise())),
        isSaving: false,
        errors: [],
        warnings: [],
      },
      ...current,
    ]);
    setFocusRequest({ rowKey: key, column: 0, edit: true, nonce: Date.now() });
  };

  const setValue = (row: RowState, column: GridColumn, value: ExerciseForm[keyof ExerciseForm]) => {
    patchRow(row.key, (r) => {
      const values = { ...r.values, [column.key]: value };
      // A new exercise's code follows its name until the code is typed.
      if (
        column.key === 'name' &&
        r.stored === null &&
        (r.values.exerciseCode === '' || r.values.exerciseCode === suggestCode(r.values.name))
      ) {
        values.exerciseCode = suggestCode(String(value ?? ''));
      }
      return { ...r, values, errors: r.errors.filter((e) => fieldRoot(e.field) !== column.key) };
    });
  };

  const view = useCallback(
    (row: RowState, index: number): GridRowView => ({
      key: row.key,
      label: row.excelRow !== undefined ? `x${row.excelRow}` : String(index + 1),
      state:
        row.problem || row.errors.length > 0
          ? 'error'
          : row.isSaving
            ? 'saving'
            : isDirty(row) && !isUntouchedNew(row)
              ? 'dirty'
              : 'clean',
      errors: row.errors,
      warnings: row.warnings,
      problem: row.problem && {
        message: row.problem.message,
        action:
          row.problem.isStale && row.stored ? (
            <button
              type="button"
              className="ml-1 text-primary underline-offset-4 hover:underline"
              onClick={() => row.stored && void reloadRow(row.key, row.stored.exerciseCode)}
            >
              Reload this row (drops what you typed)
            </button>
          ) : row.problem.together ? (
            <button
              type="button"
              className="ml-1 text-primary underline-offset-4 hover:underline"
              onClick={() => row.problem?.together && void publishWithRef.current(row, row.problem.together)}
            >
              Publish it with them ({row.problem.together.length - 1})
            </button>
          ) : undefined,
      },
    }),
    // `reloadRow` only reads its arguments and stable setters; the publish goes through a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const countFor = (t: (typeof TABS)[number]) => (counts ? t.statuses.reduce((n, s) => n + counts[s], 0) : undefined);
  const fromImport = rows.filter((r) => r.excelRow !== undefined).length;

  return (
    <div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-faint" />
          <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search by name or code…"
            aria-label="Search exercises" className={cn(fieldClass, 'pl-10')} />
        </div>
        <select value={sort} onChange={(e) => setSort(e.target.value as 'name' | 'updated')} aria-label="Sort"
          className={cn(fieldClass, 'w-auto cursor-pointer')}>
          <option value="name">By name</option>
          <option value="updated">Last changed first</option>
        </select>
        <span className="font-mono text-xs text-faint lg:ml-1" role="status">
          {rows.some((r) => r.isSaving)
            ? 'Saving…'
            : unsaved.length > 0
              ? `${unsaved.length} row${unsaved.length === 1 ? '' : 's'} not saved`
              : 'All saved'}
        </span>
        {unsaved.length > 0 && (
          <Button size="sm" variant="secondary" onClick={() => void saveAll()}>
            Save all
          </Button>
        )}
        <Button size="sm" onClick={addRow}>
          <Plus aria-hidden className="size-4" />
          New exercise
        </Button>
      </div>

      <div role="tablist" aria-label="Status" className="mt-5 flex flex-wrap gap-1">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab.id === t.id}
            onClick={() => void saveAll().then(() => setTab(t))}
            className={cn('flex items-center gap-2 rounded-md px-3 py-1.5 text-[13px] transition-colors',
              tab.id === t.id ? 'bg-surface-2 text-ink' : 'text-muted hover:text-ink')}>
            {t.label}
            {countFor(t) !== undefined && (
              <span className={cn('font-mono text-xs', tab.id === t.id ? 'text-primary' : 'text-faint')}>{countFor(t)}</span>
            )}
          </button>
        ))}
      </div>

      {fromImport > 0 && (
        <p className="mt-4 rounded-md border border-warning/40 bg-warning/8 px-3.5 py-2.5 text-[13px] text-ink">
          {fromImport} row{fromImport === 1 ? '' : 's'} from the import could not be saved. They are at the top, numbered
          by their Excel row (x9 = row 9); fix the red cells and leave the row, or press Save all.
        </p>
      )}

      {sheetError && (
        <div className="mt-4">
          <ErrorBanner message={sheetError} onDismiss={() => setSheetError(undefined)} />
        </div>
      )}

      <div className="mt-4">
        {loadState === 'loading' ? (
          <p className="rounded-lg border border-border px-4 py-8 text-sm text-muted">Loading the sheet…</p>
        ) : loadState === 'error' ? (
          <p className="rounded-lg border border-border px-4 py-8 text-sm text-muted">
            The exercises could not be loaded.{import.meta.env.DEV && ' Is qyne-service running locally?'}{' '}
            <button
              type="button"
              className="text-ink underline"
              onClick={() => {
                setLoadState('loading');
                setAttempt((n) => n + 1);
              }}
            >
              Try again
            </button>
          </p>
        ) : (
          <DataGrid
            label="Exercise library sheet"
            columns={GRID_COLUMNS}
            frozen={FROZEN_COLUMNS}
            rows={rows}
            view={view}
            cellText={(row, column) => formatCell(row.values, sheetColumn(column), options, row.labels)}
            onColumnSelect={onColumnSelect}
            lockedReason={(row, column) =>
              column.key === 'exerciseCode' && row.stored && row.stored.status !== 'draft'
                ? 'Fixed once published: plans and logs point at it.'
                : null
            }
            renderEditor={(row, column, initialText, onEnd: (end: EditEnd) => void) => {
              const masters = columnMasters(sheetColumn(column));
              const states = masters.map((m) => lists.stateOf(m));
              return (
                <CellEditor column={sheetColumn(column)} row={row.values} options={options} labels={row.labels}
                  listState={states.includes('error') ? 'error' : states.every((st) => st === 'ready') ? 'ready' : 'loading'}
                  onRetry={() => lists.retry(masters)}
                  initialText={initialText}
                  onChange={(value) => setValue(row, column, value)} onEnd={onEnd} />
              );
            }}
            onClear={(row, column) => setValue(row, column, clearedValue(sheetColumn(column)))}
            onToggle={(row, column) => setValue(row, column, !row.values[column.key as keyof ExerciseForm])}
            onRowLeave={onRowLeave}
            onSaveAll={() => void saveAll()}
            statusLabel="Status"
            statusWidth={210}
            renderStatus={(row) => (
              <RowStatus row={row}
                onOpen={() => {
                  void (async () => {
                    const stored = isDirty(row) ? await saveRow(row.key) : row.stored;
                    if (!stored) return;
                    // The full form shows every field, so it waits for every list (one request).
                    try {
                      await loadAllFormLists(queryClient);
                      setFormCode(stored.exerciseCode);
                    } catch (caught) {
                      setSheetError(caught instanceof Error ? caught.message : 'The form could not be opened.');
                    }
                  })();
                }}
                onStatus={(status) => void changeStatus(row, status)}
                onDelete={() => setDeleting(row)} />
            )}
            emptyText={query ? `No exercise matches “${query}”.` : 'No exercises here yet. Add one with New exercise, or import a workbook.'}
            focusRequest={focusRequest}
          />
        )}
      </div>

      {nextCursor && loadState === 'ready' && (
        <div className="mt-3">
          <Button variant="secondary" size="sm" onClick={() => void loadMore()}>
            Load more rows
          </Button>
        </div>
      )}

      {formCode && (
        <ExerciseFormModal
          target={{ kind: 'edit', exerciseCode: formCode }}
          options={options}
          onClose={() => {
            const row = rows.find((r) => r.stored?.exerciseCode === formCode);
            setFormCode(null);
            if (row) void reloadRow(row.key, formCode);
          }}
          onChanged={() => undefined}
        />
      )}

      {deleting && deleting.stored && (
        <ConfirmDialog
          eyebrow="Delete draft"
          title={`Delete “${deleting.values.name || deleting.stored.exerciseCode}”?`}
          body="This permanently removes the draft. Only a draft that no other exercise lists as a substitute can be deleted; anything once published is archived instead."
          confirmLabel="Delete permanently"
          onConfirm={() => deleteExercise(deleting.stored?.exerciseCode ?? '', deleting.stored?.rowVersion ?? 0)}
          onClose={() => setDeleting(null)}
          onDone={() => {
            setRows((current) => current.filter((r) => r.key !== deleting.key));
            setDeleting(null);
            refreshCounts();
          }}
        />
      )}
    </div>
  );
}

/** A row's status and its actions: publish, archive, the full form, delete. */
function RowStatus({
  row,
  onOpen,
  onStatus,
  onDelete,
}: {
  row: RowState;
  onOpen: () => void;
  onStatus: (status: ExerciseStatus) => void;
  onDelete: () => void;
}) {
  const status = row.stored?.status;
  const link = 'text-[12px] text-muted hover:text-ink disabled:opacity-40';
  return (
    <span className="flex items-center gap-2.5">
      {status ? <StatusTag status={status} /> : <span className="font-mono text-[11px] text-warning uppercase">new</span>}
      <span className="ml-auto flex items-center gap-2.5">
        {status && status !== 'published' && (
          <button type="button" className={link} disabled={row.isSaving} onClick={() => onStatus('published')}>
            {status === 'archived' ? 'Republish' : 'Publish'}
          </button>
        )}
        {status === 'published' && (
          <button type="button" className={link} disabled={row.isSaving} onClick={() => onStatus('archived')}>
            Archive
          </button>
        )}
        <button type="button" aria-label="Open the full form" title="Open the full form" disabled={row.isSaving}
          onClick={onOpen} className="text-faint hover:text-ink disabled:opacity-40">
          <Maximize2 aria-hidden className="size-3.5" />
        </button>
        {status === 'draft' && (
          <button type="button" aria-label="Delete this draft" title="Delete this draft" disabled={row.isSaving}
            onClick={onDelete} className="text-faint hover:text-danger disabled:opacity-40">
            <Trash2 aria-hidden className="size-3.5" />
          </button>
        )}
      </span>
    </span>
  );
}
