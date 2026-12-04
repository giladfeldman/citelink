/**
 * d-e69ee0: a capitalised sentence word must not join a surname through a particle, in either
 * author-year detector. Before the fix the Harvard detector keyed "We do Smith and Jones (2001)" as
 * "we do smith", and both detectors keyed "As de Groot (2001)" as "as de groot". Controls keep real
 * particle surnames whole. Synthetic text.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const read = (fn: (t: string) => any[], sentence: string) => {
  const text = 'An opening sentence comes first. ' + sentence;
  return fn(text).map((c: any) => ({
    authors: c.authors.map((a: any) => a.raw).join(' + '),
    span: text.slice(c.position.start, c.position.end),
    raw: c.raw,
  }));
};

const CASES: Array<[string, string, string]> = [
  ['We do Smith and Jones (2001) agree.', 'Smith + Jones', 'Smith and Jones (2001)'],
  ['We do Smith (2001) agrees.', 'Smith', 'Smith (2001)'],
  ['As de Groot and Smith (2001) show.', 'de Groot + Smith', 'de Groot and Smith (2001)'],
  ['As de Groot (2001) shows.', 'de Groot', 'de Groot (2001)'],
  ['Here e Silva (2001) shows.', 'Silva', 'Silva (2001)'],
  ['Then el Amin and Jones (2001) show.', 'Amin + Jones', 'Amin and Jones (2001)'],
  // controls: real particle surnames stay whole
  ['Smith van Berg and Jones (2001) agree.', 'Smith van Berg + Jones', 'Smith van Berg and Jones (2001)'],
  ['Le and Tran (2001) show.', 'Le + Tran', 'Le and Tran (2001)'],
  ['De Groot and Smith (2001) show.', 'De Groot + Smith', 'De Groot and Smith (2001)'],
];

describe('sentence word before a particle is not part of the surname', () => {
  for (const [det, fn] of Object.entries(DETECTORS))
    for (const [sentence, authors, span] of CASES)
      it(`${det} | ${sentence}`, () => {
        const got = read(fn as any, sentence);
        expect(got).toHaveLength(1);
        expect(got[0].authors).toBe(authors);
        expect(got[0].span).toBe(span);
        expect(got[0].raw).toBe(span);
      });
});
