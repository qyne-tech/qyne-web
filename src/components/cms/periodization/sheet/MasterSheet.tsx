import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { Panel, TextEditor, type EditEnd } from './CellEditor';
import { DataGrid } from './DataGrid';
import type { GridColumn, GridFocusRequest, GridRowView } from '../../../../lib/data-grid';
import { OptionList } from './OptionList';
import { ConfirmDialog } from '../ConfirmDialog';
import { ErrorBanner, StatusTag } from '../FormBits';
import { Button } from '../../../primitives/Button';
import { CmsApiError, type CmsFieldError } from '../../../../lib/cms-api';
import { masterRowsQuery } from '../../../../lib/cms-query';
import { fieldRoot } from '../../../../lib/exercise-form';
import {
  createMasterRow,
  deleteMasterRow,
  isMetricUnitRows,
  updateMasterRow,
  type FormOption,
  type MasterFields,
  type MasterRow,
  type MasterSummary,
  type MetricUnitRow,
} from '../../../../lib/exercise-library-api';
import {
  masterColumns,
  toFields,
  type MasterValue,
  type MasterValues,
} from '../../../../lib/master-sheet';

/** A master row an import could not save, to fix in the sheet. */
export interface ImportedMasterRow {
  excelRow: number;
  values: MasterValues;
  errors: CmsFieldError[];
}

interface RowState {
  key: string;
  stored: { code: string; version: string; isProtected: boolean; usage: string; isUnused: boolean } | null;
  values: MasterValues;
  snapshot: string;
  isSaving: boolean;
  errors: CmsFieldError[];
  problem?: string;
  excelRow?: number;
}

function namedToValues(master: MasterSummary, row: MasterRow): MasterValues {
  const values: MasterValues = {
    code: row.code,
    name: row.name,
    description: row.description,
    displayOrder: row.displayOrder,
    active: row.active,
  };
  for (const f of master.columns.fields) {
    values[f.field] = f.master ? (row.parents[f.field]?.code ?? null) : (row.extras[f.field] ?? null);
  }
  return values;
}

function usageText(row: MasterRow): string {
  const parts = [`${row.usage.exercises} exercise${row.usage.exercises === 1 ? '' : 's'}`];
  if (row.usage.children > 0) parts.push(`${row.usage.children} under it`);
  return parts.join(' · ');
}

function toRowState(master: MasterSummary, row: MasterRow | MetricUnitRow): RowState {
  if ('metric' in row) {
    const values: MasterValues = { metric: row.metric, unit: row.unit, isDefault: row.isDefault };
    return {
      key: row.code,
      stored: {
        code: row.code,
        version: row.version,
        isProtected: false,
        usage: `${row.exercises} exercise${row.exercises === 1 ? '' : 's'}`,
        isUnused: row.exercises === 0 && !row.isDefault,
      },
      values,
      snapshot: JSON.stringify(values),
      isSaving: false,
      errors: [],
    };
  }
  const values = namedToValues(master, row);
  return {
    key: row.code,
    stored: {
      code: row.code,
      version: row.version,
      isProtected: row.protected,
      usage: usageText(row),
      isUnused: row.usage.exercises === 0 && row.usage.children === 0,
    },
    values,
    snapshot: JSON.stringify(values),
    isSaving: false,
    errors: [],
  };
}

const isDirty = (row: RowState) => JSON.stringify(row.values) !== row.snapshot;
const isUntouchedNew = (row: RowState) => row.stored === null && !isDirty(row);

/**
 * One master as a sheet tab: every row, retired ones muted, the same keys as
 * the exercise sheet. A row saves when you leave it; codes are typed once and
 * never change; a protected engine row cannot be retired or deleted.
 */
