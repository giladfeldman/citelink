/**
 * A numbered list whose numbers were printed apart from its entries, 0.7.95 (d-3efbb4).
 *
 * Mechanism: when text extraction printed the list numbers as a column of their own ("References
 * 1. 2. 3." then the entries), the entries reached the numeric reference reader one per line with
 * no number. That reader kept any block under 500 characters whole, so two or three adjacent
 * entries became one reference; and the section cleaner joined a line that starts with a
 * lowercase letter onto the line before, so an entry opening with a name particle ("de Abreu
 * MS") was lost into its neighbour in every style. A surname the extraction glued to its year
 * ("Hadfield2010") was read as an author named "Hadfield2010 MCMCglmm".
 * Class members: "Surname AB, ..." / two-word surname / "Surname A et al." / "Surname AB. 2007"
 * (one author) / "de Abreu MS," / "Hadfield2010" openers, each after an entry that ends in ")" or
 * "."; an APA "van Dalen, H. (2010)" entry after a one-line entry; "Hou K et al. 2022" with no comma
 * before "et al." (read as an author "Hou K et al. 2022 Microbiota in health", numbered or not). Controls: a wrapped journal
 * line ("Am J. Epidemiol. 2010 ...") and a wrapped page line stay in their entry; a normally
 * numbered list is unchanged.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const COLUMN = 'References\n1.\n2.\n3.\n4.\n5.\n6.\n7.\n\n';
const ENTRIES = [
  'Cote J, Clobert J. 2007 Social personalities influence natal dispersal in a lizard. Proc. R. Soc. B 274, 383-390. (doi:10.1098/rspb.2006.3734)',
  'Le Balle R, Cote J, Fernandez FAS. 2021 Evidence for animal personalities in two tortoises. Appl. Anim. Behav. Sci. 241, 105-120. (doi:10.1016/x.2021.1)',
  'Hou K et al. 2022 Microbiota in health and diseases. Signal Transduct. Target. Ther. 7, 135. (doi:10.1038/s41392-022-00974-4)',
  'Polakof S, Míguez JM, Soengas JL. 2011 Evidence for a gut-brain axis used by glucagon-like peptide-1 to elicit hyperglycaemia in fish. J.\nNeuroendocrinol. 23, 508-518. (doi:10.1111/j.1365-2826.2011.02137.x)',
  'de Abreu MS, Giacomini ACVV, Kalueff AV. 2019 Modeling gut-brain interactions in zebrafish.\nBrain Res. Bull. 148, 55-62. (doi:10.1016/j.brainresbull.2019.03.003)',
  'Hadfield2010 MCMCglmm: MCMC methods for multi-response GLMMs in R. J. Stat. Softw. 33, 1-22. (doi:10.18637/jss.v033.i02)',
  'Wickham H. 2016 Ggplot2: elegant graphics for data analysis. New York, NY: Springer-Verlag.',
];

describe('entries whose list numbers were printed apart are read one by one', () => {
  const refs = parseReferences(COLUMN + ENTRIES.join('\n') + '\n', 'vancouver');
  it('every entry is its own reference', () => {
    expect(refs.map((r) => `${r.authors[0]?.lastName}|${r.year}`)).toEqual([
      'Cote|2007', 'Le Balle|2021', 'Hou|2022', 'Polakof|2011', 'de Abreu|2019', 'Hadfield|2010', 'Wickham|2016',
    ]);
  });
  it('a wrapped line stays in its entry', () => {
    expect(refs[3].raw).toContain('Neuroendocrinol. 23, 508-518');
    expect(refs[4].raw).toContain('Brain Res. Bull. 148');
  });
  it('a surname glued to its year keeps its title and journal', () => {
    expect([refs[5].title, refs[5].volume, refs[5].pages]).toEqual(['MCMCglmm: MCMC methods for multi-response GLMMs in R', '33', '1-22']);
  });
});

describe('a lowercase name particle opens an entry in an author-year list too', () => {
  it('APA: van Dalen after a one-line entry', () => {
    const refs = parseReferences('References\n\nLee, J. (2001). A study. Journal of X, 3, 1-9.\nvan Dalen, H. (2010). Another study. Journal of Y, 4, 1-9.\n', 'apa');
    expect(refs.map((r) => `${r.authors[0]?.lastName}|${r.year}`)).toEqual(['Lee|2001', 'van Dalen|2010']);
  });
});

describe('controls', () => {
  it('a wrapped journal line with a year stays in its entry', () => {
    const refs = parseReferences(COLUMN + 'Smith AB, Lee C. 2009 A cohort study of things in adults.\nAm J. Epidemiol. 2010 170, 1-9. (doi:10.1/a)\nKim D, Park E. 2012 Another study. Lancet 3, 4-5. (doi:10.1/b)\n', 'vancouver');
    expect(refs.map((r) => `${r.authors[0]?.lastName}|${r.year}`)).toEqual(['Smith|2009', 'Kim|2012']);
  });
  it('a normally numbered list is unchanged', () => {
    const refs = parseReferences('References\n\n1. Cote J, Clobert J. 2007 Social personalities. Proc. R. Soc. B 274, 383-390.\n2. Hou K et al. 2022 Microbiota in health. Signal Transduct. Target. Ther. 7, 135.\n', 'vancouver');
    expect(refs.map((r) => `${r.listNumber}|${r.authors[0]?.lastName}|${r.year}`)).toEqual(['1|Cote|2007', '2|Hou|2022']);
  });
});

describe('Royal Society "et al." before the year reads the same with and without a comma', () => {
  for (const e of [
    'Hou K et al. 2022 Microbiota in health. Signal Transduct. Target. Ther. 7, 135.',
    'Hou K, et al. 2022 Microbiota in health. Signal Transduct. Target. Ther. 7, 135.',
  ]) {
    it(e.slice(0, 16), () => {
      const r = parseReferences(`References\n\n1. ${e}\n`, 'vancouver')[0];
      expect([r.authors.map((a) => a.lastName), r.year, r.title, r.volume]).toEqual([['Hou'], '2022', 'Microbiota in health', '7']);
    });
  }
});
