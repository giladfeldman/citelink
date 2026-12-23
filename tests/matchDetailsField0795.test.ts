/**
 * MatchResult.matchDetails is read by consumers (a UI shows the author and year scores), yet no
 * test checked the field itself. Each matching path that sets it is checked here: an exact
 * author-year match, a year mismatch, a wrong author, an et-al citation against a two-author
 * reference (typeValidation false), and a numeric match.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectNumericCitations } from '../src/numericCitationDetector.js';
import { parseReferences } from '../src/referenceParser.js';
import { matchCitationsToReferences, matchCitationToReferences } from '../src/citationMatcher.js';

const REFS = parseReferences(
  'References\n' +
    'Smith, J. (2004). A study of effects. Journal of Things, 1, 1-10.\n' +
    'Brown, A., & Green, B. (2010). Two authors wrote this. Journal of Things, 2, 11-20.\n',
);

function only(text: string) {
  const cites = detectCitations(text);
  expect(cites).toHaveLength(1);
  return cites[0];
}

describe('MatchResult.matchDetails', () => {
  it('the references parse as expected (precondition)', () => {
    expect(REFS.map((r) => `${r.firstAuthorLastName}|${r.year}`)).toEqual(['Smith|2004', 'Brown|2010']);
  });

  it('an exact author-year match scores 1 on author and year', () => {
    const [m] = matchCitationsToReferences([only('As shown before (Smith, 2004), effects hold.')], REFS);
    expect(m.status).toBe('matched');
    expect(m.reference?.firstAuthorLastName).toBe('Smith');
    expect(m.matchDetails).toEqual({ authorScore: 1, yearScore: 1, typeValidation: true, exactAgreement: true });
  });

  it('a year one off keeps authorScore 1 and lowers yearScore below 1', () => {
    const r = matchCitationToReferences(only('As shown before (Smith, 2005), effects hold.'), REFS);
    const smith = r.find((x) => x.reference?.firstAuthorLastName === 'Smith');
    expect(smith?.matchDetails?.authorScore).toBe(1);
    expect(smith?.matchDetails?.yearScore).toBeGreaterThan(0);
    expect(smith?.matchDetails?.yearScore).toBeLessThan(1);
  });

  it('a wrong author with the right year scores authorScore below 1 and yearScore 1', () => {
    const r = matchCitationToReferences(only('As shown before (Smyth, 2004), effects hold.'), REFS);
    const smith = r.find((x) => x.reference?.firstAuthorLastName === 'Smith');
    expect(smith).toBeDefined();
    expect(smith?.matchDetails?.yearScore).toBe(1);
    expect(smith?.matchDetails?.authorScore).toBeGreaterThan(0);
    expect(smith?.matchDetails?.authorScore).toBeLessThan(1);
  });

  it('an et-al citation against a two-author reference has typeValidation false', () => {
    const r = matchCitationToReferences(only('As shown before (Brown et al., 2010), effects hold.'), REFS);
    const brown = r.find((x) => x.reference?.firstAuthorLastName === 'Brown');
    expect(brown?.matchDetails?.typeValidation).toBe(false);
    expect(brown?.matchDetails?.yearScore).toBe(1);
  });

  it('a numeric match carries the fixed numeric details', () => {
    const refs = parseReferences(
      'References\n1. Smith J. A study of effects. J Things. 2004;1:1-10.\n2. Brown A, Green B. Two authors wrote this. J Things. 2010;2:11-20.\n',
      'vancouver',
    );
    expect(refs.map((r) => r.firstAuthorLastName)).toEqual(['Smith', 'Brown']);
    const cites = detectNumericCitations('Effects hold [2] in this sample.');
    expect(cites).toHaveLength(1);
    const res = matchCitationsToReferences(cites, refs, 'vancouver');
    expect(res).toHaveLength(1);
    expect(res[0].reference?.firstAuthorLastName).toBe('Brown');
    expect(res[0].matchMethod).toBe('numeric_position');
    expect(res[0].matchDetails).toEqual({ authorScore: 1, yearScore: 1, typeValidation: true });
  });
});
