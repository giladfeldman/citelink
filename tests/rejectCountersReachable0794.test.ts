/**
 * The three author-year reject counters no test text had tripped (0.7.94, d-8351c7).
 * - lead-word-only: fires when a narrative "A, B and C (year)" list is all sentence words.
 *   The three other sites that counted it were unreachable (stripLeadingNonNameWord never
 *   returns an empty name for a non-empty capture) and were removed.
 * - duplicate:multi-year-span: fires for each narrative citation inside the reference an
 *   et-al lead-in spells out in brackets.
 * - duplicate:identity: unreachable (one citation per position span is kept before the
 *   de-overlap pass, and no position moves before it); removed. It must never be counted.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations, type AuthorYearRejectCounts } from '../src/citationDetector.js';

const counted = (t: string) => {
  const r: AuthorYearRejectCounts = {};
  const c = detectCitations(t, r);
  return { r, raws: c.map((x) => x.raw) };
};

describe('lead-word-only', () => {
  it('a list of sentence words before "and Smith (2020)"', () => {
    const { r, raws } = counted('Recently, However and Smith (2020) found it.');
    expect(r['lead-word-only']).toBe(1);
    expect(raws).toEqual(['Smith (2020)']);
  });
  it('control: a real list counts none', () => {
    expect(counted('Kickul, Griffiths and Robb (2020) found it.').r['lead-word-only']).toBeUndefined();
  });
});

describe('duplicate:multi-year-span', () => {
  const B = 'McCullough et al. [McCullough, M. E., ';
  it.each([
    ['single', `${B}& Rachal (1997). Title here. J, 7, 1-9.] showed it.`, 1],
    ['two authors', `${B}Lee and Rachal (1997). Title here. J, 7, 1-9.] showed it.`, 2],
    ['et al.', `${B}Rachal et al. (1997). Title here. J, 7, 1-9.] showed it.`, 1],
  ])('%s narrative inside a bracketed inline reference', (_n, t, k) => {
    const { r, raws } = counted(t as string);
    expect(r['duplicate:multi-year-span']).toBe(k);
    expect(raws.length).toBe(1);
  });
  it('control: no bracket counts none', () => {
    expect(counted('Rachal (1997) showed it.').r['duplicate:multi-year-span']).toBeUndefined();
  });
});

describe('duplicate:identity is gone', () => {
  it('is never counted, even for repeated citations', () => {
    const { r } = counted('x (Lee, 2001) (Lee, 2001) y (Lee, 2001; Lee, 2001) z Lee (2001) and Lee (2001).');
    expect(r['duplicate:identity']).toBeUndefined();
  });
});
