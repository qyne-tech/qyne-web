/**
 * The whole library, read for an export or to resolve the names in an
 * import: every master's rows (retired included) and every exercise. Paged,
 * a hundred exercises a call, so a large library stays well inside the
 * service's rate limit.
 */
import {
  getSheetRows,
  listExercises,
  listMasterRows,
  listMasters,
  type MasterSummary,
  type SheetRow,
} from '../../../../lib/exercise-library-api';
import type { MasterRowsByName } from '../../../../lib/exercise-workbook';

const PAGE = 100;

export interface LibrarySnapshot {
  masters: MasterSummary[];
  rows: MasterRowsByName;
  /** Every exercise's code and name. */
  exercises: Array<{ exerciseCode: string; name: string }>;
}

/** Every master and its rows, and every exercise's code and name. */
export async function readLibrary(): Promise<LibrarySnapshot> {
  const masters = await listMasters();
  const rows: MasterRowsByName = {};
  for (const m of masters) rows[m.name] = await listMasterRows(m.name, true);
  const exercises: LibrarySnapshot['exercises'] = [];
  let cursor: string | undefined;
  do {
    const page = await listExercises({ status: ['draft', 'published', 'archived'], limit: PAGE, cursor });
    exercises.push(...page.items.map((i) => ({ exerciseCode: i.exerciseCode, name: i.name })));
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return { masters, rows, exercises };
}

/** Every exercise whole, for the workbook's exercises tab. */
export async function readAllExercises(codes: readonly string[]): Promise<SheetRow[]> {
  const out: SheetRow[] = [];
  for (let i = 0; i < codes.length; i += PAGE) {
    out.push(...(await getSheetRows(codes.slice(i, i + PAGE))));
  }
  return out;
}
