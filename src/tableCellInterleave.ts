/**
 * A table row whose author run and "(year)" are split by a word from the next column
 * (debt d-d195a6, the missed-citation half).
 *
 * PDF extraction lays a table row out line by line, so the first cell's author run
 * ("Baccini and Sattler") can be followed on its line by the next cell's first word ("Western"),
 * with the "(year)" alone on the line below:
 *
 *   Baccini and Sattler Western
 *   (2021)
 *   Europe,
 *
 * The narrative pattern reads "Western (2021)". When the line holds nothing but an author run
 * (two surnames joined by "and" or "&", or one surname with "et al.") and that one stray word,
 * and the "(year)" stands alone on its own line, the citation belongs to the author run.
 * Prose never has this shape: a lead-in word on the line, or any text after the year, leaves
 * the reading as it was. Both author-year detectors apply this in their final pass.
 */

const NAME = String.raw`\p{Lu}[\p{L}'’\-]+`;
const GAP = String.raw`[^\S\n]+`;
const ROW = new RegExp(String.raw`^[^\S\n]*(${NAME})(?:${GAP}(?:and|&)${GAP}(${NAME})|${GAP}et[^\S\n]*al\.?)${GAP}$`, 'u');
const STRAY = /^\p{Lu}[\p{L}'’\-]*[^\S\n]*\r?\n[^\S\n]*\(/u;
// Column headings and caption words that can open a table line but are never a first author.
const NOT_AUTHOR = new Set(['Table', 'Study', 'Studies', 'Note', 'Notes', 'Figure', 'Source', 'Sources', 'Author', 'Authors']);

export interface InterleavedRowAuthors {
  /** Index in the text where the author run starts. */
  start: number;
  /** The row's surnames, in order (one with `etAl`, two otherwise). */
  names: string[];
  etAl: boolean;
}

/**
 * For a single-author narrative citation spanning `text[wordStart, end)` ("Western\n(2021)"),
 * return the table row's own author run when the shape above holds, else null.
 */
export function interleavedTableRowAuthors(text: string, wordStart: number, end: number): InterleavedRowAuthors | null {
  if (!/^[^\S\n]*(?:\r?\n|$)/.test(text.slice(end))) return null;
  if (!STRAY.test(text.slice(wordStart, end))) return null;
  const lineStart = text.lastIndexOf('\n', wordStart - 1) + 1;
  const m = ROW.exec(text.slice(lineStart, wordStart));
  if (!m || NOT_AUTHOR.has(m[1])) return null;
  const lead = m[0].length - m[0].trimStart().length;
  return { start: lineStart + lead, names: m[2] ? [m[1], m[2]] : [m[1]], etAl: !m[2] };
}
