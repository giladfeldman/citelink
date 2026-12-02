/**
 * Regressions from the cross-model review of 0.7.91 (Sonnet seat, consult 2026-12-02, round 1).
 * Each finding was reproduced on the build under review before it was fixed.
 *
 * 1. A line repeated in the body (a table note under three tables) was blanked as a running
 *    header, with its citations: masking now needs two copies at a page break.
 * 2. Prose split by a blank line ("Peters et al.\n\n(2006) in four studies") was dropped as a
 *    table cell: only the cell shape (author opens its line, year alone on its line) is dropped.
 * 3. The Harvard detector returned `raw` from its folded copy ("Lewin-Koh" for "Lewin‐Koh").
 * 4. A label or lead-in stayed in `originalAuthor` ("MAPLE: Freud", "see Freud").
 * 5. A year list after "as cited in" lost its later years (Harvard) or keyed the author as
 *    "birch 2020" (APA bundle member).
 * Also in the same name-shape class: Harvard narrative surnames with an inner capital, an O'/D'
 * prefix or a leading lowercase particle ("McCullough", "O'Leary", "van Dijk").
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';
import { detectNumericCitations } from '../src/numericCitationDetector.js';

const keys = (cs: ReturnType<typeof detectCitations>) =>
  cs.map((c) => `${c.authors.filter((a) => !a.isEtAl).map((a) => a.normalized).join('+')}|${c.year}`);

describe('consult round 1: over-masking', () => {
  const note = 'Note. Data adapted from Smith et al. (2020), see text for details.';
  const body = `Table 1\n${note}\n\nBody text here.\n\nTable 2\n${note}\n\nMore text.\n\nTable 3\n${note}\n`;
  it('a table note repeated in the body keeps its citations (APA)', () => {
    expect(keys(detectCitations(body)).filter((k) => k === 'smith|2020').length).toBe(3);
  });
  it('a table note repeated in the body keeps its citations, even with page breaks elsewhere', () => {
    const t = `\fPage one starts here.\n\n${body}\n\fPage two.\n`;
    expect(keys(detectCitations(t)).filter((k) => k === 'smith|2020').length).toBe(3);
  });
  it('a repeated note keeps its bracket markers (numeric)', () => {
    const n = 'Note. Values adapted from earlier cohort reports [3].';
    const t = `Table 1\n${n}\n\nText [1].\n\nTable 2\n${n}\n\nText [2].\n\nTable 3\n${n}\n`;
    const nums = detectNumericCitations(t).flatMap((c) => c.citationNumbers ?? []);
    expect(nums.filter((x) => x === 3).length).toBe(3);
  });
  for (const [d, detect] of [['apa', detectCitations], ['harvard', detectHarvardCitations]] as const) {
    it(`${d}: prose split by a blank line keeps its narrative citation`, () => {
      expect(keys(detect('as shown by Peters et al.\n\n(2006) in four studies'))).toEqual(['peters|2006']);
    });
  }
});

describe('consult round 1: values bound to the right work', () => {
  it('Harvard raw is the caller text, not the folded copy', () => {
    for (const t of ['as Lewin‐Koh (2019) showed', '(Lewin‐Koh 2019; Lee 2001)']) {
      for (const c of detectHarvardCitations(t)) expect(c.raw).toBe(t.slice(c.position.start, c.position.end));
    }
  });
  it.each([
    ['apa', 'x (WHO, 2020; MAPLE: Freud, 1923, as cited in Birch, 2020) y'],
    ['apa', 'x (MAPLE: Freud, 1923, as cited in Birch, 2020) y'],
    ['apa', 'x (see Freud, 1923, as cited in Birch, 2020) y'],
    ['harvard', 'x (MAPLE: Freud 1923, as cited in Birch 2020) y'],
    ['harvard', 'x (Lee 2001; see Freud 1923, as cited in Birch 2020) y'],
  ])('%s: originalAuthor of %s is Freud', (d, t) => {
    const detect = d === 'apa' ? detectCitations : detectHarvardCitations;
    const sec = detect(t).filter((c) => c.type === 'secondary');
    expect(sec.map((c) => c.originalAuthor)).toEqual(['Freud']);
  });
  it.each([
    ['apa', 'x (WHO, 2020; Freud, 1923, as cited in Birch, 2020, 2021) y'],
    ['harvard', 'x (Freud 1923, as cited in Birch 2020, 2021) y'],
  ])('%s: every year after "as cited in" is kept, keyed on the author', (d, t) => {
    const detect = d === 'apa' ? detectCitations : detectHarvardCitations;
    const sec = detect(t).filter((c) => c.type === 'secondary');
    expect(keys(sec)).toEqual(['birch|2020', 'birch|2021']);
  });
});

describe('Harvard narrative surnames read like the APA ones', () => {
  it.each([
    ['as McCullough (2001) showed', 'mccullough|2001'],
    ['as DeLong (2001) showed', 'delong|2001'],
    ["as D'Amico (2001) showed", "d'amico|2001"],
    ['as O’Leary et al. (2001) showed', "o'leary|2001"],
    ['as van Dijk (2008) showed', 'van dijk|2008'],
    ['as Lee and McCullough (2001) showed', 'lee+mccullough|2001'],
  ])('%s', (t, want) => {
    expect(keys(detectHarvardCitations(t))).toEqual([want]);
    expect(keys(detectCitations(t))).toEqual([want]);
  });
});
