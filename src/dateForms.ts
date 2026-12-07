/**
 * The words and forms that make up a date in a citation or a reference entry, defined once.
 *
 * Internal module. Each reader kept its own month list and its own "no date" form, so the same
 * date was a date to one step and not to the next: "(n.d.-a)" opened an entry in the reference
 * splitter while the year reader did not take it, and the citation detector did not take it
 * either (0.7.96 review). Every regex that recognises a month, a season or an undated work builds
 * on these strings; tests/dateFormsParity0796.test.ts binds the readers to them.
 */

/** Full month names. */
export const MONTH_NAMES = 'January|February|March|April|May|June|July|August|September|October|November|December';

/** Abbreviated month names, without their stop ("Sept" before "Sep"). */
export const MONTH_ABBREVIATIONS = 'Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec';

/** Seasons, printed in place of a month ("2008, Spring"). */
export const SEASON_NAMES = 'Spring|Summer|Fall|Autumn|Winter';

/**
 * An undated work: "n.d.", "n. d.", and the lettered forms an author with several undated works
 * gets, "n.d.a" (AOM, older APA) and "n.d.-a" (APA 7). No capture groups.
 */
export const UNDATED = String.raw`n\.\s?d\.(?:-?[a-z](?![a-z]))?`;

/**
 * Accepted, not yet published: "in press", and the lettered form APA 7 gives an author with
 * several forthcoming works, "in press-a", "in press-b" (0.7.96 review). No capture groups.
 */
export const IN_PRESS = String.raw`in\s+press(?:-[a-z](?![a-z]))?`;

/**
 * Reads an undated or forthcoming year string into the shape a lettered year has: "n.d.-a" is to
 * "n.d." what "2019a" is to "2019", and "in press-b" is to "in press" the same. Returns null for
 * anything else.
 */
export function readSpecialYear(yearStr: string): { year: string; suffix?: string } | null {
  const lower = yearStr.toLowerCase().trim();
  const nd = lower.match(/^n\.\s?d\.(?:-?([a-z]))?$/);
  if (nd) return { year: 'n.d.', suffix: nd[1] };
  const ip = lower.match(/^in\s+press(?:-([a-z]))?$/);
  if (ip) return { year: 'in press', suffix: ip[1] };
  return null;
}
