/**
 * d-727910: a Nature-style entry followed by a glued page footer took a year from its title
 * ('after the 2008 crisis') instead of its closing '(2017).'. Every footer shape. Synthetic text.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const ENTRY = '1. Okonkwo, A. B. & Lindqvist, C. Memory and choice after the 2008 crisis. Nature 521, 436–444 (2017).';
const yearOf = (tail: string) => (parseReferences(`References\n${ENTRY}${tail}\n`, 'nature' as any) as any[])[0].year;

describe('Nature closing year with a footer after it', () => {
  it.each([
    ['no footer', ''],
    ['"Page N of M" footer', ' Page 12 of 20'],
    ['journal footer with its own year', ' 12 NATURE COMMUNICATIONS | (2020) 11:1234'],
    ['bare page number', ' 12'],
  ])('%s', (_n, tail) => {
    expect(yearOf(tail)).toBe('2017');
  });

  it('control: a book entry keeps its "(Publisher, 2020)." year', () => {
    const r = (parseReferences('References\n1. Okonkwo, A. B. Memory and Choice after 2008 (Test Press, 2020).\n', 'nature' as any) as any[])[0];
    expect(r.year).toBe('2020');
  });
});
