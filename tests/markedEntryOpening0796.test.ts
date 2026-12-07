/**
 * An entry marked with an asterisk (a meta-analysis inclusion marker) opens a new entry when the
 * list is printed as one run of text (0.7.96).
 *
 * Mechanism: the splitter looked for a capital right after the space between two entries; a
 * "*" there ("… (Original work published 1985) *Gelman, A., …") hid the opening, so the marked
 * entry stayed inside the one before. Only the AOM splitter dropped the marker; every splitter now
 * shares one definition. Grid: the end of the entry before × the marked opening.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const BEFORE = 'Mitroff, S. R., & Sharpe, B. (2017). Using big data to solve real problems through academic and industry partnerships. Current Opinion in Behavioral Sciences, 18, 91-96.';
const ENDINGS: [string, string, string, string][] = [
  ['web address', 'Kedlin Company. (2018). Airport Scanner [Mobile application software]. Retrieved from http://itunes.apple.com', 'Kedlin Company', '2018'],
  ['original-date note', 'García Márquez, G. (1988). Love in the time of cholera (E. Grossman, Trans.). New York, NY: Knopf. (Original work published 1985)', 'García Márquez', '1988'],
  ['DOI', 'Wicherts, J. M. (2020). Ensuring the quality and specificity of preregistrations. PsyArXiv Preprints. doi:10.31234/osf.io/cdgyh', 'Wicherts', '2020'],
  ['page range', 'Eich, E. (2014). Business not as usual. Psychological Science, 25, 3-6.', 'Eich', '2014'],
];
const MARKED: [string, string, string, string][] = [
  ['two authors', '*Kravitz, D. J., & Mitroff, S. R. (2020). Quantifying, and correcting for, the impact of questionable research practices on false discovery rates. PsyArXiv Preprints.', 'Kravitz', '2020'],
  ['one author', '*Gelman, A. (2014). Beyond power calculations: Assessing type S and type M errors. Perspectives on Psychological Science, 9, 641-651.', 'Gelman', '2014'],
  ['organisation', '*American Psychological Association. (2010). Preparing manuscripts for publication in psychology journals: Examples from the 6th edition. Washington, DC: Author.', 'American Psychological Association', '2010'],
];

describe('a marked entry opens an entry', () => {
  for (const [endName, ending, endAuthor, endYear] of ENDINGS) {
    for (const [markName, marked, author, year] of MARKED) {
      it(`${endName} then ${markName}`, () => {
        const text = `References\n${BEFORE}\n${ending} ${marked}\n`;
        const refs = parseReferences(text, 'apa');
        expect(refs.map((r) => [r.firstAuthorLastName, r.year])).toEqual([['Mitroff', '2017'], [endAuthor, endYear], [author, year]]);
      });
    }
  }
});
