/**
 * The "as cited in" pattern scanned from every "(" to the next comma (0.7.94, d-1eb858):
 * 400 pages without commas took about 50 s in the APA reader. Its name slots now stop at a
 * bracket. Time bound plus the readings it must keep.
 */
import { describe, it, expect } from '@jest/globals';
import { cpuMs } from './cpuTime.js';
import { detectCitations } from '../src/citationDetector.js';

const page = '\fFictional Running Title Of This Paper (Orvik, 2020)\nPage text with a claim (Lee, 2001) and another one by Kim and Park (2003).\n'
  + 'More words in the page here and there. '.repeat(40) + '\n\n\n      \n';

describe('secondary-source scan', () => {
  it('400 comma-free pages read in under 5 s', () => {
    const t = page.repeat(400);
    expect(cpuMs(() => detectCitations(t))).toBeLessThan(5000);
  }, 60000);
  it.each([
    ['x (Lee, 2001, as cited in Kim, 2003) y', ['kim|2003']],
    ['x (Lee & Park, 2001, 2002, as cited in Kim et al., 2003) y', ['kim+et al|2003']],
    ['x (Lee, 2001, as cited in Kim, 2003, 2004) y', ['kim|2003', 'kim|2004']],
  ])('keeps %s', (t, want) => {
    expect(detectCitations(t).map((c) => `${c.authors.map((a) => a.normalized).join('+')}|${c.year}`)).toEqual(want);
  });
});
