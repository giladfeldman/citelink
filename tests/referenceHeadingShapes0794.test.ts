/**
 * Reference-section headings in every printed shape, 0.7.94 (debt d-f6607d).
 *
 * Mechanism: findReferenceSectionStart knew a fixed list of heading lines ("References",
 * "1. References"), each ending the line. Headings printed another way fell through, so the
 * body-only counts (style detection's author-year members, the numeric detector's body
 * boundary, analyze()'s reference-list bleed filter) read the reference list as body text.
 * Members found on the 8,773-paper corpus (171 papers with no section found): a colon
 * ("References:"), the singular ("Reference", "Reference:"), a footnote mark ("References⁎"),
 * a count ("References (35)"), a two-level section number ("3.5. References"), a non-English
 * heading ("Referenser"), plus the usual foreign forms. Control: a "Reference" line in the body
 * with prose after it is not a heading.
 */
import { describe, it, expect } from '@jest/globals';
import { findReferenceSectionStart } from '../src/referenceParser.js';

const BODY = 'Introduction\nWe build on earlier work (Lee, 2001) and extend it.\nResults were clear.\n';
const LIST = 'Lee, A. (2001). A first title. Journal of Tests, 1, 1-2.\nKim, B. (2003). A second title. Journal of Tests, 2, 3-4.\nPark, C. (2004). A third title. Journal of Tests, 3, 5-6.\n';

const HEADINGS = [
  'References:', 'Reference', 'Reference:', 'References⁎', 'References (35)', '3.5. References',
  'Referenser', 'Referências', 'Referencias', 'Références', 'Literaturverzeichnis', 'Bibliografía',
];

describe('a reference-section heading is found in every printed shape', () => {
  for (const h of HEADINGS) {
    it(`"${h}"`, () => {
      const text = `${BODY}\n${h}\n${LIST}`;
      expect(Math.abs((findReferenceSectionStart(text) ?? -99) - BODY.length)).toBeLessThanOrEqual(1);
    });
  }
  it('control: a "Reference" line followed by prose is not a heading', () => {
    const text = `${BODY}Reference\nThe reference group was the control condition, as planned before data collection.\nWe report it below.\n`;
    expect(findReferenceSectionStart(text)).toBeNull();
  });
  it('control: the plain heading is found as before', () => {
    expect(Math.abs((findReferenceSectionStart(`${BODY}\nReferences\n${LIST}`) ?? -99) - BODY.length)).toBeLessThanOrEqual(1);
  });
});
