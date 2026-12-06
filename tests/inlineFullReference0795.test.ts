/**
 * A work cited inline with its full reference in a numeric paper, 0.7.95 (d-de027d).
 *
 * Mechanism: some numeric-style papers (Royal Society Open Science replications) also cite a work
 * inline with its whole reference, "(Palermo et al. 2018 J. Exp. Psychol. 44, 503-517)". A
 * numeric paper is read only for numbers, so that citation was lost; and an author-year
 * citation passed to the matcher with a numeric style went to number matching, which cannot
 * match it.
 * Class members: one surname, two with "and" or "&", "et al.", a year with a letter, a page
 * range, an article number, a volume with an issue, two works in one parenthesis, a reference
 * whose work is in the list (matched by author and year) and one whose work is not (no_match).
 * Controls: the paper's own "Cite this article" line (not in parentheses), a parenthesis with a
 * name and year but no source and volume ("(Smith 2015)"), personal communication, a year range
 * in parentheses, a paper in an author-year style (left to its own reader, which already reads it).
 */
import { describe, it, expect } from '@jest/globals';
import { analyze } from '../src/analyze.js';
import { detectCitations } from '../src/citationDetector.js';
import { detectInlineFullReferences } from '../src/inlineFullReferenceDetector.js';
import { matchCitationsToReferences } from '../src/citationMatcher.js';

const read = (t: string) =>
  detectInlineFullReferences(t, undefined).map((c) => `${c.authors.map((a) => a.normalized).join(',')}|${c.year}|${c.type}`);

describe('an inline full reference is read as a citation', () => {
  const CASES: Array<[string, string, string[]]> = [
    ['et al. with a page range', 'In common with (Palermo et al. 2018 J. Exp. Psychol. Hum. Percept. Perform. 44, 503-517), scores', ['palermo,et al|2018|et_al']],
    ['one surname, article number', 'as reported (Attwood 2017 R. Soc. Open Sci. 4, 160855) here', ['attwood|2017|single']],
    ['two surnames with and', 'shown (Lee and Kim 2010 Nature 465, 1-9).', ['lee,kim|2010|two_authors']],
    ['two surnames with &', 'shown (Lee & Kim 2010 Nature 465, 1-9).', ['lee,kim|2010|two_authors']],
    ['a year with a letter', 'shown (Persson et al. 2017a Primates 59, 19-29).', ['persson,et al|2017|et_al']],
    ['a volume with an issue', 'shown (Persson et al. 2017 Primates 59(1), 19-29).', ['persson,et al|2017|et_al']],
    ['two works in one parenthesis', 'shown (Goymann et al. 2015 J. Evol. Biol. 28, 1-10; Lee 2016 Anim. Behav. 5, e12) here',
      ['goymann,et al|2015|et_al', 'lee|2016|single']],
  ];
  for (const [name, text, want] of CASES) it(name, () => expect(read(text)).toEqual(want));
  it('the year letter is kept as yearSuffix', () => {
    expect(detectInlineFullReferences('shown (Persson et al. 2017a Primates 59, 19-29).', undefined)[0].yearSuffix).toBe('a');
  });
});

describe('controls: no inline full reference', () => {
  for (const text of [
    'Cite this article: Palermo R et al. 2019 Affective factors. R. Soc. open sci. 6: 190699.',
    'as shown (Smith 2015) and (Smith et al. 2015) here',
    'as shown (Smith 2015, personal communication) here',
    'data from (2010 to 2015) were used',
    'the period (Wave 2 2015 Survey 3, 4-5) was used',
  ]) it(text, () => expect(read(text)).toEqual([]));
});

const NUMERIC_PAPER =
  'Introduction\n\nIn common with Palermo et al. (Palermo et al. 2018 J. Exp. Psychol. 44, 503-517), scores were low [1]. ' +
  'Another work (Brown 2016 Anim. Behav. 5, 1-9) agreed [2]. Later work [3] and [1,2] too.\n\n' +
  'References\n\n' +
  '1. Palermo R et al. 2018 Adaptive face coding. J. Exp. Psychol. 44, 503-517.\n' +
  '2. Lewis GJ, Young AW. 2016 Functional architecture. J. Exp. Psychol. Gen. 145, 589-602.\n' +
  '3. Simons DJ. 2014 The value of direct replication. Perspect. Psychol. Sci. 9, 76-80.\n';

describe('in a numeric paper, analyze reads and matches it', () => {
  it('reads the inline references next to the numbered ones and matches each by author and year', () => {
    const r = analyze(NUMERIC_PAPER);
    expect(['vancouver', 'ieee', 'nature', 'ama']).toContain(r.style.style);
    const inline = r.matches.filter((m) => m.citation.type !== ('numeric' as any));
    expect(inline.map((m) => [m.citation.raw, m.status, m.reference?.firstAuthorLastName ?? null])).toEqual([
      ['Palermo et al. 2018', 'matched', 'Palermo'],
      ['Brown 2016', 'no_match', null],
    ]);
  });
  it('an author-year citation given to the matcher with a numeric style is matched by author and year', () => {
    const r = analyze(NUMERIC_PAPER);
    const [c] = detectInlineFullReferences(NUMERIC_PAPER, undefined);
    const [m] = matchCitationsToReferences([c], r.references, 'vancouver');
    expect([m.status, m.reference?.firstAuthorLastName]).toEqual(['matched', 'Palermo']);
  });
  it('an author-year paper is not read by it', () => {
    const apa = 'As shown (Palermo et al. 2018 J. Exp. Psychol. 44, 503-517) and (Lee, 2010).\n\nReferences\n\n' +
      'Lee, A. (2010). A study. Journal, 3, 1-9.\n\nPalermo, R., Smith, B., & Kim, C. (2018). Faces. J. Exp. Psychol., 44, 503-517.\n';
    // The author-year reader reads it as it did before; nothing is added beside it.
    expect(analyze(apa).citations.map((c) => c.raw)).toEqual(detectCitations(apa).map((c) => c.raw));
  });
});
