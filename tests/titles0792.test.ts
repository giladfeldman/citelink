/**
 * d-d6d94d (title member) and the title/source members found while measuring 0.7.92. Mechanism: a
 * title or source boundary is read from a period or question mark without checking what the
 * mark belongs to: a roman part number after a dash (".-- IV."), a journal abbreviation after a
 * title ending in "?", or the letter the locator pattern consumed. All entries are invented.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';
import type { CitationStyleType } from '../src/types.js';

function one(entry: string, style: CitationStyleType) {
  const refs = parseReferences(`Body text.\n\nReferences\n\n${entry}\n`, style);
  expect(refs).toHaveLength(1);
  return refs[0];
}

describe('a roman part number after a dash does not end the title', () => {
  it('".-- IV."', () => {
    const r = one('Pear, K., & Filo, L. (1898). Mathematical contributions to the theory of evolution.-- IV. On the probable errors of frequency constants. Philosophical Transactions A, 191, 229–311.', 'apa');
    expect(r.title).toBe('Mathematical contributions to the theory of evolution.-- IV. On the probable errors of frequency constants.');
  });
  it('".— IV."', () => {
    const r = one('Pear, K. (1898). Contributions to evolution.— IV. On probable errors of constants. Philosophical Transactions A, 191, 229–311.', 'apa');
    expect(r.title).toBe('Contributions to evolution.— IV. On probable errors of constants.');
  });
  it('a title ending in a roman numeral still ends there', () => {
    const r = one('Hist, A. (2001). Memories of World War II. Journal of History, 4, 1–9.', 'apa');
    expect(r.title).toBe('Memories of World War II.');
  });
});

describe('a title ending in "?" before an abbreviated journal', () => {
  it('initials-first (Science) entry', () => {
    const r = one('1. E. Mill, Should researchers use reporting standards? R. Soc. Open Sci. 3, 160011 (2016).', 'nature');
    expect(r.title).toBe('Should researchers use reporting standards?');
  });
  it('an interior "?" followed by more title stays in the title', () => {
    const r = one('1. E. Mill, Science or protoscience? Ten years later. Psychol. Sci. 3, 1–9 (2016).', 'nature');
    expect(r.title).toBe('Science or protoscience? Ten years later');
  });
});

describe('the source keeps its last letter before a colon locator', () => {
  it('ASA "Review 79:330–51"', () => {
    const r = one('Bell, Luiz. 2014. Status and power in groups. American Sociological Review 79:330–51.', 'asa');
    expect(r.source).toBe('American Sociological Review');
  });
});
