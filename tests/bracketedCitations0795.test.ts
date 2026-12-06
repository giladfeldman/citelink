/**
 * Bracketed author-year citations, 0.7.95 (d-b5b615).
 *
 * Mechanism: the shared mask rewrites a bracketed citation into the parenthesised form both
 * readers read, but only when it opened with a capital and a lowercase letter and ended at its
 * year, and a bracketed year only after "et al.". "[O'Brien, 2015]", "[van der Berg, 2020]",
 * "[Koch, 2020, p. 5]" and "Lee [2016]" were read by neither reader; a ';'-list member's raw kept
 * an unclosed bracket ("Lee et al. [2016").
 * Class members: an apostrophe surname, a one- and a two-word particle, a page locator, a
 * bracketed year after one name, after two names, after "et al." with a page; members of a list.
 * Controls: a bracketed year after a prose word or "Table"; bracketed reference numbers; a
 * bracketed year after a word in a text that cites by bracketed numbers ("Model [2015]" there is
 * no author-year citation, a v0.7.94 control).
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const read = (detect: (t: string) => any[], t: string) =>
  detect(t).map((c) => `${c.raw}|${c.authors.map((a: any) => a.normalized).join(',')}|${c.year}`);

const CASES: Array<[string, string, string[]]> = [
  ['an apostrophe surname', "as shown [O'Brien, 2015] here", ["[O'Brien, 2015]|o'brien|2015"]],
  ['a two-word particle', 'as shown [van der Berg, 2020] here', ['[van der Berg, 2020]|van der berg|2020']],
  ['a one-word particle', 'as shown [de Groot, 2020] here', ['[de Groot, 2020]|de groot|2020']],
  ['a page locator', 'as shown [Koch, 2020, p. 5] here', ['[Koch, 2020, p. 5]|koch|2020']],
  ['a bracketed year after a name', 'as shown by Lee [2016] here', ['Lee [2016]|lee|2016']],
  ['a bracketed year after two names', 'as shown by Lee and Kim [2016] here', ['Lee and Kim [2016]|lee,kim|2016']],
  ['a bracketed year and page after et al.', 'as shown by Lee et al. [2016, p. 4] here', ['Lee et al. [2016, p. 4]|lee,et al|2016']],
  ['two bracketed years in a sentence', 'as shown by Lee [2016], Kim [2018] x', ['Lee [2016]|lee|2016', 'Kim [2018]|kim|2018']],
  ['a list member closes its bracket', '(see Lee [2016], Kim, 2018)', ['Lee [2016]|lee|2016', 'Kim, 2018|kim|2018']],
  ['an et al. list member closes its bracket', '(see Lee et al. [2016], Kim, 2018)', ['Lee et al. [2016]|lee,et al|2016', 'Kim, 2018|kim|2018']],
  ['a particle list member', '(see [van der Berg, 2020, p. 3]; Lee, 2016)', ['van der Berg, 2020|van der berg|2020', 'Lee, 2016|lee|2016']],
  ['control: a prose word before a bracketed year', 'the value [2016] here', []],
  ['control: Table before a bracketed year', 'in Table [2020] x', []],
  ['control: reference numbers', 'see [1] and [2, 3] here', []],
  ['control: a bracketed year after a word in a numbered text', 'x as in Study [2] and Model [2015] y', []],
  ['control: a bracketed year after a name in a numbered text', 'see [1] and Lee [2016] here', []],
];

describe('a bracketed citation reads the same in both readers', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, text, want] of CASES) {
      it(`${d}: ${name}`, () => expect(read(detect, text)).toEqual(want));
    }
  }
});
