import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Download, Upload } from 'lucide-react';
import { ErrorBanner } from './FormBits';
import { ExerciseSheet, type ImportedExerciseRow } from './sheet/ExerciseSheet';
import { ImportDialog } from './sheet/ImportDialog';
import { MasterSheet, type ImportedMasterRow } from './sheet/MasterSheet';
import { readAllExercises, readLibrary } from './sheet/library-snapshot';
import { downloadWorkbook, readWorkbook } from './sheet/workbook-file';
import { Button } from '../../primitives/Button';
import { useCmsResource } from '../../../hooks/useCmsResource';
import { cmsKeys, invalidateLibraryLists, loadAllFormLists } from '../../../lib/cms-query';
import {
  listMasters,
  type ImportResult,
  type MasterSummary,
} from '../../../lib/exercise-library-api';
import {
  buildWorkbook,
  EXERCISES_TAB,
  parseWorkbook,
  type ParsedWorkbook,
} from '../../../lib/exercise-workbook';
import { cn } from '../../../lib/utils';

/** The masters the expert edits most, first; then the rest in the service's order. */
const EXPERT_FIRST = [
  'training_focus',
  'movement_patterns',
  'muscle_groups',
  'muscles',
  'equipment_categories',
  'equipment',
  'goals',
  'tag_groups',
  'tags',
];

function orderMasters(masters: readonly MasterSummary[]): MasterSummary[] {
  const rank = (m: MasterSummary) => {
    const i = EXPERT_FIRST.indexOf(m.name);
    return i === -1 ? EXPERT_FIRST.length + masters.indexOf(m) : i;
  };
  return [...masters].sort((a, b) => rank(a) - rank(b));
}

/**
 * The CMS's Periodization section, laid out like the expert's workbook: an
 * Exercises tab and one tab per master, each a sheet. Export downloads the
 * same workbook; import reads it back, saves the good rows and puts the rows
 * it could not save in their tab, red, to fix. Switching tabs never changes
 * the URL.
 */
