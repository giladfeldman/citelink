/**
 * 0.7.92 review (extractor rule R2: every reject path is counted). The organisation-with-"and"
 * reader refuses a candidate whose name cannot be an organisation ("Social Service Smith and
 * Jones", a reference-list line "… and Prevention. (2020)"); each refused candidate is counted
 * under `org-and:refused`. All names are invented or generic.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations, type AuthorYearRejectCounts } from '../src/citationDetector.js';

const counted = (t: string) => {
  const r: AuthorYearRejectCounts = {};
  detectCitations(t, r);
  return r['org-and:refused'];
};

describe('a refused organisation-with-"and" candidate is counted', () => {
  it('parenthetical: a noun with no function word before "and"', () => {
    expect(counted('It holds (Social Service Smith and Jones, 2020) here.')).toBeGreaterThanOrEqual(1);
  });
  it('narrative: a reference-list line ending in a full stop', () => {
    expect(counted('Text.\n\nCenters for Disease Control and Prevention. (2020). Guidance for schools.')).toBeGreaterThanOrEqual(1);
  });
  it('CONTROL an accepted organisation citation is not counted', () => {
    expect(counted('It holds (Centers for Disease Control and Prevention, 2020) here.')).toBeUndefined();
  });
});
