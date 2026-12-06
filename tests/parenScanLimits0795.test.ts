/**
 * The open-parenthesis scans around a bracketed citation, 0.7.95 (d-49918d).
 *
 * Mechanism: whether a bracketed citation is one member of a list depends on two scans, one back
 * to the parenthesis that holds it and one on to a later year and the parenthesis's close. They
 * stopped after 600 characters, saw a blank line only when it held at most two spaces, and took
 * a stray "(" that never closes as the list's parenthesis (the APA reader then read the members
 * and the Harvard reader did not).
 * Class members: a parenthesis longer than 600 characters; a blank line of three or more spaces,
 * of tabs, of a zero-width space; a stray "(" with no close; an enumerator's ")" before the bracket
 * (the mask blanks it since d-71dbbb, so the bracket and the members after it are one list).
 * Control: a short list.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const read = (detect: (t: string) => any[], t: string) =>
  detect(t).map((c) => `${c.raw}|${c.authors.map((a: any) => a.normalized).join(',')}|${c.year}`);

const LIST = ['Koch, 2020|koch|2020', 'Lee, 2016|lee|2016'];
const KOCH_ALONE = ['[Koch, 2020]|koch|2020'];

const CASES: Array<[string, string, string[]]> = [
  ['a parenthesis longer than 600 characters', `(see ${'x'.repeat(640)} [Koch, 2020], Lee, 2016)`, LIST],
  ['a blank line of three spaces', '(see this\n   \n[Koch, 2020], Lee, 2016)', KOCH_ALONE],
  ['a blank line of a tab', '(see this\n\t\n[Koch, 2020], Lee, 2016)', KOCH_ALONE],
  ['a blank line of a zero-width space', '(see this\n​\n[Koch, 2020], Lee, 2016)', KOCH_ALONE],
  ['a blank line after the bracket', '(see [Koch, 2020], and\n    \nLee, 2016)', KOCH_ALONE],
  ['a stray ( that never closes', 'As noted ( see [Koch, 2020], Lee, 2016 and more. Then Kim (2001) said', [...KOCH_ALONE, 'Kim (2001)|kim|2001']],
  ['control: a short list', '(see [Koch, 2020], Lee, 2016)', LIST],
  ['an enumerator before the bracket (d-71dbbb)', '(three groups: a) controls, b) [Koch, 2020], Lee, 2016)', LIST],
];

describe('a bracketed citation is a list member only inside one closed parenthesis of one paragraph', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, text, want] of CASES) {
      it(`${d}: ${name}`, () => expect(read(detect, text)).toEqual(want));
    }
  }
});