export function PeriodizationCms() {
  const [tab, setTab] = useState<string>(EXERCISES_TAB);
  // Tabs opened once stay on the page, hidden: their rows, edits and scroll
  // are still there when the expert comes back, with nothing loaded again.
  const [visited, setVisited] = useState<ReadonlySet<string>>(() => new Set([EXERCISES_TAB]));
  const [reloadKey, setReloadKey] = useState(0);
  const queryClient = useQueryClient();
  const masters = useCmsResource(cmsKeys.masters, listMasters);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [importing, setImporting] = useState<{ fileName: string; parsed: ParsedWorkbook } | null>(null);
  const [importedExercises, setImportedExercises] = useState<{ nonce: number; rows: ImportedExerciseRow[] }>();
  const [importedMasters, setImportedMasters] = useState<Record<string, { nonce: number; rows: ImportedMasterRow[] }>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  const ordered = masters.state.status === 'ready' ? orderMasters(masters.state.data) : [];
  const current = ordered.find((m) => m.name === tab);

  const openTab = (id: string) => {
    setTab(id);
    setVisited((current) => (current.has(id) ? current : new Set(current).add(id)));
  };

  /** A master row changed: the form's lists are dropped (each reloads when next used) and the counts reload. */
  const onMasterChanged = useCallback(() => {
    void invalidateLibraryLists(queryClient);
    void masters.reload();
  }, [queryClient, masters]);

  const exportWorkbook = async () => {
    setBusy('Reading the library…');
    setError(undefined);
    try {
      const [library, options] = await Promise.all([readLibrary(), loadAllFormLists(queryClient)]);
      const exercises = await readAllExercises(library.exercises.map((e) => e.exerciseCode));
      const tabs = buildWorkbook({
        exercises,
        masters: orderMasters(library.masters),
        rows: library.rows,
        options,
      });
      setBusy('Writing the file…');
      await downloadWorkbook(tabs, `qyne-exercise-library-${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The workbook could not be exported.');
    }
    setBusy(undefined);
  };

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy('Reading the file…');
    setError(undefined);
    try {
      const [tabs, library, options] = await Promise.all([readWorkbook(file), readLibrary(), loadAllFormLists(queryClient)]);
      const parsed = parseWorkbook(tabs, { ...library, options });
      setImporting({ fileName: file.name, parsed });
    } catch (caught) {
      setError(
        caught instanceof Error && caught.name === 'InvalidInputError'
          ? 'That is not an Excel workbook (.xlsx).'
          : caught instanceof Error
            ? caught.message
            : 'The file could not be read.',
      );
    }
    setBusy(undefined);
    if (fileRef.current) fileRef.current.value = '';
  };

  /** Rows the import could not save go to their tabs; everything reloads. */
  const onImported = (result: ImportResult, parsed: ParsedWorkbook) => {
    const nonce = Date.now();
    const needsFixing = result.rows.filter((r) => r.outcome === 'failed' || r.errors.length > 0);
    const exerciseRows = needsFixing
      .filter((r) => r.tab === EXERCISES_TAB)
      .flatMap((r): ImportedExerciseRow[] => {
        const read = parsed.exercises.find((e) => e.row === r.row);
        return read ? [{ excelRow: r.row, form: read.form, errors: r.errors }] : [];
      });
    const masterRows: Record<string, { nonce: number; rows: ImportedMasterRow[] }> = {};
    for (const r of needsFixing.filter((x) => x.tab !== EXERCISES_TAB)) {
      const read = parsed.masters.find((t) => t.master === r.tab)?.rows.find((x) => x.row === r.row);
      if (!read) continue;
      (masterRows[r.tab] ??= { nonce, rows: [] }).rows.push({ excelRow: r.row, values: read.values, errors: r.errors });
    }
    setImportedExercises(exerciseRows.length > 0 ? { nonce, rows: exerciseRows } : undefined);
    setImportedMasters(masterRows);
    setReloadKey((k) => k + 1);
    onMasterChanged();
    const firstFailing = Object.keys(masterRows)[0] ?? (exerciseRows.length > 0 ? EXERCISES_TAB : undefined);
    if (firstFailing) openTab(firstFailing);
  };

  const tabButton = (id: string, label: string, count?: number, failing?: boolean) => (
    <button
      key={id}
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => openTab(id)}
      className={cn(
        'flex shrink-0 items-center gap-1.5 rounded-t-md border border-b-0 px-3 py-1.5 text-[13px] capitalize transition-colors',
        tab === id ? 'border-border bg-surface text-ink' : 'border-transparent text-muted hover:text-ink',
      )}
    >
      {failing && <span aria-label="has rows to fix" className="size-1.5 rounded-full bg-danger" />}
      {label}
      {count !== undefined && <span className="font-mono text-[11px] text-faint">{count}</span>}
    </button>
  );

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted">
          The same layout as the expert’s workbook: exercises, then one tab per list. Export it, edit it in Excel, import it back.
        </p>
        <div className="flex shrink-0 items-center gap-2">
          {busy && <span className="font-mono text-xs text-faint" role="status">{busy}</span>}
          <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => void exportWorkbook()}>
            <Download aria-hidden className="size-4" />
            Export to Excel
          </Button>
          <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => fileRef.current?.click()}>
            <Upload aria-hidden className="size-4" />
            Import from Excel
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => void pickFile(e.target.files?.[0])}
          />
        </div>
      </div>

      {error && (
        <div className="mt-4">
          <ErrorBanner message={error} onDismiss={() => setError(undefined)} />
        </div>
      )}

      {/* The workbook's tabs: exercises, then every master. */}
      <div role="tablist" aria-label="Workbook tabs" className="mt-6 flex gap-0.5 overflow-x-auto border-b border-border">
        {tabButton(EXERCISES_TAB, 'Exercises', undefined, !!importedExercises)}
        <span aria-hidden className="mx-1.5 my-2 w-px shrink-0 bg-border" />
        {ordered.map((m) => tabButton(m.name, m.name.replace(/_/g, ' '), m.rows, !!importedMasters[m.name]))}
        {masters.state.status === 'error' && (
          <button type="button" className="shrink-0 px-3 py-1.5 text-[13px] text-danger hover:underline" onClick={() => void masters.reload()}>
            The list tabs could not be loaded. Try again
          </button>
        )}
      </div>

      <div className="mt-6">
        {/* Only the tab on show loads: Exercises at first, a master when its tab is opened. */}
        <div hidden={tab !== EXERCISES_TAB}>
          <ExerciseSheet reloadKey={reloadKey} imported={importedExercises} />
        </div>
        {ordered
          .filter((m) => visited.has(m.name))
          .map((m) => (
            <div key={m.name} hidden={tab !== m.name}>
              <MasterSheet key={`${m.name}:${reloadKey}`} master={m} onChanged={onMasterChanged} imported={importedMasters[m.name]} />
            </div>
          ))}
        {tab !== EXERCISES_TAB && !current && (
          masters.state.status === 'error' ? (
            <p className="text-sm text-muted">
              The lists could not be loaded.{' '}
              <button type="button" className="text-ink underline" onClick={() => void masters.reload()}>
                Try again
              </button>
            </p>
          ) : (
            <p className="text-sm text-muted">Loading the lists…</p>
          )
        )}
      </div>

      {importing && (
        <ImportDialog
          fileName={importing.fileName}
          parsed={importing.parsed}
          onClose={() => setImporting(null)}
          onImported={(result) => onImported(result, importing.parsed)}
        />
      )}
    </div>
  );
}
