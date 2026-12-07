/**
 * A lead author written "Surname INITIALS et al." opens a new entry (0.7.96).
 *
 * Mechanism: the entry-start shape accepted "Muir WM," and "Muir WM." but not "Muir WM et al.",
 * so in a list printed as one run of text ("… (doi:10.7717/peerj.473) Muir WM et al. 2008 …") the
 * entry stayed inside the one before it and every later positional match moved by one.
 * Grid: the end of the entry before (bracketed DOI, page range, web address) × the lead-author form.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const FIRST = 'Paxton H, Tickle PG. 2014 Anatomical traits of broiler chickens. PeerJ 2, e473.';
const ENDINGS: [string, string][] = [
  ['bracketed DOI', `${FIRST} (doi:10.7717/peerj.473)`],
  ['page range', 'Paxton H, Tickle PG. 2014 Anatomical traits of broiler chickens. PeerJ 2, 473-480.'],
  ['web address', `${FIRST} See https://example.org/peerj/473`],
];
const OPENERS: [string, string][] = [
  ['two initials', 'Muir'],
  ['one initial', 'Muir'],
  ['hyphenated surname', 'Muir-Smith'],
];
const INITIALS: Record<string, string> = { 'two initials': 'WM', 'one initial': 'W', 'hyphenated surname': 'WM' };

describe('a lead author with "et al." opens an entry', () => {
  for (const [endName, ending] of ENDINGS) {
    for (const [openName, surname] of OPENERS) {
      it(`${endName} then ${openName}`, () => {
        const text = `References\n${ending} ${surname} ${INITIALS[openName]} et al. 2008 Genome-wide assessment of worldwide chicken SNP genetic diversity indicates significant absence of rare alleles in commercial breeds. Proc. Natl Acad. Sci. USA 105, 17312-17317.\n`;
        const refs = parseReferences(text, 'vancouver');
        expect(refs.map((r) => [r.firstAuthorLastName, r.year])).toEqual([['Paxton', '2014'], [surname, '2008']]);
      });
    }
  }
});

describe('two Vancouver names open an entry when the year comes after the journal', () => {
  const OPEN: [string, string][] = [
    ['three authors', 'Grolnick WS, Ryan RM, Deci EL.'],
    ['two authors', 'Grolnick WS, Ryan RM.'],
    ['one-letter initials', 'Grolnick W, Ryan R, Deci E.'],
  ];
  const END: [string, string][] = [
    ['page range', 'Gerke S, Minssen T, Cohen G. Artificial intelligence in healthcare. Academic Press; 2020. 295-336.'],
    ['article number', 'Gerke S, Minssen T, Cohen G. Artificial intelligence in healthcare. PeerJ. 2020; 8 e336.'],
  ];
  for (const [endName, ending] of END) {
    for (const [openName, names] of OPEN) {
      it(`${endName} then ${openName}`, () => {
        const text = `References
${ending} ${names} Inner resources for school achievement: Motivational mediators of children's perceptions of their parents. Journal of Educational Psychology. 1991; 83 (4) 508-517.
`;
        const refs = parseReferences(text, 'vancouver');
        expect(refs.map((r) => [r.firstAuthorLastName, r.year])).toEqual([['Gerke', '2020'], ['Grolnick', '1991']]);
      });
    }
  }
});
