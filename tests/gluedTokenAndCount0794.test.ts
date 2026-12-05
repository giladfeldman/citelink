/**
 * Glued superscript digits on short words, author pairs, and a glued count against a glued
 * list, 0.7.94 (debts d-b395ee, d-4b4c2e, d-2a5a5e). All text is invented.
 *
 * Mechanism: a glued number was accepted or rejected by the shape of the token before it,
 * never by the citations around it:
 *  - a capitalised four-letter word ("Test20") was rejected outright as a gene symbol, and a
 *    short ordinary word ("ants9") could not use the citations already read around it;
 *  - "1-3 digits, comma, 3 digits" was read as a list whatever it held, so "kcal1,200" gave
 *    citations 1 and 200 in a paper with 300 references;
 *  - the second of two capitalised names was always a citation, so a gene after a protein
 *    ("Axl and Thy1") was linked.
 * A short ordinary word is decided by its numbers (JATS gold: reading it as certain gained
 * 14 links and added 8 false ones, mostly tool names such as "macs2"). So it is read when it
 * fits the citations around it, and not when it fits nothing (a measured trade-off).
 * Class members: lowercase 3-4 letter word, capitalised 4-letter word, author pair (one digit,
 * two digits), count shape (rising close list, close pair ending in 00, far round tail, unit
 * word with a close and a far tail, falling).
 */
import { describe, it, expect } from '@jest/globals';
import { detectNumericCitations } from '../src/numericCitationDetector.js';

function refList(n: number): string {
  const lines: string[] = [];
  for (let i = 1; i <= n; i++) lines.push(`${i}. Author${'ABCDEFGHIJ'[i % 10]} B, Writer C. A study number ${i}. J Invented Res. 2019;${i}:1-9.`);
  return lines.join('\n\n');
}

/** Filler sentences ending in glued citations startAt, startAt+1, ..., the probe in the middle. */
function probe(extra: string, opts: { refs?: number; startAt?: number; count?: number } = {}): number[][] {
  const refs = opts.refs ?? 300;
  const startAt = opts.startAt ?? 1;
  const count = opts.count ?? 12;
  const filler: string[] = [];
  for (let i = 0; i < count; i++) filler.push(`Earlier observations pointed the same way in related settings.${startAt + i}`);
  const body = `${filler.slice(0, count / 2).join(' ')} ${extra} ${filler.slice(count / 2).join(' ')}`;
  const text = `${body}\n\nReferences\n\n${refList(refs)}`;
  const refStart = text.indexOf('\n\nReferences');
  const from = text.indexOf(extra);
  return detectNumericCitations(text, refStart)
    .filter((c) => c.position.start >= from && c.position.start < from + extra.length)
    .map((c) => c.citationNumbers as number[]);
}

describe('a short word glued to a number that fits the citations around it is read', () => {
  // startAt = n - 6: the six citations before the probe end at n - 1.
  it.each([
    ['lowercase 4 letters, sentence end', 'the colonies of leafcutter ants9. Then more', { startAt: 3 }, [[9]]],
    ['lowercase 4 letters, mid sentence', 'as earlier work could come7 to show', { startAt: 1 }, [[7]]],
    ['lowercase 4 letters', 'in adult skin22 and later', { startAt: 16 }, [[22]]],
    ['capitalised 4 letters', 'the Face Memory Test20 was given', { startAt: 14 }, [[20]]],
  ])('%s', (_n, extra, opts, want) => {
    expect(probe(extra as string, opts as { startAt: number })).toEqual(want);
  });
  it.each([
    ['lowercase 4 letters', 'in adult skin22 and later', { startAt: 100 }],
    ['a tool name', 'peaks were called with macs2 in all samples', { startAt: 100 }],
  ])('measured trade-off: %s that fits nothing is not read', (_n, extra, opts) => {
    expect(probe(extra as string, opts as { startAt: number })).toEqual([]);
  });
});

describe('the second of two names', () => {
  it('a surname with two digits is read even when it fits nothing', () => {
    expect(probe('in accordance with Phousongphoung and Arey27. Then', { startAt: 100 })).toEqual([[27]]);
  });
  it('control: a gene after a protein, one digit that fits nothing, is not read', () => {
    expect(probe('signalling through Axl and Thy1 in these cells', { startAt: 100 })).toEqual([]);
  });
});

describe('a glued count is not a citation list unless its shape or the citations around it say so', () => {
  it.each([
    ['a rising close list', 'after screening276,277 the pool shrank', { startAt: 100 }, [[276, 277]]],
    ['a rising list after a period', 'in SPM.36,173 the maps', { startAt: 100 }, [[36, 173]]],
    ['a close pair ending in 00', 'of innate immunity.99,100 and then', { startAt: 200 }, [[99, 100]]],
    ['a unit word with a close tail', 'in tumor and stromal cells252,253 through it', { startAt: 100 }, [[252, 253]]],
  ])('%s is read', (_n, extra, opts, want) => {
    expect(probe(extra as string, opts as { startAt: number })).toEqual(want);
  });
  it.each([
    ['a far round tail', 'an intake of about kcal1,200 per day', { startAt: 30 }],
    ['a unit word with a far tail', 'seeded at cells1,250 per well', { startAt: 30 }],
    ['a falling pair', 'a total of n5,003 in all', { startAt: 30 }],
  ])('%s that fits nothing is not read', (_n, extra, opts) => {
    expect(probe(extra as string, opts as { startAt: number })).toEqual([]);
  });
});

describe('controls: symbols and codes whose digit does not fit stay unread', () => {
  it.each([
    ['short gene symbol', 'loss of Gab2 in these cells', { startAt: 40 }],
    ['genome code', 'reads were aligned to chr1 first', { startAt: 40 }],
    ['two-letter genome code', 'reads were aligned to hg19 first', { startAt: 40 }],
  ])('%s', (_n, extra, opts) => {
    expect(probe(extra as string, opts as { startAt: number })).toEqual([]);
  });
});
