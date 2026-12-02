/**
 * Table cells laid out one per paragraph are not narrative citations, 0.7.91 (debt d-d195a6,
 * the false-citation half).
 *
 * Mechanism: the gap between a narrative author and its "(year)" was allowed to cross a
 * blank line. PDF extraction lays a table out one cell per paragraph, so a column heading
 * ("Design", "Binary") landed before a lone "(2020)" whose real author sat elsewhere, and
 * the pair was read as a citation. Class members: every narrative shape (single author,
 * et al., two authors) in both author-year detectors. Controls: an author and year split by
 * a page break (form feed) or by an ordinary line wrap are still one citation.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;

const SPLIT = [
  ['single', 'Treatment\n\nDesign\n\n(2020)\n\nPoland, 2015'],
  ['et al.', 'Setting\n\nMoretti et al.\n\n(2020)\n\nItaly'],
  ['two authors', 'Outcome\n\nBaccini and Sattler\n\n(2023)\n\nWestern Europe'],
  ['after a list cell', 'Treatment\n\nRadical right; Vote choice; Binary\n\n(2022)\n\nItaly'],
] as const;

const KEPT = [
  ['page break', 'as shown by Peters et al.\n\f\n(2006) in four studies'],
  ['line wrap', 'as shown by Peters et al.\n(2006) in four studies'],
  ['prose across a blank line', 'as shown by Peters et al.\n\n(2006) in four studies'],
  ['prose across a blank line, year alone', 'as shown by Peters et al.\n\n(2006)\n\nThe next paragraph.'],
] as const;

describe('a narrative author and its year a paragraph apart are two table cells', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, text] of SPLIT) {
      it(`${d}: ${name} across a blank line is not a citation`, () => {
        expect(detect(text).map((c) => c.raw)).toEqual([]);
      });
    }
    for (const [name, text] of KEPT) {
      it(`${d}: control, ${name} between author and year is still one citation`, () => {
        const got = detect(text).filter((c) => c.authors[0]?.normalized === 'peters' && c.year === '2006');
        expect(got.length).toBe(1);
      });
    }
  }
});
