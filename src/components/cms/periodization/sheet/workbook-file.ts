/**
 * The workbook as an .xlsx file: written for download, read from an upload.
 * The Excel libraries load only when the expert imports or exports, so the
 * CMS page does not carry them.
 */
import {
  EXERCISES_TAB,
  type WorkbookCell,
  type WorkbookTab,
} from '../../../../lib/exercise-workbook';

/** The workbook's header style: the site's surface colour, bold. */
const HEADER_STYLE = { fontWeight: 'bold', backgroundColor: '#E8EDF2' } as const;

/** Write the tabs as an .xlsx and hand it to the browser to save. */
export async function downloadWorkbook(tabs: readonly WorkbookTab[], fileName: string): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const sheets = tabs.map((tab) => ({
    sheet: tab.name,
    stickyRowsCount: 1,
    stickyColumnsCount: tab.name === EXERCISES_TAB ? 2 : 1,
    columns: tab.widths.map((width) => ({ width })),
    data: [
      tab.header.map((h) => ({ value: h, ...HEADER_STYLE })),
      ...tab.rows.map((row) => row.map((cell) => (cell === null ? null : { value: cell }))),
    ],
  }));
  await writeXlsxFile(sheets, { fontFamily: 'Arial', fontSize: 10 }).toFile(fileName);
}

/** Every tab of an uploaded .xlsx, as rows of cells. */
export async function readWorkbook(file: File): Promise<Array<{ sheet: string; data: WorkbookCell[][] }>> {
  const { default: readXlsxFile } = await import('read-excel-file/browser');
  const sheets = await readXlsxFile(file);
  return sheets.map((s) => ({ sheet: s.sheet, data: s.data as unknown as WorkbookCell[][] }));
}
