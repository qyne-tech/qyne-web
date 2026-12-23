/** A Telemetry table. Separate borders, so a sticky heading keeps its own; the last row leaves its to the card. */
export const table = 'w-full border-separate border-spacing-0 [&_tbody_tr:last-child>*]:border-b-0';
/** A column heading. */
export const headCell =
  'border-b border-border px-3 py-2.5 text-right text-[13px] font-medium whitespace-nowrap text-faint first:pl-5 last:pr-5';
/** A figure. */
export const dataCell =
  'border-b border-border px-3 py-2.5 text-right font-mono text-[13px] whitespace-nowrap text-muted first:pl-5 last:pr-5';
/** What a row is of. */
export const nameCell =
  'border-b border-border py-2.5 pr-3 pl-5 text-left text-sm font-normal whitespace-nowrap text-ink';
