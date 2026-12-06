/**
 * Citations given only as a DOI: joined DOIs and a DOI two references share, 0.7.95 (d-c088d5).
 *
 * Mechanism: a body DOI was read up to the next space, so two DOIs joined by a comma or semicolon
 * were read as one DOI that no reference has, and both citations were lost; and when two listed
 * references carried the same DOI, the match showed only one of them.
 * Class members: "10.x/a,10.x/b", "10.x/a, 10.x/b", "10.x/a;10.x/b", "doi:10.x/a; doi:10.x/b",
 * "https://doi.org/10.x/a,https://doi.org/10.x/b"; a DOI shared by two references (the two forms
 * with a space after the separator were already read and stay as guards). Controls: a DOI
 * with ";" inside it ("...3.0.CO;2-P"), a DOI at a sentence end, a DOI in brackets, a DOI that is
 * not in the list.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';
import { detectDoiCitations } from '../src/doiCitationDetector.js';
import { matchCitationsToReferences } from '../src/citationMatcher.js';

const REFS =
  'References\n\n' +
  'Lee, A. (2001). First study. Journal of X, 3, 1-9. https://doi.org/10.1111/aaa.01\n\n' +
  'Kim, B. (2002). Second study. Journal of Y, 4, 1-9. https://doi.org/10.1111/bbb.02\n\n' +
  'Capitanio, J. P. (1999). Personality dimensions. American Journal of Primatology, 47, 299-320. https://doi.org/10.1002/(SICI)1098-2345(1999)47:4<299::AID-AJP3>3.0.CO;2-P\n';

function read(body: string, refsText = REFS) {
  const text = `${body}\n\n${refsText}`;
  const refs = parseReferences(text, 'apa');
  return { cites: detectDoiCitations(text, refs, text.indexOf('References')), refs };
}

describe('DOIs joined by a comma or semicolon are read one by one', () => {
  for (const body of [
    'As shown 10.1111/aaa.01,10.1111/bbb.02 here.',
    'As shown 10.1111/aaa.01, 10.1111/bbb.02 here.',
    'As shown 10.1111/aaa.01;10.1111/bbb.02 here.',
    'As shown doi:10.1111/aaa.01; doi:10.1111/bbb.02 here.',
    'As shown https://doi.org/10.1111/aaa.01,https://doi.org/10.1111/bbb.02 here.',
  ]) {
    it(body, () => expect(read(body).cites.map((c) => c.doi)).toEqual(['10.1111/aaa.01', '10.1111/bbb.02']));
  }
});

describe('a DOI two references share keeps both', () => {
  const shared =
    'References\n\n' +
    'Lee, A. (2001). A chapter. In B. Kim (Ed.), The book (pp. 1-9). Press. https://doi.org/10.1111/ccc.03\n\n' +
    'Kim, B. (Ed.). (2001). The book. Press. https://doi.org/10.1111/ccc.03\n';
  it('the match lists the second reference as an alternative', () => {
    const { cites, refs } = read('As shown in 10.1111/ccc.03 here.', shared);
    const [m] = matchCitationsToReferences(cites, refs, 'apa');
    expect([m.status, m.reference?.firstAuthorLastName, m.alternativeMatches?.map((a) => a.reference.firstAuthorLastName)])
      .toEqual(['matched', 'Lee', ['Kim']]);
  });
});

describe('controls', () => {
  it('a DOI with a semicolon inside it', () => {
    expect(read('See 10.1002/(SICI)1098-2345(1999)47:4<299::AID-AJP3>3.0.CO;2-P for details.').cites.map((c) => c.doi)).toEqual([]);
    expect(read('See doi:10.1002/(SICI)1098-2345(1999)47:4 here.').cites).toEqual([]);
  });
  it('a DOI at a sentence end and in brackets', () => {
    expect(read('As shown in 10.1111/aaa.01. Then (10.1111/bbb.02) too.').cites.map((c) => c.doi)).toEqual(['10.1111/aaa.01', '10.1111/bbb.02']);
  });
  it('a DOI that is not in the list', () => {
    expect(read('Data at 10.5281/zenodo.123, and 10.1111/aaa.01.').cites.map((c) => c.doi)).toEqual(['10.1111/aaa.01']);
  });
  it('one DOI matches one reference with no alternatives', () => {
    const { cites, refs } = read('As shown 10.1111/aaa.01 here.');
    const [m] = matchCitationsToReferences(cites, refs, 'apa');
    expect([m.status, m.reference?.firstAuthorLastName, m.alternativeMatches]).toEqual(['matched', 'Lee', undefined]);
  });
});
