import { useState } from 'react';
import { ErrorBanner } from '../FormBits';
import { Button } from '../../../primitives/Button';
import { useModalDialog } from '../../../../hooks/useModalDialog';
import { importWorkbook, type ImportResult } from '../../../../lib/exercise-library-api';
import { toImportRequest, unreadableRows, withUnreadable, type ParsedWorkbook } from '../../../../lib/exercise-workbook';
import { cn } from '../../../../lib/utils';

/**
 * An import, in two steps: what the file holds (and what was skipped), then
 * what happened to every row. Good rows save; rows that could not be saved
 * are listed with their tab and Excel row, and the CMS shows them in their
 * sheet, red, to fix.
 */
export function ImportDialog({
  fileName,
  parsed,
  onClose,
  onImported,
}: {
  fileName: string;
  parsed: ParsedWorkbook;
  onClose: () => void;
  /** The import ran: the sheets reload, and failed rows go to their tabs. */
  onImported: (result: ImportResult) => void;
}) {
  const [result, setResult] = useState<ImportResult>();
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string>();
  const dialogRef = useModalDialog(() => {
    if (!isImporting) onClose();
  });

  const masterRows = parsed.masters.reduce((n, t) => n + t.rows.length, 0);
  const total = masterRows + parsed.exercises.length;
  const heldBack = unreadableRows(parsed).length;

  const run = async () => {
    setIsImporting(true);
    setError(undefined);
    try {
      // Rows with cells the reader could not take are not sent; they report as failed.
      const done = withUnreadable(await importWorkbook(toImportRequest(parsed)), parsed);
      setResult(done);
      onImported(done);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The import could not run.');
    }
    setIsImporting(false);
  };

  const failed = result?.rows.filter((r) => r.outcome === 'failed' || r.errors.length > 0) ?? [];

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="import-title"
      className="m-auto max-h-[calc(100dvh-4rem)] w-[min(720px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-border bg-surface p-0 text-ink shadow-raised backdrop:bg-bg/75 backdrop:backdrop-blur-sm open:flex open:flex-col"
    >
      <header className="border-b border-border px-7 pt-6 pb-4">
        <span className="inline-flex items-center gap-2.5">
          <span aria-hidden className="h-px w-7 bg-primary" />
          <span className="label text-primary">Import from Excel</span>
        </span>
        <h2 id="import-title" className="mt-3 text-[22px] leading-[1.25] font-medium">
          {result ? 'Import done' : fileName}
        </h2>
        <p className="mt-1 text-[13px] text-faint">
          {result
            ? 'Good rows are saved. Rows that could not be saved are in their tab, red, to fix.'
            : 'Each row is matched by its code: a new code adds a row, a known one updates it. Nothing is deleted.'}
        </p>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-7 py-5 text-sm">
        {error && (
          <div className="mb-4">
            <ErrorBanner message={error} />
          </div>
        )}

        {!result ? (
          <>
            <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-3">
              <Count label="exercises" value={parsed.exercises.length} />
              {parsed.masters
                .filter((t) => t.rows.length > 0)
                .map((t) => (
                  <Count key={t.master} label={t.master.replace(/_/g, ' ')} value={t.rows.length} />
                ))}
            </ul>
            {heldBack > 0 && (
              <p className="mt-4 text-[13px] text-danger">
                {heldBack} row{heldBack === 1 ? ' has' : 's have'} a cell that cannot be read; {heldBack === 1 ? 'it' : 'they'} will be listed to fix, and the rest import.
              </p>
            )}
            {parsed.problems.length > 0 && (
              <div className="mt-5 rounded-md border border-warning/40 bg-warning/8 px-3.5 py-3 text-[13px]">
                <p className="font-medium">Skipped while reading the file</p>
                <ul className="mt-1.5 list-disc pl-5 text-muted">
                  {parsed.problems.map((p, i) => (
                    <li key={i}>
                      {p.tab}
                      {p.row ? ` row ${p.row}` : ''}: {p.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <>
            <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-4">
              <Count label="added" value={result.counts.created} tone="text-primary" />
              <Count label="updated" value={result.counts.updated} tone="text-ink" />
              <Count label="unchanged" value={result.counts.unchanged} tone="text-faint" />
              <Count label="not saved" value={result.counts.failed} tone={result.counts.failed > 0 ? 'text-danger' : 'text-faint'} />
            </ul>
            {failed.length > 0 && (
              <div className="mt-5">
                <p className="font-medium">Rows to fix</p>
                <ul className="mt-2 divide-y divide-border rounded-md border border-border">
                  {failed.map((r) => (
                    <li key={`${r.tab}:${r.row}`} className="px-3.5 py-2.5">
                      <p className="font-mono text-xs text-faint">
                        {r.tab} · row {r.row} · {r.code || '(no code)'}
                        {r.outcome !== 'failed' && ' · saved, but its status was refused'}
                      </p>
                      <ul className="mt-1 text-[13px] text-danger">
                        {r.errors.map((e, i) => (
                          <li key={i}>
                            {e.field && <span className="text-muted">{e.field}: </span>}
                            {e.message}
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>

      <footer className="flex items-center justify-end gap-2 border-t border-border bg-bg px-7 py-4">
        {result ? (
          <Button onClick={onClose}>{failed.length > 0 ? 'Fix them in the sheet' : 'Done'}</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={isImporting}>
              Cancel
            </Button>
            <Button onClick={() => void run()} disabled={isImporting || total === 0}>
              {isImporting ? 'Importing…' : `Import ${total} row${total === 1 ? '' : 's'}`}
            </Button>
          </>
        )}
      </footer>
    </dialog>
  );
}

function Count({ label, value, tone = 'text-ink' }: { label: string; value: number; tone?: string }) {
  return (
    <li className="flex items-baseline gap-2">
      <span className={cn('font-mono text-lg', tone)}>{value}</span>
      <span className="text-[13px] text-muted">{label}</span>
    </li>
  );
}
