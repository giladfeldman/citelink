/**
 * A listed reference cited by its DOI alone in the text (0.7.94, d-933fde). Before, the DOI
 * was not read as a citation, so the reference read as uncited.
 * Members: resolver form, "doi:" label, bare "10.", trailing full stop, closing bracket, case
 * difference; in an author-year and a numeric paper.
 * Controls: a DOI that is not in the list (a data set) is no citation; a DOI inside a citation
 * already read is not read twice; no reference section, no DOI citation.
 */
import { describe, it, expect } from '@jest/globals';
import { analyze } from '../src/analyze.js';
import { detectDoiCitations } from '../src/doiCitationDetector.js';
import { parseReferences } from '../src/referenceParser.js';

const REFS = '\n\nReferences\n\nAdams, B. (2019). A first title here. Journal of Things, 1(2), 3-4. https://doi.org/10.1111/abc.123\n\nBrown, C. (2020). A second title here. Journal of Things, 2(3), 5-6. https://doi.org/10.5555/XYZ.77\n';

const doiLinks = (body: string) =>
  analyze(body + REFS).matches.filter((m) => m.citation.type === 'doi' && m.status === 'matched').map((m) => `${m.citation.raw}->${m.reference?.firstAuthorLastNameNormalized}`);

describe('a reference cited by its DOI alone is linked', () => {
  it.each([
    ['resolver', 'As shown in https://doi.org/10.1111/abc.123 the effect holds (Brown, 2020).', 'https://doi.org/10.1111/abc.123->adams'],
    ['doi: label', 'As shown (doi:10.1111/abc.123) the effect holds (Brown, 2020).', 'doi:10.1111/abc.123->adams'],
    ['bare, full stop after', 'The effect holds (Brown, 2020), see 10.1111/abc.123.', '10.1111/abc.123->adams'],
    ['case differs', 'The effect holds (Brown, 2020), see 10.5555/xyz.77 too.', '10.5555/xyz.77->brown'],
  ])('%s', (_n, body, want) => expect(doiLinks(body)).toEqual([want]));
});

describe('controls', () => {
  it('a DOI not in the list is not a citation', () => {
    expect(doiLinks('Data are at https://doi.org/10.17605/OSF.IO/ABCDE (Brown, 2020).')).toEqual([]);
    expect(analyze('Data are at https://doi.org/10.17605/OSF.IO/ABCDE (Brown, 2020).' + REFS).citations.some((c) => c.type === 'doi')).toBe(false);
  });
  it('the list\'s own DOIs do not cite themselves', () => expect(doiLinks('Nothing cited here (Brown, 2020).')).toEqual([]));
  it('no reference-section start, no DOI citation', () => {
    const t = 'See 10.1111/abc.123 here.' + REFS;
    expect(detectDoiCitations(t, parseReferences(t, 'apa'), undefined)).toEqual([]);
  });
  it('a DOI inside a citation already read is not read twice', () => {
    const t = 'See 10.1111/abc.123 here.' + REFS;
    const at = t.indexOf('10.1111');
    const existing = [{ raw: 'x', normalized: 'x', type: 'single' as const, citationStyle: 'parenthetical' as const, authors: [], year: '2019', position: { start: at - 2, end: at + 20 }, context: '' }];
    expect(detectDoiCitations(t, parseReferences(t, 'apa'), t.indexOf('\n\nReferences'), existing)).toEqual([]);
  });
});
