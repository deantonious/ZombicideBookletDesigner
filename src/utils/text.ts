/**
 * Terminal punctuation the author may already have typed. `.` covers a run
 * of dots too ("Wait...") since the test is end-anchored; `…` is the single
 * ellipsis character, and `!`/`?` cover exclamations/questions.
 */
const TERMINAL_PUNCTUATION = /[.!?…]$/;

/**
 * Supplies the sentence-ending period a special rule's NAME needs to read as
 * a lead-in to its description - but only when the author didn't already end
 * it themselves. Replaces the old blind `.rules .rule .title:after
 * { content: '. ' }` in print.css, which printed "Ready?." / "Run..".
 */
export function withTerminalPeriod(text: string): string {
  const trimmed = text.trimEnd();
  if (!trimmed) return '';
  return TERMINAL_PUNCTUATION.test(trimmed) ? trimmed : `${trimmed}.`;
}
