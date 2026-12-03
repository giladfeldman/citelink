/**
 * d-cba02b / d-d6d94d: author lists. Mechanism: the author reader assumes one name order and one
 * separator per style, so a list that mixes "Surname, I." with "I. Surname" (economics journals),
 * writes the year after a trailing comma (Elsevier "Surname, I., 2015."), names an organisation
 * that contains "and", or writes a two-word Vancouver surname, is cut or mis-keyed. One test per
 * member. All entries are invented.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';
import type { CitationStyleType } from '../src/types.js';

function refsOf(section: string, style: CitationStyleType) {
  return parseReferences(`Body text.\n\nReferences\n\n${section}\n`, style);
}
function one(entry: string, style: CitationStyleType) {
  const refs = refsOf(entry, style);
  expect(refs).toHaveLength(1);
  return refs[0];
}
const names = (r: { allAuthorLastNames: string[] }) => r.allAuthorLastNames;

describe('mixed name order (economics journals)', () => {
  it('first author inverted, co-authors with initials first', () => {
    const r = one('Acker, D., S. Johns, and J. A. Robson (2001). The colonial origins of growth. American Economic Review 91(5), 1369–1401.', 'harvard');
    expect(names(r)).toEqual(['Acker', 'Johns', 'Robson']);
  });
  it('first author inverted, co-authors with full given names first', () => {
    const r = one('Angler, Joshua D., Guido W. Imber, and Donald B. Rubbin (1996). Identification of causal effects. Journal of the American Statistical Association 91, 444–455.', 'apa');
    expect(names(r)).toEqual(['Angler', 'Imber', 'Rubbin']);
  });
});

describe('Elsevier: year after a trailing comma', () => {
  it('two authors, one with a full given name', () => {
    const r = one('Camer, A., Miller, Douglas, 2015. A practitioner guide to robust inference. J. Hum. Resour. 50, 317–372.', 'harvard');
    expect(names(r)).toEqual(['Camer', 'Miller']);
  });
  it('three authors all with initials keeps the last one', () => {
    const r = one('Abad, A., Diamant, A., Hainmuel, J., 2010. Synthetic control methods. J. Am. Stat. Assoc. 105, 493–505.', 'harvard');
    expect(names(r)).toEqual(['Abad', 'Diamant', 'Hainmuel']);
  });
  it('the locator "Journal vol, pages." with no year after it', () => {
    const r = one('Camer, A., Miller, Douglas, 2015. A practitioner guide to robust inference. J. Hum. Resour. 50, 317–372.', 'harvard');
    expect([r.volume, r.pages]).toEqual(['50', '317–372']);
    expect(r.source).toBe('J. Hum. Resour.');
  });
});

describe('an organisation whose name contains "and"', () => {
  it('APA', () => {
    const r = one('Centers for Disease Control and Prevention. (2020). Guidance for schools. https://www.cdc.gov/x', 'apa');
    expect(names(r)).toEqual(['Centers for Disease Control and Prevention']);
    expect(r.isGroupAuthor).toBe(true);
  });
  it('Vancouver', () => {
    const r = one('1. American Society of Anesthesiologists Task Force on Sedation and Analgesia by Non-Anesthesiologists. Practice guidelines for sedation. Anesthesiology. 2002;96(4):1004–17.', 'vancouver');
    expect(names(r)).toEqual(['American Society of Anesthesiologists Task Force on Sedation and Analgesia by Non-Anesthesiologists']);
  });
  it('two people joined by "and" in Vancouver still give two authors', () => {
    const r = one('1. Pomme F and Gauche C. Modelling ecosystems. Ecol Model. 2019;3:1–9.', 'vancouver');
    expect(names(r)).toEqual(['Pomme', 'Gauche']);
  });
});

describe('an organisation printed with a spaced final period', () => {
  it('"R Core Team ." keys as "R Core Team"', () => {
    const r = one('R Core Team . (2021). R: A language and environment for statistical computing. R Foundation.', 'apa');
    expect(r.firstAuthorLastName).toBe('R Core Team');
  });
});

describe('Vancouver surnames of two words', () => {
  it('a capitalised particle, a double surname, and lower-case particles', () => {
    const r = one('1. De Ferra GV, Escoba Galvis ML, del Campo AB, de Groote AE. Wnt signalling in disease. Brain Res. 2014;12:1–9.', 'vancouver');
    expect(names(r)).toEqual(['De Ferra', 'Escoba Galvis', 'del Campo', 'de Groote']);
  });
});

describe('a Vancouver author list inside a Nature-styled paper', () => {
  it('"Zhang J, et al." keys as Zhang, no trailing comma', () => {
    const r = one('1. Zhan J, et al. A reader protein suppresses steatosis. Hepatology 72, 1–9 (2020).', 'nature');
    expect(r.firstAuthorLastName).toBe('Zhan');
  });
});

describe('a surname hyphen at a line break', () => {
  it('"Kordes-" + newline + "de Vaal" keeps the hyphen', () => {
    const refs = refsOf('Kordes-\nde Vaal, J. H. (1996). Intention and the omission bias. Acta Psychologica, 93, 161–172.\nSmith, J. (2001). Another title here. Journal of Things, 2, 1–9.', 'apa');
    expect(refs[0].firstAuthorLastName).toBe('Kordes-de Vaal');
  });
  it('a capitalised continuation keeps the hyphen', () => {
    const refs = refsOf('Smith-\nJones, A. (1999). A title here. Journal of Things, 2, 1–9.\nSmith, J. (2001). Another title here. Journal of Things, 2, 1–9.', 'apa');
    expect(refs[0].firstAuthorLastName).toBe('Smith-Jones');
  });
  it('a word broken across lines is still joined', () => {
    const refs = refsOf('Smith, A. (1999). Educa-\ntional outcomes. Journal of Things, 2, 1–9.\nJones, J. (2001). Another title here. Journal of Things, 2, 1–9.', 'apa');
    expect(refs[0].title).toBe('Educational outcomes.');
  });
});
