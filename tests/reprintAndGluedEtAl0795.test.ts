/**
 * Reprint years and glued "et al.", 0.7.95 (d-98f418).
 *
 * Mechanism: a member of a ';' list was read differently from the same text in its own
 * parenthesis, and the two readers differed: a reprint year "1903/1996" was keyed on the original
 * year by the APA reader alone (a year no reference is listed under) and lost as a member;
 * "Schwartzetal.,1997" was read by the APA reader alone and lost as a member; "Smith,et al." was
 * lost by the Harvard reader; "(Vetal, 2001)" was read by the APA reader as "V et al.".
 * Class members: a reprint year alone, without a comma, as a member, with a page, narrative,
 * narrative with a page, in a year list, in brackets; glued "etal." alone, as a member,
 * narrative; "et al." after a comma with no space, alone and as a member. Controls: a surname
 * ending in "etal", a slash year in prose, and a reprint keyed on the year its reference is
 * listed under (the matcher finds "(Riegl, 1996)" and not "(Riegl, 1903)").
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';
import { parseReferences } from '../src/referenceParser.js';
import { matchCitationsToReferences } from '../src/citationMatcher.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const read = (detect: (t: string) => any[], t: string) =>
  detect(t).map((c) => `${c.raw}|${c.authors.map((a: any) => a.normalized).join(',')}|${c.year}`);

const CASES: Array<[string, string, string[]]> = [
  ['a reprint year alone', '(Riegl, 1903/1996)', ['(Riegl, 1903/1996)|riegl|1996']],
  ['a reprint year without a comma', 'x (Riegl 1903/1996) y', ['(Riegl 1903/1996)|riegl|1996']],
  ['a reprint year as a member', '(Lee, 2001; Riegl, 1903/1996)', ['Lee, 2001|lee|2001', 'Riegl, 1903/1996|riegl|1996']],
  ['a reprint member with a page', '(Lee, 2001; Freud, 1900/1953, p. 4)', ['Lee, 2001|lee|2001', 'Freud, 1900/1953|freud|1953']],
  ['a narrative reprint year', 'Riegl (1903/1996) said', ['Riegl (1903/1996)|riegl|1996']],
  ['a narrative reprint year with a page', 'Riegl (1903/1996, p. 5) said', ['Riegl (1903/1996, p. 5)|riegl|1996']],
  ['a year list of reprints', 'Freud (1900/1953, 1915/1957) x', ['Freud (1900/1953, 1915/1957)|freud|1953', 'Freud (1900/1953, 1915/1957)|freud|1957']],
  ['a reprint year in brackets', 'x (industrial (unintentional [Riegl, 1903/1996]) heritage) y', ['[Riegl, 1903/1996]|riegl|1996']],
  ['glued etal. alone', '(Schwartzetal.,1997)', ['(Schwartzetal.,1997)|schwartz,et al|1997']],
  ['glued etal. as a member', '(Lee, 2001; Schwartzetal.,1997)', ['Lee, 2001|lee|2001', 'Schwartzetal.,1997|schwartz,et al|1997']],
  ['glued etal. narrative', 'Schwartzetal. (1997) said', ['Schwartzetal. (1997)|schwartz,et al|1997']],
  ['et al. after a comma with no space', '(Smith,et al., 2001)', ['(Smith,et al., 2001)|smith,et al|2001']],
  ['et al. after a comma with no space, as a member', '(Lee, 2001; Smith,et al., 2003)', ['Lee, 2001|lee|2001', 'Smith,et al., 2003|smith,et al|2003']],
  ['control: a surname ending in etal', '(Vetal, 2001)', ['(Vetal, 2001)|vetal|2001']],
  ['control: a slash year in prose', 'in 1990/1991 (Lee, 2001) x', ['(Lee, 2001)|lee|2001']],
];

describe('a reprint year and a glued et al. read the same alone, as a member, and in both readers', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, text, want] of CASES) {
      it(`${d}: ${name}`, () => expect(read(detect, text)).toEqual(want));
    }
  }
});

describe('a reprint is keyed on the year its reference is listed under', () => {
  const refs = parseReferences(
    'References\n\nRiegl, A. (1996). The modern cult of monuments. In N. Price (Ed.), Historical issues (pp. 69-83). Getty. (Original work published 1903)\n',
    'apa',
  );
  it('the reference is listed under 1996', () => expect(refs.map((r) => r.year)).toEqual(['1996']));
  for (const [d, detect] of Object.entries(DETECTORS)) {
    it(`${d}: (Riegl, 1903/1996) matches it`, () => {
      const m = matchCitationsToReferences(detect('(Riegl, 1903/1996)'), refs, 'apa');
      expect(m.map((x: any) => x.status)).toEqual(['matched']);
    });
  }
});
