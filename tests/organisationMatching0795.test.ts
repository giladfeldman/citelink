/**
 * Matching a citation keyed on a whole organisation name (0.7.95). Before 0.7.95 these citations
 * were keyed on the name's last word and matched as a single surname; keyed on the whole name
 * they go through the organisation matcher, which lost two kinds of evidence the surname
 * matcher had (release corpus comparison, 2026-12-06):
 * - a reference whose organisation name carries punctuation ("Psychiatric Association, A.",
 *   where "American" was read as an initial) shared one word instead of two;
 * - a reference whose author was misread ("Republicans, Democrats … Pew Research Center") was
 *   found through the name's last word among the entry's words. That evidence is not kept: the
 *   name in an entry's publisher or title slot is no sign of authorship (see the tests below).
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { parseReferences } from '../src/referenceParser.js';
import { matchCitationsToReferences } from '../src/citationMatcher.js';

function matchOne(body: string, refs: string): { status: string; first?: string } {
  const cites = detectCitations(body);
  expect(cites).toHaveLength(1);
  expect(cites[0].authors[0].isOrganization).toBe(true);
  const [m] = matchCitationsToReferences(cites, parseReferences(`References\n${refs}\n`, 'apa'));
  return { status: m.status, first: m.reference?.firstAuthorLastName };
}

describe('organisation citations match their reference', () => {
  it('punctuation in the reference name is no part of a word', () => {
    const r = matchOne(
      'Symptoms follow the American Psychiatric Association (1994) criteria.',
      'American Psychiatric Association, A. (1994). Diagnostic and statistical manual of mental disorders (4th ed.). Washington, DC: Author.\n' +
        'Smith, J. (1994). Another work. Journal of Things, 1, 1-10.',
    );
    expect(r.status).toBe('matched');
    expect(r.first).toMatch(/Psychiatric Association/);
  });

  it('the name as publisher or in a title of another entry is no match', () => {
    for (const ref of [
      'Paunesku, D., Walton, G. M., & Romero, C. (2015). Mind-set interventions are a scalable treatment. Pew Research Center. https://example.org/r',
      'Volk, J. E. (2015). No new infections. Report for the World Health Organization. Geneva.',
    ]) {
      const org = ref.startsWith('Paunesku') ? 'Pew Research Center' : 'World Health Organization';
      const r = matchOne(`Rates grew, as ${org} (2015) reports.`, `${ref}\nJones, K. (2015). Unrelated work. Journal of Things, 3, 21-30.`);
      expect(r.status).not.toBe('matched');
      expect(r.status).not.toBe('suggested');
    }
  });

  // Known limit: an entry whose organisation author was misread as a title ("Republicans,
  // Democrats move … (2020). Pew Research Center.") is not found; the name there is
  // indistinguishable from a publisher (README "Known limits").
  it('known limit: an organisation author misread as a title is not found', () => {
    const r = matchOne(
      'Polarisation grew, as Pew Research Center (2020) reports.',
      'Republicans, Democrats move even further apart in coronavirus concerns. (2020). Pew Research Center. https://example.org/report\n' +
        'Jones, K. (2020). Unrelated work. Journal of Things, 3, 21-30.',
    );
    expect(r.status).toBe('no_match');
  });

  it('a different organisation of the same year is no match', () => {
    const r = matchOne(
      'Polarisation grew, as Pew Research Center (2020) reports.',
      'Jones, K. (2020). Unrelated work on the Gallup Organization. Journal of Things, 3, 21-30.',
    );
    expect(r.status).not.toBe('matched');
  });
});
