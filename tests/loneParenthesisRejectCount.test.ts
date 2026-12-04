/**
 * R2 (review of 0.7.93, 2026-12-04): a lone parenthesis "(Label: text)" is now a candidate of the
 * multi-citation loop and is dropped unless a person citation follows the label. That drop must be
 * counted by reason, like every other reject. All text here is synthetic.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations, type AuthorYearRejectCounts } from '../src/citationDetector.js';

describe('lone labelled parenthesis reject count', () => {
  it('counts a label that is not followed by a person citation', () => {
    const rejects: AuthorYearRejectCounts = {};
    const found = detectCitations('The step is described elsewhere (Note: see the appendix for the setup).', rejects);
    expect(found).toHaveLength(0);
    expect(rejects['lone-parenthesis:label-not-person']).toBe(1);
  });
  it('does not count a label followed by a person citation, which is kept', () => {
    const rejects: AuthorYearRejectCounts = {};
    const found = detectCitations('The tool was used (MAPLE: Lee, 2001) here.', rejects);
    expect(found.length).toBeGreaterThan(0);
    expect(rejects['lone-parenthesis:label-not-person']).toBeUndefined();
  });
});
