/**
 * Style detection weighs author-year citations member by member in every numeric clause, 0.7.94
 * (debt d-c4449e).
 *
 * Mechanism: the paradigm vote compared numeric signals against a paren-level author-year count,
 * which sees only a paren holding ONE citation, so citations inside ";"-bundles counted zero.
 * 0.7.91 switched two rules to the member-level count; the first numeric clause, the second
 * clause, the "no author-year at all" test, the soft-signal comparison and the final
 * numeric-vs-author-year check still read the paren-level count.
 * Class members: every clause of the paradigm vote. Test: the same eight author-year citations,
 * written as eight single parens or as four two-member bundles, give one paradigm, against each
 * numeric signal mix (a few brackets, many brackets, superscripts, a numbered list).
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitationStyle } from '../src/citationStyleDetector.js';

const PAIRS = [['Dane & Pratt', '2007', 'Hogarth', '2010'], ['Lee', '2001', 'Kim', '2003'], ['Park', '2004', 'Cho', '2005'], ['Moon', '2006', 'Han', '2008']];
const singles = PAIRS.map(([a, y, b, z]) => `One study found it (${a}, ${y}). Another agreed (${b}, ${z}).`).join(' ');
const bundled = PAIRS.map(([a, y, b, z]) => `Studies found it (${a}, ${y}; ${b}, ${z}). They agreed.`).join(' ');

const NUMERIC = [
  ['three brackets', ' See items [1], [2] and [3] in the appendix list.'],
  ['ten brackets', ' Items [1], [2], [3], [4], [5], [6], [7], [8], [9], [10] are listed.'],
  ['four superscripts', ' Shown before¹ and again² and later³ and once more⁴.'],
  ['numbered list', '\n\nReferences\n1. Lee A. A title. J Med. 2001;1:1-2.\n2. Kim B. B title. J Med. 2003;2:3-4.\n3. Park C. C title. J Med. 2004;3:5-6.\n'],
] as const;

describe('author-year evidence is counted member by member in the paradigm vote', () => {
  for (const [name, tail] of NUMERIC) {
    it(`${name}: eight citations give one paradigm, single or bundled`, () => {
      const a = detectCitationStyle(singles + tail);
      const b = detectCitationStyle(bundled + tail);
      expect(b.paradigm).toBe(a.paradigm);
    });
  }
  it('three brackets against eight bundled author-year citations is author-year', () => {
    expect(detectCitationStyle(bundled + NUMERIC[0][1]).paradigm).toBe('author-year');
  });
});

// A date in a paren is not an author-year member: a numeric paper naming its study periods
// "(April–May 2020)" a dozen times was read as APA and lost every bracket link (JATS item gate).
describe('a date before a bare year is not an author-year member', () => {
  const brackets = Array.from({ length: 12 }, (_, i) => `Prior work agreed [${i + 1}].`).join(' ');
  const list = '\n\nReferences\n' + Array.from({ length: 12 }, (_, i) => `${i + 1}. Lee A. A title. J Med. 2001;1:1-2.`).join('\n') + '\n';
  it.each([
    ['month range', 'during the early period (April–May 2020) and'],
    ['spaced month range', 'during the early period (April – May 2020) and'],
    ['bare May', 'in the survey (May 2020) and'],
    ['season', 'in the survey (Spring 2020) and'],
  ])('%s, written fourteen times, leaves a bracket paper numeric', (_n, phrase) => {
    const text = brackets + ' ' + Array.from({ length: 14 }, () => `Activity fell ${phrase} rose again.`).join(' ') + list;
    expect(detectCitationStyle(text).paradigm).toBe('numeric');
  });
  it('control: "(May, 2020)" with a comma is the author May', () => {
    const text = Array.from({ length: 14 }, () => 'Activity fell (May, 2020) and rose.').join(' ');
    expect(detectCitationStyle(text).paradigm).toBe('author-year');
  });
});
