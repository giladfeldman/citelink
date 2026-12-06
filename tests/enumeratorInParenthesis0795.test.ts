/**
 * List members after an enumerator inside a parenthesis, 0.7.95 (d-71dbbb).
 *
 * Mechanism: an enumerator's ")" ("a)", "ii)", "2)", or the ")" of "(b)") inside a parenthesis
 * closed that parenthesis in both author-year readers, so no member after it was read
 * ("(three groups: a) controls, b) Koch, 2020; Lee, 2016)" gave nothing). The shared mask now
 * blanks an enumerator where an earlier "(" is still open and a later ")" still closes it.
 * Class members: letter, roman and digit enumerators; written "x)" and "(x)"; after "(", ":", ",",
 * ";", "and"; members joined by "," or ";"; one, two and et-al authors; a bracketed member; both
 * readers. Controls (the last four from the 0.7.95 consult): a lone enumerator; a locator or letter
 * before a bracket inside an outer parenthesis; "(n = 5)"; a paragraph separator before the close;
 * a locator with no closing bracket after it keeps that bracket; an enumerated
 * list with no parenthesis around it and narrative citations after "(1)" read as in 0.7.94.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';
import { maskCitationShapes } from '../src/citationShapeMask.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const read = (detect: (t: string) => Array<{ authors: Array<{ normalized: string }>; year: string; raw: string }>, t: string) =>
  detect(t).map((c) => `${c.authors.map((a) => a.normalized).join('+')}|${c.year}|${c.raw}`);

const CASES: Array<[string, string[]]> = [
  ['We tested (three groups: a) controls, b) Koch, 2020; Lee, 2016) here.', ['koch|2020|Koch, 2020', 'lee|2016|Lee, 2016']],
  ['We tested (three groups: a) controls, b) Koch, 2001, and c) Lee, 2003) here.', ['koch|2001|Koch, 2001', 'lee|2003|Lee, 2003']],
  ['We tested (a) Koch, 2001; b) Lee, 2003) here.', ['koch|2001|Koch, 2001', 'lee|2003|Lee, 2003']],
  ['We tested (i) Koch, 2001; ii) Lee & Ma, 2003) here.', ['koch|2001|Koch, 2001', 'lee+ma|2003|Lee & Ma, 2003']],
  ['We tested (1) Koch, 2001; 2) Lee et al., 2003) here.', ['koch|2001|Koch, 2001', 'lee+et al|2003|Lee et al., 2003']],
  ['We tested ((a) Koch, 2001; (b) Lee, 2003) here.', ['koch|2001|Koch, 2001', 'lee|2003|Lee, 2003']],
  ['We tested (three groups: a) controls, b) Koch & Ma, 2001, c) Lee et al., 2003).', ['koch+ma|2001|Koch & Ma, 2001', 'lee+et al|2003|Lee et al., 2003']],
  ['As noted (a) controls, b) [Koch, 2020], Lee, 2016) here.', ['koch|2020|Koch, 2020', 'lee|2016|Lee, 2016']],
];

describe('members after an enumerator inside a parenthesis are read, in both readers', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [t, want] of CASES) it(`${d}: ${t}`, () => expect(read(detect, t)).toEqual(want));
  }
});

describe('controls', () => {
  it('the mask leaves a bracket after a locator or a letter inside an outer parenthesis (consult 2026-12-06)', () => {
    for (const t of ['We saw (as argued (Lee, 2001, a) and so on) here.', 'We saw (as in (Smith, 2001, 12) and more) here.']) expect(maskCitationShapes(t)).toBe(t);
  });
  for (const [d, detect] of Object.entries(DETECTORS)) {
    it(`${d}: a locator before the only closing bracket keeps it`, () =>
      expect(read(detect, 'We saw (Smith, 2001, 12) shows.')).toEqual(['smith|2001|(Smith, 2001, 12)']));
    it(`${d}: an enumerated list with no parenthesis around it reads nothing, as before`, () =>
      expect(read(detect, 'Groups: a) controls, b) Koch, 2001.')).toEqual([]));
    it(`${d}: a lone enumerator is no list, so its bracket still closes`, () =>
      expect(read(detect, 'Results (Lee, 2001; i) Kim, 2003) here.')).toEqual(['lee|2001|Lee, 2001']));
    it(`${d}: a locator bracket inside an outer parenthesis keeps its bracket`, () =>
      expect(read(detect, 'We saw (as in (Smith, 2001, 12) and more) here.')).toEqual(['smith|2001|(Smith, 2001, 12)']));
    it(`${d}: "(n = 5)" is a closing bracket, so a lost "(" later is restored`, () =>
      expect(read(detect, 'We saw (n = 5) as shown Lee, 2020) here.')).toEqual(['lee|2020|Lee, 2020)']));
    it(`${d}: a paragraph separator ends the parenthesis, so no enumerator before it is blanked`, () =>
      expect(read(detect, `We tested (three groups: a) controls, b) Koch, 2001,${String.fromCharCode(0x2029)}c) Lee, 2003) here.`)).toEqual([]));
    it(`${d}: narrative citations after "(1)" and "(2)"`, () =>
      expect(read(detect, 'In (1) Koch (2001) and (2) Lee (2003) we saw.')).toEqual(['koch|2001|Koch (2001)', 'lee|2003|Lee (2003)']));
  }
});
