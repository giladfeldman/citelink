/**
 * d-89d86c: an author list joined by commas only ("Lee, Kim, 2001") is read as a ';'-list member by
 * the APA detector, as it already was stand-alone and by the Harvard detector. Synthetic text.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const read = (fn: (t: string) => any[], cite: string) => {
  const text = `Prior work agrees ${cite}. More text.`;
  return fn(text).map((c: any) => `${c.authors.map((a: any) => a.raw).join('+')} ${c.year} @${text.slice(c.position.start, c.position.end)}`);
};

const CASES: Array<[string, string[]]> = [
  ['(Lee, Kim, 2001; Park, 2005)', ['Lee+Kim 2001 @Lee, Kim, 2001', 'Park 2005 @Park, 2005']],
  ['(Park, 2005; Lee, Kim, 2001)', ['Park 2005 @Park, 2005', 'Lee+Kim 2001 @Lee, Kim, 2001']],
  ['(Lee, Kim, Cho, 2001; Park, 2005)', ['Lee+Kim+Cho 2001 @Lee, Kim, Cho, 2001', 'Park 2005 @Park, 2005']],
  ['(e.g., Lee, Kim, 2001; Park, 2005)', ['Lee+Kim 2001 @Lee, Kim, 2001', 'Park 2005 @Park, 2005']],
];

describe('comma-only author list as a ;-list member', () => {
  for (const [cite, want] of CASES)
    it(`apa | ${cite}`, () => expect(read(detectCitations, cite)).toEqual(want));
  for (const [cite] of CASES)
    it(`apa and harvard agree on the authors | ${cite}`, () => {
      const strip = (xs: string[]) => xs.map((x) => x.split(' @')[0]);
      expect(strip(read(detectCitations, cite))).toEqual(strip(read(detectHarvardCitations, cite)));
    });
  it('lowercase prose words are not authors', () => {
    expect(read(detectCitations, '(data, results, 2001; Park, 2005)')).toEqual(['Park 2005 @Park, 2005']);
  });
});
