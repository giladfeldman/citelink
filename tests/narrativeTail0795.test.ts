/**
 * What closes a narrative citation's parenthesis, 0.7.95 (d-7c197c, d-a48063, d-e6aade, d-1bcb72,
 * d-d8123c, d-d80004).
 *
 * Mechanism: each reader read the text between a narrative year and its ")" with its own rule.
 * The APA note was "[^)]+", so it ran over a blank line, a sentence end, an inner "(" and a ';'
 * list, and a year list with a locator matched no pattern; the Harvard note was a page only, so a
 * ';' list or a colon locator after a narrative year lost the narrative author.
 * Class members (one rule now, NARRATIVE_TAIL, in both readers): a locator after a year and after
 * a year list; a colon locator; a bracketed note; the rest of a ';' list after one year, a year
 * list and a locator; a blank line, a sentence end and an inner parenthesis inside the note; the
 * year-list closing scan over a ';' (it takes a locator only); NEL and zero-width spaces between
 * list members.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';
import { isParagraphBreak } from '../src/citationShapeMask.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const read = (detect: (t: string) => any[], t: string) =>
  detect(t).map((c) => `${c.raw}|${c.authors[0].normalized}|${c.year}`);

const CASES: Array<[string, string, string[]]> = [
  ['year list with a page', 'h Lee (2001, 2003, p. 5) i', ['Lee (2001, 2003, p. 5)|lee|2001', 'Lee (2001, 2003, p. 5)|lee|2003']],
  ['two authors, year list with a page', 'h Lee and Park (2001, 2003, p. 5) i', ['Lee and Park (2001, 2003, p. 5)|lee|2001', 'Lee and Park (2001, 2003, p. 5)|lee|2003']],
  ['colon locator', 'h Teple (1949: 153) x', ['Teple (1949: 153)|teple|1949']],
  ['bracketed note after a year list', 'h Lee (2001, 2003 [see (x)]) i', ['Lee (2001, 2003 [see (x)])|lee|2001', 'Lee (2001, 2003 [see (x)])|lee|2003']],
  ['one year, then a ; list', 'h Lee (2001; Kim, 2005) i', ['Lee (2001|lee|2001', 'Kim, 2005|kim|2005']],
  ['year list, then a ; list', 'h Lee (2001, 2003; Kim, 2005) i', ['Lee (2001, 2003|lee|2001', 'Lee (2001, 2003|lee|2003', 'Kim, 2005|kim|2005']],
  ['page, then a ; list', 'h Lee (2001, p. 5; Kim, 2005) i', ['Lee (2001, p. 5|lee|2001', 'Kim, 2005|kim|2005']],
  ['the list closing scan stops at ;', 'h Lee (2001, 2003; Kim 2005) and so. Then (x) here.', ['Lee (2001, 2003|lee|2001', 'Lee (2001, 2003|lee|2003', 'Kim 2005|kim|2005']],
  ['et al. with a page range', 'Lee et al. (2001, pp. 3-5) and', ['Lee et al. (2001, pp. 3-5)|lee|2001']],
  ['control: page after a year', 'j Ross (1999, p. 12) k', ['Ross (1999, p. 12)|ross|1999']],
  ['control: plain year list', 'h Ross (1999, 2001) i', ['Ross (1999, 2001)|ross|1999', 'Ross (1999, 2001)|ross|2001']],
  // A note never runs over a paragraph or a sentence end (nothing is read: the parenthesis never
  // closes on the citation).
  ['note over a blank line', 'h Lee (2001, 2003\n\nNext para (see x) here.', []],
  ['note over a sentence end', 'Lee (2001, see below. The next one is) fine', []],
];

describe('a narrative citation reads its parenthesis the same way in both readers', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, text, want] of CASES) {
      it(`${d}: ${name}`, () => expect(read(detect, text)).toEqual(want));
    }
  }
});

describe('NEL and zero-width spaces are whitespace in a year list', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    it(`${d}: one NEL joins like one line feed`, () => {
      expect(read(detect, 'as Lee (2001,\u00852003) was')).toEqual(['Lee (2001,\u00852003)|lee|2001', 'Lee (2001,\u00852003)|lee|2003']);
    });
    it(`${d}: NEL NEL is a paragraph break`, () => {
      expect(detect('as Lee (2001,\u0085\u00852003) was').filter((c: any) => isParagraphBreak(c.raw))).toEqual([]);
    });
    it(`${d}: a zero-width-space line is a blank line`, () => {
      expect(detect('as Lee (2001,\n​\n2003) was').filter((c: any) => isParagraphBreak(c.raw))).toEqual([]);
    });
    it(`${d}: a zero-width space inside a parenthetical list`, () => {
      expect(read(detect, '(Lee, 2001,​ 2003)')).toEqual(['Lee, 2001,​ 2003|lee|2001', 'Lee, 2001,​ 2003|lee|2003']);
    });
  }
  it('isParagraphBreak: a line of zero-width spaces is blank', () => {
    expect(isParagraphBreak('\n​⁠\n')).toBe(true);
    expect(isParagraphBreak('\u0085 \u0085')).toBe(true);
    expect(isParagraphBreak('\n,\n')).toBe(false);
  });
});
