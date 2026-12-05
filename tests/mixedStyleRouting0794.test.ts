/**
 * A numbered-list bracket paper that also names a few authors with years is routed as numeric,
 * 0.7.94 (d-72dab7). All text is invented.
 *
 * Mechanism: three or more author-year forms vetoed the numeric paradigm whatever the bracket
 * count, so a bracket paper whose prose names works in titles ("a replication of Lee, 2014")
 * or taxonomic authorities ("(Péron & Lesueur, 1807)") was read as APA and lost every bracket
 * citation (corpus: 2 papers, 72 and 178 bracket citations, 4 and 17 author-year forms).
 * Members: author-year forms as names in titles, as taxonomic authorities; the edge ratio
 * (exactly eight to one). Controls: an APA paper with a few brackets stays APA; a ratio under
 * eight to one keeps the old reading; no numbered list keeps the old reading.
 * Also: forms that only look like author-year members (a month range, the last word of an
 * organisation name) are not counted, so they cannot outvote the brackets of a paper whose
 * list numbers were lost; three real citations after a surname particle ("Van Bavel") or a
 * capitalised lead-in ("(See Lee, 2001)") still count.
 * Measured, not changed: author-year forms inside numeric-tagged papers (130 in 49 corpus
 * papers) are mostly the paper's own title and running header ("A replication of Hamlin et
 * al. (2007). R. Soc. Open Sci."), personal communications and table cells, so they stay unread.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitationStyle } from '../src/citationStyleDetector.js';
import { analyze } from '../src/analyze.js';

function numberedRefs(n: number): string {
  const out: string[] = [];
  for (let i = 1; i <= n; i++) out.push(`${i}. Author${'ABCDEFGHIJ'[i % 10]} B, Writer C. 2019 A study number ${i}. J. Invented Res. ${i}, 1-9.`);
  return out.join('\n');
}
function apaRefs(n: number): string {
  const out: string[] = [];
  for (let i = 1; i <= n; i++) out.push(`Author${'ABCDEFGHIJ'[i % 10]}, B. (${1990 + (i % 30)}). A study number ${i}. Journal of Invented Research, ${i}, 1-9.`);
  return out.join('\n');
}
function paper(brackets: number, authorYear: string[], refs: string): string {
  const s: string[] = [];
  for (let i = 1; i <= brackets; i++) s.push(`Earlier observations pointed the same way in setting ${i} [${i}].`);
  authorYear.forEach((a, k) => s.splice(k * 3 + 1, 0, a));
  return `${s.join(' ')}\n\nReferences\n${refs}\n`;
}
const NAMES = ['Lee', 'Smith', 'Ward', 'Brown', 'Garcia', 'Novak', 'Okafor', 'Haddad', 'Lindqvist', 'Moreau', 'Tanaka', 'Rossi', 'Fischer', 'Kowalski', 'Dubois', 'Silva', 'Nakamura', 'Petrov', 'Jensen', 'Costa'];
const TITLES = NAMES.slice(0, 4).map((n, i) => `The original study (${n}, ${2001 + i}) was repeated.`);
const TAXA = Array.from({ length: 5 }, (_, i) => `The species Genus${'abcde'[i]} specius (Péron & Lesueur, 18${10 + i}) was seen.`);

describe('routed as numeric', () => {
  it.each([
    ['names in titles, 40 brackets', 40, TITLES],
    ['taxonomic authorities, 40 brackets', 40, TAXA],
    ['edge: exactly eight to one', 32, TITLES],
  ])('%s', (_n, b, ay) => {
    const t = paper(b as number, ay as string[], numberedRefs(b as number));
    expect(detectCitationStyle(t).paradigm).toBe('numeric');
    const linked = analyze(t).matches.filter((m) => m.status === 'matched' && m.citation.type === 'numeric').length;
    expect(linked).toBeGreaterThanOrEqual(b as number);
  });
});

// A bracket paper whose reference list lost its numbers in extraction (no numbered list): three
// member-shaped forms that are no citations must not outvote 40 bracket citations (release
// corpus diff, 0.7.94 candidate: two such papers, 79 and 35 brackets, were read as APA).
function unnumberedRefs(n: number): string {
  const out: string[] = [];
  for (let i = 1; i <= n; i++) out.push(`Author${'ABCDEFGHIJ'[i % 10]} B, Writer C. 2019 A study number ${i}. J. Invented Res. ${i}, 1-9.`);
  return out.join('\n');
}
const SHAPES: Array<[string, string[]]> = [
  ['month ranges', ['Animals were tested (July-October 2017) in the lab.', 'Others were tested (May-September 2017) outdoors.', 'More were tested (June-August 2018) later.']],
  ['an organisation name opening the parenthesis', ['Spending is taken from public data (World Bank 2011).', 'Rates are taken from (Cancer Research 2014).', 'Polls are taken from (Pew Research, 2019).']],
  ['an organisation name inside the parenthesis', ['Models were run in R (R Development Core Team, 2017).', 'Fertility is taken from (Population Reference Bureau 2013).', 'Health data come from (World Health Organization, 2019).']],
];

describe('forms that are not author-year citations do not outvote brackets', () => {
  it.each(SHAPES)('%s', (_n, ay) => {
    const t = paper(40, ay, unnumberedRefs(40));
    expect(detectCitationStyle(t).paradigm).toBe('numeric');
  });
  it.each([
    ['surname particles', ['As shown (Van Bavel, 2020) before.', 'Also seen (De Neys, 2012) here.', 'And again (Van Lange, 2015).']],
    ['a capitalised lead-in', ['As shown (See Lee, 2001) before.', 'Also seen (Cf. Kim 2003) here.', 'And again (See Park, 2005).']],
  ])('control: three real author-year citations with %s keep the old reading', (_n, ay) => {
    const t = paper(40, ay as string[], unnumberedRefs(40));
    expect(detectCitationStyle(t).paradigm).toBe('author-year');
  });
});

describe('controls keep the author-year reading', () => {
  it('an APA paper with a few brackets', () => {
    const ay = NAMES.map((n, i) => `This was shown before (${n}, ${1990 + i}).`);
    const t = paper(3, ay, apaRefs(20));
    expect(detectCitationStyle(t).paradigm).toBe('author-year');
  });
  it('a ratio under eight to one', () => {
    const t = paper(31, TITLES, numberedRefs(31));
    expect(detectCitationStyle(t).paradigm).toBe('author-year');
  });
  it('no numbered list', () => {
    const t = paper(40, TITLES, apaRefs(40));
    expect(detectCitationStyle(t).paradigm).toBe('author-year');
  });
});
