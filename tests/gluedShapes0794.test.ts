/**
 * Glued superscript citations after a Greek letter, a percent sign, a year, a number ending a
 * sentence, or an acronym, 0.7.94 (d-1fe53d). All text is invented.
 *
 * Mechanism: the glued-digit branch dropped a number by the character before it, whatever the
 * citations around it said: a Greek letter or a percent sign was no separator, a digit before
 * meant "part of a larger number", and an acronym meant "a gene with its own number". Each
 * shape also holds non-citations (TGF-β1, a value, an identifier, BRCA1), so each is now
 * decided by its numbers: read when it fits the citations around it, never on its own.
 * Class members: Greek letter (one number, a spaced list), percent sign, year, full stop
 * after a number with a sentence after, full stop after ")" closing a number, acronym; each
 * with a fits-nothing control. Other controls: a label number ("Fig. 2.3 The"), a lone Greek
 * letter, a percent sign with no value, a year after 2030, a decimal before a unit or in a list
 * of values, an integrin chain ("αvβ3"), an acronym whose number is not the next new one (a
 * gene repeats its digit: "hACE2" after citation 2; JATS wip4 added 226 false links when an
 * acronym only had to fit the numbers nearby), an acronym in a list of genes, and an acronym
 * before any citation is read (JATS wip5: "hACE2" and "TPC2" in an abstract, 3 false links).
 */
import { describe, it, expect } from '@jest/globals';
import { detectNumericCitations } from '../src/numericCitationDetector.js';

function refList(n: number): string {
  const lines: string[] = [];
  for (let i = 1; i <= n; i++) lines.push(`${i}. Author${'ABCDEFGHIJ'[i % 10]} B, Writer C. A study number ${i}. J Invented Res. 2019;${i}:1-9.`);
  return lines.join('\n\n');
}

/** Filler sentences ending in glued citations startAt, startAt+1, ..., the probe in the middle. */
function probe(extra: string, startAt: number): number[][] {
  const filler: string[] = [];
  for (let i = 0; i < 12; i++) filler.push(`Earlier observations pointed the same way in related settings.${startAt + i}`);
  const body = `${filler.slice(0, 6).join(' ')} ${extra} ${filler.slice(6).join(' ')}`;
  const text = `${body}\n\nReferences\n\n${refList(300)}`;
  const from = text.indexOf(extra);
  return detectNumericCitations(text, text.indexOf('\n\nReferences'))
    .filter((c) => c.position.start >= from && c.position.start < from + extra.length)
    .map((c) => c.citationNumbers as number[]);
}

// startAt = n - 6: the six citations before the probe end at n - 1, so n is the next number.
const MEMBERS: Array<[string, string, number, number[][]]> = [
  ['Greek letter', 'the cytokine IL-1β22 rose', 16, [[22]]],
  ['Greek letter, spaced list', 'the cytokine IL-1β22, 23 rose', 16, [[22, 23]]],
  ['percent sign', 'the share exceeds 1%22 in all', 16, [[22]]],
  ['year', 'not updated since 201622. Our analysis', 16, [[22]]],
  ['full stop after a number', 'the receptor Olfr78.22 These data', 16, [[22]]],
  ['full stop after a bracketed number', 'older age (over 70).22 Before that', 16, [[22]]],
  ['acronym', 'For example, DAVID22, a popular tool', 16, [[22]]],
];

describe('a glued citation after each shape is read when it fits the citations around it', () => {
  it.each(MEMBERS)('%s', (_n, extra, startAt, want) => expect(probe(extra, startAt)).toEqual(want));
});

describe('the same shape that fits nothing is not read', () => {
  it.each(MEMBERS)('%s', (_n, extra) => expect(probe(extra, 150)).toEqual([]));
});

describe('controls', () => {
  it.each([
    ['a label number before a sentence', 'as in Fig. 2.22 The next'],
    ['a lone Greek letter', 'with mixing parameter μ22 set'],
    ['a percent sign with no value', 'a rate of %22 was seen'],
    ['a year after 2030', 'by the year 204522. Our analysis'],
    ['a decimal inside a sentence', 'the mean was 2.22 and rose'],
    ['a decimal before a unit', 'a genome of 26.22 Gbp in all'],
    ['a decimal in a list of values', 'at pH 7.2, 0.22 M NaCl was added'],
    ['an integrin chain', 'integrins αvβ22 on the cells'],
    ['an acronym repeating a number already cited', 'the receptor ACE18 binds the protein'],
    ['an acronym in a list of genes', 'five antagonists (DKK1, ZNRF3, RNF22, and APC2) were seen'],
  ])('%s', (_n, extra) => expect(probe(extra, 16)).toEqual([]));
  it('an acronym before any citation is read (an abstract) is a name', () => {
    const refs = refList(300);
    const text = `We show that the enzyme hACE2 is the receptor and TPC2 is needed. Earlier observations pointed the same way.1 More work followed.2\n\nReferences\n\n${refs}`;
    const got = detectNumericCitations(text, text.indexOf('\n\nReferences')).filter((c) => c.position.start < text.indexOf('Earlier'));
    expect(got).toEqual([]);
  });
});
