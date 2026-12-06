/**
 * A citation list whose opening "(" the text extraction lost, 0.7.95 (d-b0bc17).
 *
 * Mechanism: with its "(" lost ("as was shown Lee, 2020) and"), only an "et al." member was read,
 * as a narrative citation; a surname with a comma and a year ("Lee, 2020", "Lee and Kim, 2010",
 * "Lee, Kim, & Park, 2010") was lost in both readers, alone or as the first member of a list.
 * Class members: one surname, two, three with "&", "et al.", a Harvard year with no comma, a list
 * of mixed members, a list that opens a paragraph's second line after a space. Controls: a
 * balanced parenthesis; a "(" earlier in the same paragraph (the list is inside it); an enumerator's
 * ")"; a month and year; a list at a line start, with no space to restore over (left as before).
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const read = (detect: (t: string) => any[], t: string) =>
  detect(t).map((c) => `${c.raw}|${c.authors.map((a: any) => a.normalized).join(',')}|${c.year}`);

const CASES: Array<[string, string, string[]]> = [
  ['one surname', 'as was shown Lee, 2020) and more.', ['Lee, 2020)|lee|2020']],
  ['two surnames', 'as was shown Lee and Kim, 2010) and more.', ['Lee and Kim, 2010)|lee,kim|2010']],
  ['three surnames with &', 'shown Lee, Kim, & Park, 2010) here', ['Lee, Kim, & Park, 2010)|lee,kim,park|2010']],
  ['et al.', 'as was shown Smith et al., 2019) and more.', ['Smith et al., 2019)|smith,et al|2019']],
  ['a Harvard list with no comma', 'shown Lee 2020; Kim 2011) here', ['Lee 2020|lee|2020', 'Kim 2011|kim|2011']],
  ['a mixed list', 'a long list Lee, 2020; Kim and Park, 2011; Smith et al., 2019) here',
    ['Lee, 2020|lee|2020', 'Kim and Park, 2011|kim,park|2011', 'Smith et al., 2019|smith,et al|2019']],
  ['a list on a second line', 'the effect was\nshown Lee, 2020; Kim, 2011) here', ['Lee, 2020|lee|2020', 'Kim, 2011|kim|2011']],
  ['control: a balanced parenthesis', 'control (Lee, 2020) x', ['(Lee, 2020)|lee|2020']],
  ['control: a ( earlier in the paragraph', '(for a review of this, see\nLee, 2020; Kim, 2011) x', ['Lee, 2020|lee|2020', 'Kim, 2011|kim|2011']],
  ['control: an enumerator', 'control (see a) Lee, 2020) x', []],
  ['control: a month and year', 'control in June 2020) x', []],
  ['control: a list at a line start', 'the effect was shown\nLee, 2020) here', []],
];

describe('a citation list whose ( was lost is read, the same in both readers', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, text, want] of CASES) {
      it(`${d}: ${name}`, () => expect(read(detect, text)).toEqual(want));
    }
  }
});