export function MasterSheet({
  master,
  onChanged,
  imported,
}: {
  master: MasterSummary;
  /** A row was written: the exercise sheet's lists reload. */
  onChanged: () => void;
  imported?: { nonce: number; rows: ImportedMasterRow[] };
}) {
  // The counts on `master` change with every save; only its name means a
  // different sheet, so that is what reloads the rows.
  const masterRef = useRef(master);
  useEffect(() => {
    masterRef.current = master;
  }, [master]);
  const columns = useMemo(() => masterColumns(master), [master]);
  const [rows, setRows] = useState<RowState[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [deleting, setDeleting] = useState<RowState | null>(null);
  const [focusRequest, setFocusRequest] = useState<GridFocusRequest>();
  const [sheetError, setSheetError] = useState<string>();
  const parentOptions = useParentOptions(master);
  const rowsRef = useRef(rows);
  const newRowCount = useRef(0);
  const isPairs = master.name === 'metric_units';

  // A layout effect: it runs before the grid's effects, so a row left in the
  // same keystroke that edited it (Enter) is saved with the edit.
  useLayoutEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  const queryClient = useQueryClient();

  // After a write: always asks the service again, and the cache gets the fresh rows.
  const load = useCallback(async () => {
    try {
      const data = await queryClient.fetchQuery({ ...masterRowsQuery(masterRef.current.name), staleTime: 0 });
      const loaded = (isMetricUnitRows(data) ? data : (data as MasterRow[])).map((r) => toRowState(masterRef.current, r));
      setRows((current) => [
        ...current.filter((r) => r.excelRow !== undefined && isDirty(r)),
        ...loaded.filter((r) => !current.some((c) => c.excelRow !== undefined && c.key === r.key)),
      ]);
      setLoadState('ready');
    } catch {
      setLoadState('error');
    }
  }, [queryClient]);

  // First open: answered from the cache if this master's rows are there and current.
  useEffect(() => {
    let isLive = true;
    void queryClient.fetchQuery(masterRowsQuery(master.name)).then(
      (data) => {
        if (!isLive) return;
        setRows((isMetricUnitRows(data) ? data : (data as MasterRow[])).map((r) => toRowState(masterRef.current, r)));
        setLoadState('ready');
      },
      () => isLive && setLoadState('error'),
    );
    return () => {
      isLive = false;
    };
  }, [master.name, queryClient]);

  // Rows an import could not save: on top, red, with their Excel row.
  const [handledImport, setHandledImport] = useState<number>();
  if (imported && imported.nonce !== handledImport && loadState === 'ready') {
    setHandledImport(imported.nonce);
    const injected = imported.rows.map((r): RowState => {
      const code = String(r.values.code ?? `${r.values.metric ?? ''}:${r.values.unit ?? ''}`);
      const existing = rows.find((x) => x.key === code);
      return {
        key: existing?.key ?? `import-${imported.nonce}-${r.excelRow}`,
        stored: existing?.stored ?? null,
        values: { ...(existing?.values ?? {}), ...r.values },
        snapshot: existing?.snapshot ?? '{}',
        isSaving: false,
        errors: r.errors.filter((e) => e.field !== ''),
        problem: r.errors.filter((e) => e.field === '').map((e) => e.message).join(' ') || undefined,
        excelRow: r.excelRow,
      };
    });
    setRows([...injected, ...rows.filter((c) => !injected.some((i) => i.key === c.key))]);
  }

  const patchRow = useCallback((key: string, patch: (row: RowState) => RowState) => {
    setRows((current) => current.map((r) => (r.key === key ? patch(r) : r)));
  }, []);

  const saveRow = useCallback(
    async (key: string) => {
      const row = rowsRef.current.find((r) => r.key === key);
      if (!row || !isDirty(row)) return;
      patchRow(key, (r) => ({ ...r, isSaving: true, problem: undefined }));
      try {
        const fields = toFields(row.values);
        let saved: MasterRow | MetricUnitRow;
        if (row.stored === null) {
          const { active, ...create } = fields;
          saved = await createMasterRow(master.name, create);
          // A new row is active; one entered as retired is retired after.
          if (active === false && !('metric' in saved)) {
            saved = await updateMasterRow(master.name, saved.code, { version: saved.version, active: false });
          }
        } else {
          // The code, metric and unit name the row; they are never changed.
          const changes: Record<string, unknown> = { ...fields };
          for (const fixed of ['code', 'metric', 'unit']) delete changes[fixed];
          saved = await updateMasterRow(master.name, row.stored.code, {
            ...(changes as MasterFields),
            version: row.stored.version,
          });
        }
        const fresh = toRowState(masterRef.current, saved);
        patchRow(key, () => ({ ...fresh, key }));
        onChanged();
      } catch (caught) {
        const error = caught instanceof CmsApiError ? caught : null;
        patchRow(key, (r) => ({
          ...r,
          isSaving: false,
          errors: error?.fieldErrors.filter((e) => e.field !== '') ?? [],
          problem:
            error && error.fieldErrors.some((e) => e.field !== '')
              ? `${error.message} The red cells say why.`
              : caught instanceof Error
                ? caught.message
                : 'The row could not be saved.',
        }));
      }
    },
    [master.name, onChanged, patchRow],
  );

  const saveAll = useCallback(async () => {
    for (const row of rowsRef.current.filter((r) => isDirty(r) && !isUntouchedNew(r))) await saveRow(row.key);
  }, [saveRow]);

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

  const addRow = () => {
    newRowCount.current += 1;
    const key = `new-${newRowCount.current}`;
    const values: MasterValues = isPairs
      ? { metric: null, unit: null, isDefault: false }
      : { code: '', name: '', description: null, displayOrder: null, active: true };
    setRows((current) => [{ key, stored: null, values, snapshot: JSON.stringify(values), isSaving: false, errors: [] }, ...current]);
    setFocusRequest({ rowKey: key, column: 0, edit: !isPairs, nonce: Date.now() });
  };

  const setValue = (row: RowState, column: GridColumn, value: MasterValue) =>
    patchRow(row.key, (r) => ({
      ...r,
      values: { ...r.values, [column.key]: value },
      errors: r.errors.filter((e) => fieldRoot(e.field) !== column.key),
    }));

  const view = useCallback(
    (row: RowState, index: number): GridRowView => ({
      key: row.key,
      label: row.excelRow !== undefined ? `x${row.excelRow}` : String(index + 1),
      state: row.problem || row.errors.length > 0 ? 'error' : row.isSaving ? 'saving' : isDirty(row) && !isUntouchedNew(row) ? 'dirty' : 'clean',
      errors: row.errors,
      warnings: [],
      problem: row.problem ? { message: row.problem } : undefined,
      isMuted: row.values.active === false,
    }),
    [],
  );

  const cellText = (row: RowState, column: GridColumn): string => {
    const value = row.values[column.key];
    if (column.edit === 'toggle') return value === true ? 'Yes' : value === false && column.key === 'active' ? 'No' : '';
    if (value === null || value === undefined) return '';
    const options = parentOptions[column.key];
    return options ? (options.find((o) => o.code === value)?.name ?? String(value)) : String(value);
  };

  const lockedReason = (row: RowState, column: GridColumn): string | null => {
    if (!row.stored) return null;
    if (column.key === 'code') return 'Codes never change: exercises and the engine point at them.';
    if (isPairs && (column.key === 'metric' || column.key === 'unit')) {
      return 'A pair is named by its metric and unit: add another pair instead.';
    }
    if (isPairs && column.key === 'isDefault' && row.values.isDefault === true) {
      return 'Make another unit the default instead.';
    }
    if (column.key === 'active' && row.stored.isProtected) return 'Named by the engine: never retired.';
    return null;
  };

  const renderEditor = (row: RowState, column: GridColumn, initialText: string | undefined, onEnd: (end: EditEnd) => void) => {
    if (column.edit === 'panel') {
      const value = row.values[column.key];
      return (
        <Panel width={260} onClose={() => onEnd('stay')}>
          <OptionList
            options={parentOptions[column.key] ?? []}
            value={typeof value === 'string' ? value : null}
            allowNone={false}
            onPick={(code) => {
              setValue(row, column, code);
              onEnd('stay');
            }}
            onClose={() => onEnd('stay')}
          />
        </Panel>
      );
    }
    const value = row.values[column.key];
    return (
      <TextEditor
        initial={initialText ?? (value === null || value === undefined ? '' : String(value))}
        isCode={column.key === 'code'}
        onCommit={(text, end) => {
          setValue(row, column, column.key === 'displayOrder' ? (text.trim() === '' ? null : text.trim()) : text);
          onEnd(end);
        }}
        onCancel={() => onEnd('cancel')}
      />
    );
  };

  const unsaved = rows.filter((r) => isDirty(r) && !isUntouchedNew(r)).length;
  const fromImport = rows.filter((r) => r.excelRow !== undefined).length;

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <p className="flex-1 text-sm text-muted">
          {isPairs
            ? 'The units each metric may be logged in, and its default.'
            : 'Codes are typed once and never change. Retire a row (Active = No) to stop offering it; delete only what nothing uses.'}
        </p>
        <span className="font-mono text-xs text-faint" role="status">
          {rows.some((r) => r.isSaving) ? 'Saving…' : unsaved > 0 ? `${unsaved} row${unsaved === 1 ? '' : 's'} not saved` : 'All saved'}
        </span>
        {unsaved > 0 && (
          <Button size="sm" variant="secondary" onClick={() => void saveAll()}>
            Save all
          </Button>
        )}
        <Button size="sm" onClick={addRow}>
          <Plus aria-hidden className="size-4" />
          New row
        </Button>
      </div>

      {fromImport > 0 && (
        <p className="mt-4 rounded-md border border-warning/40 bg-warning/8 px-3.5 py-2.5 text-[13px] text-ink">
          {fromImport} row{fromImport === 1 ? '' : 's'} from the import could not be saved. They are at the top, numbered by
          their Excel row; fix the red cells and leave the row, or press Save all.
        </p>
      )}
      {sheetError && (
        <div className="mt-4">
          <ErrorBanner message={sheetError} onDismiss={() => setSheetError(undefined)} />
        </div>
      )}

      <div className="mt-4">
        {loadState !== 'ready' ? (
          <p className="rounded-lg border border-border px-4 py-8 text-sm text-muted">
            {loadState === 'error' ? 'The rows could not be loaded.' : 'Loading…'}
          </p>
        ) : (
          <DataGrid
            label={`${master.name} sheet`}
            columns={columns}
            frozen={isPairs ? 2 : 2}
            rows={rows}
            view={view}
            cellText={cellText}
            lockedReason={lockedReason}
            renderEditor={renderEditor}
            onClear={(row, column) => setValue(row, column, column.edit === 'toggle' ? false : null)}
            onToggle={(row, column) => setValue(row, column, row.values[column.key] !== true)}
            onRowLeave={onRowLeave}
            onSaveAll={() => void saveAll()}
            statusLabel="Status"
            statusWidth={260}
            renderStatus={(row) => (
              <span className="flex items-center gap-2.5">
                {isPairs ? (
                  row.values.isDefault === true ? <StatusTag status="default" /> : null
                ) : (
                  <StatusTag status={row.values.active === false ? 'retired' : 'active'} />
                )}
                {row.stored?.isProtected && (
                  <ShieldCheck aria-label="Named by the engine: never retired or deleted" className="size-3.5 text-info" />
                )}
                <span className="truncate text-[12px] text-faint">{row.stored?.usage ?? 'new'}</span>
                {row.stored && row.stored.isUnused && !row.stored.isProtected && (
                  <button type="button" aria-label="Delete this row" title="Delete this row" onClick={() => setDeleting(row)}
                    className="ml-auto text-faint hover:text-danger">
                    <Trash2 aria-hidden className="size-3.5" />
                  </button>
                )}
              </span>
            )}
            emptyText="No rows yet. Add one with New row."
            focusRequest={focusRequest}
          />
        )}
      </div>

      {deleting && deleting.stored && (
        <ConfirmDialog
          eyebrow="Delete row"
          title={`Delete ${typeof deleting.values.name === 'string' ? `“${deleting.values.name}”` : deleting.stored.code}?`}
          body="Only a row nothing uses can be deleted. Anything in use can be retired instead (Active = No)."
          confirmLabel="Delete permanently"
          onConfirm={() => deleteMasterRow(master.name, deleting.stored?.code ?? '', deleting.stored?.version ?? '')}
          onClose={() => setDeleting(null)}
          onDone={() => {
            setDeleting(null);
            void load();
            onChanged();
          }}
        />
      )}
    </div>
  );
}

/**
 * Each parent column's choices: the rows of the master it points at, retired
 * ones marked. From the CMS query cache, so a parent master already loaded is
 * not asked for again, and a master write reloads it.
 */
function useParentOptions(master: MasterSummary): Record<string, FormOption[]> {
  const parents = master.columns.fields.filter((f) => f.master);
  const results = useQueries({ queries: parents.map((f) => masterRowsQuery(f.master ?? '')) });
  const options: Record<string, FormOption[]> = {};
  parents.forEach((f, i) => {
    const rows = results[i].data;
    if (rows === undefined) return;
    options[f.field] = isMetricUnitRows(rows)
      ? []
      : (rows as MasterRow[]).map((r) => ({
          code: r.code,
          name: master.name === 'metric_units' ? r.code : r.name,
          description: null,
          active: r.active,
          parents: {},
        }));
  });
  return options;
}
