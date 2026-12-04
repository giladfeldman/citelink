/**
 * Regression: a reference whose trailing field is a URL / DOI must not swallow the
 * NEXT reference when they are concatenated without a clean separator.
 *
 * Found 2026-06-08 on PDF-to-text output. Modern APA reference lists end most entries
 * with a URL/DOI, and the extractor emits it verbatim WITHOUT a trailing period (often
 * with injected spaces: "package=RoBMA", ".../osf.io/75bqn", ".../osf.io/tkm pc"). So
 * the character before the next reference is a LETTER. splitConcatenatedApaReferences
 * only split a concatenation when the previous reference ended in ')' '.' or a digit
 * (`(?<=[).\d])`), so a URL-terminated reference swallowed the following entry whole:
 *
 *   "…package=RoBMA Horák, V., Lund, M., Quist… (2022)…"     <- 3 distinct
 *   "…osf.io/75bqn  Horák, V., Lund, M., Sandor…  (2022)…"       "Horák … (2022)"
 *   "…osf.io/tkmpc  Horák, V., Lund, M., Varga…   (2022)…"       refs were lost
 *   "…OSF.IO/A2TGB  MacAllister, C. R., Shen…     (2018)…"    <- MacAllister lost
 *
 * Fix: accept a split when the reference being closed ENDS with a URL/DOI (anchored at
 * the boundary, allowing space-broken URL tokens), provided the whitespace is not
 * inside an author list (',' '&' / 'and' / initial).
 *
 * Guard (same fix): a long multi-author entry whose start could not be split off must
 * NOT be FRAGMENTED at an interior particle surname ("van't Hoek") just because an
 * earlier reference carried a URL: the URL must be LOCAL to the boundary, not merely
 * present somewhere in the accumulated text.
 *
 * The references are INVENTED (synthetic names and titles; DOIs use the 10.5555 test
 * prefix) with the failing shape kept: URL tails that end in a LETTER, one
 * URL-concatenated run of same-first-author entries, and newline-separated entries
 * after it.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences, splitConcatenatedApaReferences } from '../src/referenceParser.js';

const SECTION = `References

Abbott, J., & Greer, J. (1996). Limits of sensitivity to quantity in valuing shared goods. Journal of Applied Judgment, 2(2), 107-125. https://doi.org/10.5555/1076-898x.2.2.107 Horák, V., & Lund, M. (2020). RoBMA: An R package for robust Bayesian meta-analyses. R package version 2.1.1. https://CRAN.R-project.org/package=RoBMA Horák, V., Lund, M., Quist, D. S., & Wendt, E.-J. (2022). Adjusting for selective reporting in open software. Advances in Research Practice. https://doi.org/10.5555/osf.io/75bqn Horák, V., Lund, M., Sandor, D., Stavros, T. D., Szabo, M., & Wendt, E.-J. (2022). Pooled Analyses Often Overstate the Evidence for and Size of Effects. https://doi.org/10.5555/osf.io/tkmpc Horák, V., Lund, M., Wendt, E.-J., Varga, H., & Stavros, T. D. (2022). Robust Bayesian pooling: Model-averaging across complementary bias adjustment methods. Synthesis Methods Review. https://doi.org/10.5555/jrsm.1594
Quell, C. K., Zhao, J., Lin, Z. Y., & Xie, F. (2013). Unit asking: A method to raise donations and beyond. Psychological Inquiry Letters, 24(9), 1801-1808. https://doi.org/10.5555/0956797613482947
Ingersoll, P. M., van Aken, R. C. M., Novák, Š., Brandvold, M. J., DeLuca, K. A., Gil-Serrano, R., Kruger, J. I., Castellano, M., Rybak, I., van't Hoek, A. E., Vrana, M., & Lindgren, D. (2021). Choosing which findings to repeat. Journal of Research Methods. https://doi.org/10.5555/met0000438 Tamm, G. (2014). Repetition and extensions. Open Science Framework. https://doi.org/10.5555/OSF.IO/A2TGB MacAllister, C. R., Shen, S., Leung, L. M., & Moller-Trent, J. (2018). Built preferences. Review of Choice Economics, 5(3-4), 337-370. https://doi.org/10.5555/105.00000091`;

describe('reference splitting: URL-terminated references do not swallow the next entry', () => {
  const refs = parseReferences(SECTION, 'apa');

  it('recovers all three distinct "Horák … (2022)" references swallowed after URLs', () => {
    const horak2022 = refs.filter(
      r => /hor[aá]k/i.test(r.firstAuthorLastName) && String(r.year) === '2022',
    );
    expect(horak2022.length).toBe(3);
    // The three are distinct works; their titles must not all collapse to one.
    const titles = new Set(horak2022.map(r => (r.title || '').slice(0, 20)));
    expect(titles.size).toBe(3);
  });

  it('recovers the MacAllister 2018 reference swallowed after a URL-terminated entry', () => {
    expect(
      refs.some(r => /macallister/i.test(r.firstAuthorLastName) && String(r.year) === '2018'),
    ).toBe(true);
  });

  it('does NOT fragment the long multi-author Ingersoll 2021 entry (URL-locality guard)', () => {
    expect(
      refs.some(r => /ingersoll/i.test(r.firstAuthorLastName) && String(r.year) === '2021'),
    ).toBe(true);
    // The interior particle surname "van't Hoek" must never become a reference start.
    expect(refs.some(r => /^hoek$/i.test(r.firstAuthorLastName))).toBe(false);
    expect(refs.some(r => /^castellano$/i.test(r.firstAuthorLastName))).toBe(false);
  });
});

describe('splitConcatenatedApaReferences: unit behavior', () => {
  it('splits a URL-concatenated run of same-author references into separate entries', () => {
    const block =
      'Horák, V., & Lund, M. (2020). RoBMA: An R package for robust Bayesian meta-analyses. ' +
      'R package version 2.1.1. https://CRAN.R-project.org/package=RoBMA ' +
      'Horák, V., Lund, M., Quist, D. S., & Wendt, E.-J. (2022). Adjusting for selective reporting. ' +
      'Advances in Research Practice. https://doi.org/10.5555/osf.io/75bqn ' +
      'Horák, V., Lund, M., Sandor, D., Stavros, T. D., Szabo, M., & Wendt, E.-J. (2022). Pooled Analyses Overstate. ' +
      'https://doi.org/10.5555/osf.io/tkmpc ' +
      'Horák, V., Lund, M., Wendt, E.-J., Varga, H., & Stavros, T. D. (2022). Robust Bayesian pooling. ' +
      'Synthesis Methods Review. https://doi.org/10.5555/jrsm.1594';
    const parts = splitConcatenatedApaReferences(block);
    expect(parts.length).toBe(4);
    // Every part must start with the real first author "Horák", not an orphaned
    // second author "Lund" (the over-split failure mode).
    for (const p of parts) expect(p.startsWith('Horák')).toBe(true);
  });

  it('does not fragment a multi-author entry whose preceding reference ended in a URL', () => {
    const block =
      'Quell, C. K., Zhao, J., Lin, Z. Y., & Xie, F. (2013). Unit asking. Psychological Inquiry Letters, 24(9), 1801-1808. https://doi.org/10.5555/0956797613482947 ' +
      "Ingersoll, P. M., van Aken, R. C. M., Novák, Š., Brandvold, M. J., DeLuca, K. A., Kruger, J. I., Castellano, M., Rybak, I., van't Hoek, A. E., Vrana, M., & Lindgren, D. (2021). Choosing which findings to repeat. Journal of Research Methods. https://doi.org/10.5555/met0000438 " +
      'JASP Team. (2023). JASP (Version 0.17). [Computer software].';
    const parts = splitConcatenatedApaReferences(block);
    // No part may BEGIN at an interior author of the Ingersoll list ("Hoek"/"Castellano"):
    // that is the fragmentation regression the URL-locality guard prevents.
    for (const p of parts) {
      expect(/^Hoek\b/.test(p)).toBe(false);
      expect(/^Castellano\b/.test(p)).toBe(false);
    }
  });
});
