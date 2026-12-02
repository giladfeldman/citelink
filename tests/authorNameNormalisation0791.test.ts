/**
 * Author names, 0.7.91: one name, one key (debt d-dbcde1), and typographic hyphens and
 * apostrophes inside a surname (part of debt d-dd6437).
 *
 * Mechanism 1 — two normalisers for one name. A citation author's `normalized` came from
 * normalizeText (keeps hyphens, ß, ø, æ, ł), a reference author's `lastNameNormalized` from
 * normalizeName (drops them). A consumer comparing the two keys rejected
 * "Rhodes-Purdy et al. (2021)" against [rhodespurdy] and resolved the citation to the wrong
 * reference. Class: every character the two functions treat differently — ASCII hyphen,
 * Unicode hyphen U+2010/U+2011, curly apostrophe, ß, ø, æ, ł, accents — in both detectors.
 *
 * Mechanism 2 — surname character classes knew only ASCII "-" and "'". Publisher text writes
 * "Lewin‐Koh" (U+2010) and "O’Leary" (U+2019); the surname regex stopped at that character
 * and the citation was lost or keyed on the tail ("González" for "Fernández‐González").
 * 120 JATS gold misses in the author-year groups carry one of these characters.
 * Class: U+2010 / U+2011 hyphen, U+2019 / U+02BC apostrophe; single, two-author, et al.,
 * bundle member, narrative; APA and Harvard detectors; the style signal.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';
import { normalizeName } from '../src/referenceParser.js';
import { analyze } from '../src/analyze.js';

function keys(cites: { authors: { normalized: string; isEtAl?: boolean }[]; year: string }[]): string[] {
  return cites.map((c) => `${c.authors.filter((a) => !a.isEtAl).map((a) => a.normalized).join('+')}|${c.year}`);
}

describe('one name, one key: citation author key equals the reference key (d-dbcde1)', () => {
  const names = ['Rhodes-Purdy', 'Lewin‐Koh', 'O’Leary', 'Groß', 'Løvaas', 'Ærø', 'Łukasik', 'Záhorcová', 'D’Amico'];
  for (const name of names) {
    it(`APA detector: ${name}`, () => {
      const c = detectCitations(`Shown before (${name}, 2021).`);
      expect(c.length).toBe(1);
      expect(c[0].authors[0].normalized).toBe(normalizeName(name));
    });
    it(`Harvard detector: ${name}`, () => {
      const c = detectHarvardCitations(`Shown before (${name} 2021).`);
      expect(c.length).toBe(1);
      expect(c[0].authors[0].normalized).toBe(normalizeName(name));
    });
  }
  it('normalizeName folds typographic hyphen and apostrophe like the ASCII ones', () => {
    expect(normalizeName('Lewin‐Koh')).toBe(normalizeName('Lewin-Koh'));
    expect(normalizeName('O’Leary')).toBe(normalizeName("O'Leary"));
  });
});

describe('typographic hyphen and apostrophe inside a surname (d-dd6437 member)', () => {
  it('APA single, U+2010', () => {
    expect(keys(detectCitations('Used here (Fernández‐González, 2014).'))).toEqual([`${normalizeName('Fernández-González')}|2014`]);
  });
  it('APA bundle members, U+2010 and U+2019', () => {
    expect(keys(detectCitations('Tools (Bivand & Lewin‐Koh, 2017; O’Leary et al., 2016; Delignette‐Muller & Dutang, 2015).'))).toEqual([
      'bivand+lewinkoh|2017',
      "o'leary|2016",
      'delignettemuller+dutang|2015',
    ]);
  });
  it('APA narrative, U+2019', () => {
    expect(keys(detectCitations('As O’Sullivan and Freedman (2009) showed.'))).toEqual(["o'sullivan+freedman|2009"]);
  });
  it('Harvard single and et al., U+2019', () => {
    expect(keys(detectHarvardCitations('Results (O’Leary et al. 2016) and (O’Sullivan and Freedman 2009).'))).toEqual([
      "o'leary|2016",
      "o'sullivan+freedman|2009",
    ]);
  });
  it('Harvard bundle member, U+2010', () => {
    expect(keys(detectHarvardCitations('Seen (Blouin‐Demers and Nadeau 2005; Huey 1982).'))).toEqual([
      'blouindemers+nadeau|2005',
      'huey|1982',
    ]);
  });
  it('end to end: the citation links to its reference', () => {
    const t = [
      'Introduction',
      'Tools were used (Bivand & Lewin‐Koh, 2017; O’Leary et al., 2016). A method (Fernández‐González, 2014). Another (Smith, 2010). More (Jones, 2011).',
      '',
      'References',
      'Bivand, R., & Lewin‐Koh, N. (2017). Maptools: Tools for spatial data. R package.',
      'Fernández‐González, F. (2014). A study of things. Journal of Things, 1, 1–2.',
      'Jones, A. (2011). Another study. Journal of Things, 2, 3–4.',
      'O’Leary, N. A., Wright, M. W., & Brister, J. R. (2016). Reference sequence database. Nucleic Acids Research, 44, 733–745.',
      'Smith, B. (2010). A third study. Journal of Things, 3, 5–6.',
    ].join('\n');
    const r = analyze(t);
    const linked = r.matches
      .filter((m) => m.status !== 'no_match' && m.status !== 'unverifiable')
      .map((m) => `${m.citation.authors[0].normalized}|${m.citation.year}`);
    expect(linked).toEqual(expect.arrayContaining(['bivand|2017', "o'leary|2016", `${normalizeName('Fernández-González')}|2014`]));
  });
});
