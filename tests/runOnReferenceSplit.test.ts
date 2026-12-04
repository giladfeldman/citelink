/**
 * Regression: MULTIPLE complete APA references concatenated onto one line (no
 * separating newline) must each be parsed as a distinct reference.
 *
 * Found 2026-06-07 on PDF-to-text output: the extractor joined reference entries,
 * including across a DOI with no trailing period ("...75.6.1586 Delacroix, A. M., ..."),
 * so one line held four references. splitIntoReferences' step-1c inline splitter skips
 * blocks that are mostly newline-separated, so only the first entry was parsed and the
 * three that followed were swallowed; every in-text citation of them went unmatched.
 *
 * The references below are INVENTED (synthetic names, titles and journals; DOIs use the
 * 10.5555 test prefix) but keep the exact shape of the failing text: two physical lines,
 * a line break inside an author list, a DOI broken after the registrant ("10.5555/ S01..."),
 * a spaced issue "75 (6)", and "https:// doi.org" with an injected space.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences, splitConcatenatedApaReferences } from '../src/referenceParser.js';

// Run-on block (two physical lines, joined with no separators between entries).
const RUN_ON = `References
Okafor, L. N., Brandt, H., Imai, S. T., & Ruiz, P. E. (2008). Tracing the path of trust in sibling relationships. Journal of Family Inquiry, 94(2), 307-319. Delacroix, A. M., Weber, T., & Hollis, R. J. (2013). Cognitive maps for revenge and repair. Review of Behavioral Theory, 36(1), 1-15. https://doi.org/10.5555/ S0140525X11002160 Delacroix, A. M., Fenwick, C. D., Sato, J. K., Orlov, E. L.,
Grant, S. W., & Lindqvist, T. L. (1998). Interpersonal repair in close ties: II. Theoretical Elaboration and Measurement. Journal of Family Inquiry, 75 (6), 1586-1603. https://doi.org/10.5555/0022-3514.75.6.1586 Delacroix, A. M., Orlov, E. L., & Fenwick, C. D. (1997). Interpersonal repair in close ties. Journal of Family Inquiry, 73(2), 321-336. https:// doi.org/10.5555/0022-3514.73.2.321`;

describe('run-on reference splitting (concatenated APA entries)', () => {
  it('parses Okafor 2008 + Delacroix 2013/1998/1997 as four distinct references', () => {
    const refs = parseReferences(RUN_ON, 'apa');
    const byAuthorYear = (last: string, year: string) =>
      refs.find(
        r => r.authors[0]?.lastName?.toLowerCase() === last.toLowerCase() && r.year === year
      );

    // The swallowed entries must be recovered.
    expect(byAuthorYear('Delacroix', '1997')).toBeTruthy();
    expect(byAuthorYear('Delacroix', '1998')).toBeTruthy();
    expect(byAuthorYear('Delacroix', '2013')).toBeTruthy();
    // And the leading entry that previously absorbed them all.
    expect(byAuthorYear('Okafor', '2008')).toBeTruthy();

    // At least 3 Delacroix references from this block (before the fix: 0).
    const count = refs.filter(r => r.authors[0]?.lastName === 'Delacroix').length;
    expect(count).toBeGreaterThanOrEqual(3);
  });

  it('splitConcatenatedApaReferences splits a run-on block but leaves clean refs intact', () => {
    const block =
      'Okafor, L. N., Brandt, H., Imai, S. T., & Ruiz, P. E. (2008). Tracing the path of trust in sibling relationships. Journal of Family Inquiry, 94(2), 307-319. Delacroix, A. M., Weber, T., & Hollis, R. J. (2013). Cognitive maps for revenge and repair. Review of Behavioral Theory, 36(1), 1-15.';
    expect(splitConcatenatedApaReferences(block).length).toBe(2);

    // A single, already-clean reference must NOT be split.
    const clean =
      'Fairbanks, C. O., Moreau, P. E., & Riegel, J. J. (2012). Effect size estimates: Current use, calculations, and interpretation. Journal of Applied Measurement: General, 141, 2-18.';
    expect(splitConcatenatedApaReferences(clean)).toEqual([clean]);

    // A reference whose annotation mentions another author+year mid-sentence must
    // NOT be split (the preceding-char + author-list guards protect this).
    const annotated =
      'Smith, J. A. (2020). A careful reply to the earlier work, building on Jones, K. (2019). Journal of Testing, 5, 1-10.';
    expect(splitConcatenatedApaReferences(annotated)).toEqual([annotated]);
  });
});
