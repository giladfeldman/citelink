/**
 * A table row whose author run and "(year)" are split by a word from the next column, 0.7.94
 * (debt d-d195a6, the missed-citation half).
 *
 * Mechanism: PDF extraction lays a table row out line by line, so the first cell's author run
 * ("Baccini and Sattler") can be followed on the same line by the next cell's first word
 * ("Western"), with the "(year)" alone on the line below. The narrative pattern then read the
 * neighbouring word as the author ("Western (2021)") and the real authors were lost.
 * Class members: two authors joined by "and" or "&", an et-al run, in both author-year detectors.
 * Controls: prose (a lead-in word on the line, or text after the year) keeps its old reading; a
 * lone year whose line before holds more than one stray word is left alone.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const names = (c: { authors: { raw: string; isEtAl?: boolean }[] }) =>
  c.authors.filter((a) => !a.isEtAl).map((a) => a.raw);

const ROWS = [
  ['two authors, and', 'Automation\n\nBaccini and Sattler Western\n(2021)\nEurope,\n1991-2018', ['Baccini', 'Sattler'], 'Baccini and Sattler Western\n(2021)'],
  ['two authors, &', 'Automation\n\nBaccini & Sattler Western\n(2021)\nEurope,', ['Baccini', 'Sattler'], 'Baccini & Sattler Western\n(2021)'],
  ['et al.', 'Automation\n\nMoretti et al. Southern\n(2020)\nItaly, 2008-', ['Moretti'], 'Moretti et al. Southern\n(2020)'],
] as const;

const KEPT = [
  ['lead-in word on the line', 'as argued by Lee and Kim Western\n(2021)\nEurope', 'Western'],
  ['text after the year', 'Lee and Kim Western\n(2021) argued that', 'Western'],
] as const;

describe('a neighbouring cell word between a table author run and its year', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, text, want, raw] of ROWS) {
      it(`${d}: ${name} is read as the row's authors`, () => {
        const got = detect(text).filter((c) => /20\d\d/.test(c.year));
        expect(got.length).toBe(1);
        expect(names(got[0])).toEqual(want);
        expect(got[0].raw).toBe(raw);
        expect(text.slice(got[0].position.start, got[0].position.end)).toBe(raw);
        expect(got[0].citationStyle).toBe('narrative');
      });
    }
    for (const [name, text, first] of KEPT) {
      it(`${d}: control, ${name} keeps its old reading`, () => {
        const got = detect(text).filter((c) => c.year === '2021');
        expect(got.map((c) => names(c)[0])).toEqual([first]);
      });
    }
  }
});
