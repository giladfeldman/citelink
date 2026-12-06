/**
 * Every reference section of a paper is read, 0.7.95 (d-a6b6fd).
 *
 * Mechanism: when a paper printed two reference lists (one for the software an appendix cites,
 * then the main one; jesp.2022.104394: 21 + 54), the reader picked the one with more entries and
 * dropped the other, so every citation of the dropped list found no reference.
 * Class members: a second list before the main one, an appendix line between them; a second list
 * after it (a supplement); citations of both lists matched; a list that runs straight on into the
 * next, whose heading was read into the next entry ("References Kim"). Controls: a "References"
 * line in the body with no entries after it adds nothing; a numbered paper keeps one list (two numbered lists would give two
 * entries the same number); a paper with one list is unchanged.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';
import { analyze } from '../src/analyze.js';

const BODY =
  'Introduction\nPeople judge others quickly (Lee, 2001; Kim & Park, 2010). Analyses used R (R Core Team, 2020) and ' +
  'ggplot2 (Wickham, 2016).\n\n';
const SOFTWARE =
  'Appendix A. Software\nWe used R and ggplot2.\nReferences\n' +
  'R Core Team (2020). R: A language and environment for statistical computing. R Foundation.\n' +
  'Wickham, H. (2016). ggplot2: Elegant graphics for data analysis. Springer.\n' +
  'Auguie, B. (2017). gridExtra: Miscellaneous functions for grid graphics. R package version 2.3.\n\n';
const APPENDIX_B = 'Appendix B. Supplementary data\nSupplementary data to this article can be found online.\n';
const MAIN =
  'References\n' +
  'Kim, J., & Park, S. (2010). Fast judgments. Journal of Personality, 12(3), 1-10.\n' +
  'Lee, A. (2001). First impressions. Psychological Science, 4, 20-29.\n' +
  'Moon, C. (2015). Slow judgments. Cognition, 9, 5-9.\n';
const SUPPLEMENT =
  '\nSupplementary references\nReferences\n' +
  'Ortiz, D. (2018). A supplementary study. Emotion, 3, 1-4.\n' +
  'Ng, E. (2019). Another supplementary study. Emotion, 4, 5-8.\n';

const keys = (text: string, style: any = 'apa') =>
  parseReferences(text, style).map((r) => `${r.authors[0]?.lastName}|${r.year}`);

describe('a paper with two reference lists keeps both', () => {
  it('a software list before the main one, an appendix between them', () => {
    expect(keys(BODY + SOFTWARE + APPENDIX_B + MAIN)).toEqual(['R Core Team|2020', 'Wickham|2016', 'Auguie|2017', 'Kim|2010', 'Lee|2001', 'Moon|2015']);
  });
  it('a supplementary list after the main one', () => {
    expect(keys(BODY + MAIN + SUPPLEMENT)).toEqual(['Kim|2010', 'Lee|2001', 'Moon|2015', 'Ortiz|2018', 'Ng|2019']);
  });
  it('citations of both lists are matched', () => {
    const res = analyze(BODY + SOFTWARE + APPENDIX_B + MAIN);
    expect(res.matches.map((m: any) => `${m.citation.raw}|${m.status}`)).toEqual([
      'Lee, 2001|matched', 'Kim & Park, 2010|matched', '(R Core Team, 2020)|matched', '(Wickham, 2016)|matched',
    ]);
  });
});

describe('a second heading inside a list that runs on is not read into an entry', () => {
  it('no "References Kim" author', () => {
    expect(keys(BODY + SOFTWARE + MAIN)).toEqual(['R Core Team|2020', 'Wickham|2016', 'Auguie|2017', 'Kim|2010', 'Lee|2001', 'Moon|2015']);
  });
});

describe('controls', () => {
  it('a References line in the body with no entries after it adds nothing', () => {
    expect(keys(BODY + 'References\nare given at the end of the paper, after the discussion of the results.\n\n' + MAIN))
      .toEqual(['Kim|2010', 'Lee|2001', 'Moon|2015']);
  });
  it('a paper with one list is unchanged', () => {
    expect(keys(BODY + MAIN)).toEqual(['Kim|2010', 'Lee|2001', 'Moon|2015']);
  });
  it('a numbered paper keeps one list', () => {
    const text = 'Body [1].\nReferences\n1. Lee A. A study. J X. 2001;3:1-9.\n2. Kim B. B study. J Y. 2002;4:1-9.\n3. Park C. C study. J Z. 2003;5:1-9.\n\n' +
      'Supplementary references\nReferences\n1. Ortiz D. S study. J W. 2018;3:1-4.\n2. Ng E. T study. J V. 2019;4:5-8.\n3. Oh F. U study. J U. 2020;5:1-2.\n';
    expect(parseReferences(text, 'vancouver')).toHaveLength(3);
  });
});
