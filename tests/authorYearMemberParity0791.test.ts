/**
 * Author-year member parity, 0.7.91 (debts d-91bb92, d-f505e5, d-3c8828, d-b04d28, d-dd6437).
 *
 * Mechanism: two detectors read the same author-year member shapes with two separate sets
 * of matchers. detectCitations (APA) had grown a lead-in strip, page locators, year lists,
 * "in press" / "n.d." and organisation authors; detectHarvardCitations' ';'-list had none of
 * them, so "(e.g., Lee, 2001; …)" lost Lee on the Harvard path, and "Kern and Radford 2013,
 * 2014" became one citation whose span covered a second work.
 *
 * One lead-in definition (BUNDLE_LEAD_IN) now serves both, and this matrix pins every shape
 * through both detectors: same author key, same year, and a span that covers the member's
 * own author and year but no sibling. A year list's first year spans "Author, Year1"; each
 * later year spans the year alone (the JATS gold convention).
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

interface Row {
  name: string;
  apa: string;
  harvard: string;
  /** expected: author key | year | span text */
  want: string[];
}

const ROWS: Row[] = [
  { name: 'single', apa: 'Lee, 2001', harvard: 'Lee 2001', want: ['lee|2001|Lee, 2001'] },
  { name: 'two authors', apa: 'Lee & Park, 2001', harvard: 'Lee and Park 2001', want: ['lee+park|2001|Lee & Park, 2001'] },
  { name: 'three authors', apa: 'Lee, Park, & Kim, 2001', harvard: 'Lee, Park, and Kim 2001', want: ['lee+park+kim|2001|Lee, Park, & Kim, 2001'] },
  { name: 'et al.', apa: 'Lee et al., 2001', harvard: 'Lee et al. 2001', want: ['lee|2001|Lee et al., 2001'] },
  { name: 'names then et al.', apa: 'Lee, Park, et al., 2001', harvard: 'Lee, Park, et al. 2001', want: ['lee+park|2001|Lee, Park, et al., 2001'] },
  { name: 'lead-in e.g.', apa: 'e.g., Lee, 2001', harvard: 'e.g., Lee 2001', want: ['lee|2001|Lee, 2001'] },
  { name: 'stacked lead-in', apa: 'but see e.g. Lee, 2001', harvard: 'but see e.g. Lee 2001', want: ['lee|2001|Lee, 2001'] },
  { name: 'reviewed in', apa: 'reviewed in Lee, 2001', harvard: 'reviewed in Lee 2001', want: ['lee|2001|Lee, 2001'] },
  { name: 'colon page', apa: 'Lee, 2001: 211', harvard: 'Lee 2001: 211', want: ['lee|2001|Lee, 2001'] },
  { name: 'p. page', apa: 'Lee, 2001, p. 5', harvard: 'Lee 2001, p. 5', want: ['lee|2001|Lee, 2001'] },
  { name: 'in press', apa: 'Lee, in press', harvard: 'Lee in press', want: ['lee|in press|Lee, in press'] },
  { name: 'n.d.', apa: 'Lee, n.d.', harvard: 'Lee n.d.', want: ['lee|n.d.|Lee, n.d.'] },
  { name: 'year list', apa: 'Lee, 2001, 2003', harvard: 'Lee 2001, 2003', want: ['lee|2001|Lee, 2001', 'lee|2003|2003'] },
  { name: 'suffix year list', apa: 'Lee, 2001a, 2001b', harvard: 'Lee 2001a, 2001b', want: ['lee|2001|Lee, 2001a', 'lee|2001|2001b'] },
  { name: 'et al. year list', apa: 'Lee et al., 2016, 2018', harvard: 'Lee et al. 2016, 2018', want: ['lee|2016|Lee et al., 2016', 'lee|2018|2018'] },
  { name: 'two-author year list', apa: 'Lee & Park, 2013, 2014', harvard: 'Lee and Park 2013, 2014', want: ['lee+park|2013|Lee & Park, 2013', 'lee+park|2014|2014'] },
  { name: 'as cited in', apa: 'Freud, 1923, as cited in Lee, 2001', harvard: 'Freud 1923, as cited in Lee 2001', want: ['lee|2001|Lee, 2001'] },
  { name: 'label colon', apa: 'MAPLE: Lee, 2001', harvard: 'MAPLE: Lee 2001', want: ['lee|2001|Lee, 2001'] },
  { name: 'organisation', apa: 'R Core Team, 2020', harvard: 'R Core Team 2020', want: ['r core team|2020|R Core Team, 2020'] },
  { name: 'trailing prose', apa: 'Lee, 2001 for a review', harvard: 'Lee 2001 for a review', want: ['lee|2001|Lee, 2001'] },
];

function read(
  detect: (t: string) => ReturnType<typeof detectCitations>,
  member: string,
  harvard: boolean,
): string[] {
  const before = harvard ? 'Smith 1999' : 'Smith, 1999';
  const after = harvard ? 'Jones 2005' : 'Jones, 2005';
  const text = `It was shown (${before}; ${member}; ${after}).`;
  const lo = text.indexOf(member);
  const hi = lo + member.length;
  return detect(text)
    .filter((c) => c.position.start >= lo && c.position.end <= hi + 1)
    .sort((a, b) => a.position.start - b.position.start)
    .map((c) => {
      const key = c.authors.filter((a) => !a.isEtAl).map((a) => a.normalized).join('+');
      return `${key}|${c.year}|${text.slice(c.position.start, c.position.end)}`;
    });
}

/** The span must cover the wanted text; it may carry the stripped lead-in, nothing of a sibling. */
function matches(got: string[], want: string[]): boolean {
  if (got.length !== want.length) return false;
  return want.every((w, i) => {
    const [k, y, span] = w.split('|');
    const [gk, gy, gspan] = got[i].split('|');
    return gk === k && gy === y && gspan.endsWith(span.replace(/^.*?(?=\S)/, '')) && gspan.includes(span);
  });
}

describe('one member shape, one reading, in both author-year detectors', () => {
  for (const row of ROWS) {
    it(`APA detector: ${row.name}`, () => {
      const got = read(detectCitations, row.apa, false);
      const want = row.want.map((w) => w.replace(/\|([^|]*)$/, (_, s) => `|${s}`));
      expect({ got, ok: matches(got, want) }).toEqual({ got, ok: true });
    });
    it(`Harvard detector: ${row.name}`, () => {
      const got = read(detectHarvardCitations, row.harvard, true);
      const want = row.want.map((w) => {
        const [k, y, span] = w.split('|');
        // the Harvard form of the same span: no comma before the year
        const hspan = span.replace(/,\s+(?=(?:\d{4}|in press|n\.d\.))/, ' ').replace('Lee & Park', 'Lee and Park').replace('Lee, Park, & Kim', 'Lee, Park, and Kim');
        return `${k}|${y}|${hspan}`;
      });
      expect({ got, ok: matches(got, want) }).toEqual({ got, ok: true });
    });
  }
});
