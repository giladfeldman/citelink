/**
 * "See" opening a lone APA parenthesis, 0.7.94 (d-23524a, d-d09bcd).
 *
 * Mechanism: the lone-paren matchers stripped "See" with SIGNAL_PREFIX and no surname check,
 * so the APA reader kept the lead-in in "(See, Lee & Kim, 2001)" and dropped the surname in
 * "(See, Valenti, et al., 2013)"; the ';'-list and Harvard readers already decided with the
 * See-surname rule. Members: a co-author list after "See,", "et al." after "See,", a lone
 * paren and a list member, both readers. Controls: "See et al.", "See & Petty", "See Lee".
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const names = (detect: (t: string) => any[], t: string) => detect(t).map((c) => c.authors.map((a: any) => a.normalized).join('+'));

const CASES: Array<[string, string, string[]]> = [
  ['lead-in before a two-author list', 'a (See, Lee & Kim, 2001) b', ['lee+kim']],
  ['surname See with a co-author and et al.', 'a (See, Valenti, et al., 2013) b', ['see+valenti+et al']],
  ['same, as a list member', 'a (Lee, 2001; See, Valenti, et al., 2013) b', ['lee', 'see+valenti+et al']],
  ['lead-in, as a list member', 'a (Kim, 2001; See, Lee & Kim, 2001) b', ['kim', 'lee+kim']],
  ['control: See et al.', 'a (See et al., 2013) b', ['see+et al']],
  ['control: See & Petty', 'a (See & Petty, 2005) b', ['see+petty']],
  ['control: See Lee', 'a (See Lee, 2005) b', ['lee']],
];

describe('the See-surname rule decides a lone APA paren as it does a list member', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, text, want] of CASES) {
      const t = d === 'harvard' ? text.replace(/, (\d{4})/g, ' $1') : text;
      it(`${d}: ${name}`, () => expect(names(detect, t)).toEqual(want));
    }
  }
});
