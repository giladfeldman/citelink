/**
 * An organisation whose name is printed partly in lower case opens an entry (0.7.96).
 *
 * Mechanism: every organisation opening required each word of the name to be capitalised (or a
 * joining word), so "Committee on publication ethics. (2019)." was no opening and the entry was
 * joined onto the one before it; its citations then matched nothing. The name shape is shared by
 * the line-start opening, the run-of-text opening (author-year and Harvard), the bare-year opening
 * and the end-of-list check, so the grid covers each: name × where the entry opens × date shape.
 * A name with lower-case words is accepted only when it carries an organisation word
 * ("committee", "association", "society", …), so a wrapped line of prose is still no opening.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const NAMES = [
  'Committee on publication ethics',
  'World Health organization',
  'Society for personality and social psychology',
  'Open science collaboration',
  'Institute of medicine',
];
const BEFORE_APA = 'Kass, R. E., & Raftery, A. E. (1995). Bayes factors. Journal of the American Statistical Association, 90, 773-795.';
const AFTER_APA = 'Wilkinson, R. G., & Pickett, K. E. (2009). Income inequality and social dysfunction. Annual Review of Sociology, 35, 493-511.';
const TITLE = 'Guidelines on good publication practice for all journals and their editors. https://example.org/guidance';

describe('an organisation name in partly lower case opens an entry', () => {
  for (const name of NAMES) {
    it(`${name}: own line, (2019).`, () => {
      const refs = parseReferences(`References\n${BEFORE_APA}\n${name}. (2019). ${TITLE}\n${AFTER_APA}\n`, 'apa');
      expect(refs.map((r) => r.year)).toEqual(['1995', '2019', '2009']);
      expect(refs[1].raw.startsWith(name)).toBe(true);
    });
    it(`${name}: own line, (n.d.).`, () => {
      const refs = parseReferences(`References\n${BEFORE_APA}\n${name}. (n.d.). ${TITLE}\n${AFTER_APA}\n`, 'apa');
      expect(refs).toHaveLength(3);
      expect(refs[1].raw.startsWith(name)).toBe(true);
    });
    it(`${name}: run of text after a page range`, () => {
      const refs = parseReferences(`References\n${BEFORE_APA} ${name}. (2019). ${TITLE} ${AFTER_APA}\n`, 'apa');
      expect(refs.map((r) => r.year)).toEqual(['1995', '2019', '2009']);
      expect(refs[1].raw.startsWith(name)).toBe(true);
    });
    it(`${name}: Harvard, no stop after the date`, () => {
      const refs = parseReferences(`References\nKass, R. E. and Raftery, A. E. (1995) Bayes factors. Journal of the American Statistical Association, 90, 773-795. ${name} (2019) ${TITLE} Wilkinson, R. G. and Pickett, K. E. (2009) Income inequality. Annual Review of Sociology, 35, 493-511.\n`, 'harvard');
      expect(refs.map((r) => r.year)).toEqual(['1995', '2019', '2009']);
    });
    it(`${name}: bare year (ASA)`, () => {
      const refs = parseReferences(`References\nKass, Robert E., and Adrian E. Raftery. 1995. "Bayes Factors." Journal of the American Statistical Association 90:773-95.\n${name}. 2019. ${TITLE}\nWilkinson, Richard G., and Kate E. Pickett. 2009. "Income Inequality." Annual Review of Sociology 35:493-511.\n`, 'asa');
      expect(refs.map((r) => r.year)).toEqual(['1995', '2019', '2009']);
    });
  }
});

describe('a wrapped line of prose is still no opening', () => {
  it('lower-case words with no organisation word', () => {
    const text = `References\nKass, R. E., & Raftery, A. E. (1995). Bayes factors and the evidence they give for and against a\nModel of the data in many applied settings (1995). Journal of the American Statistical Association, 90, 773-795.\n${AFTER_APA}\n`;
    expect(parseReferences(text, 'apa').map((r) => r.year)).toEqual(['1995', '2009']);
  });
  it('a capitalised table caption', () => {
    const text = `References\n${BEFORE_APA}\nTable of results for the society sample. (2019). Notes.\n${AFTER_APA}\n`;
    expect(parseReferences(text, 'apa').map((r) => r.firstAuthorLastName)).toEqual(['Kass', 'Wilkinson']);
  });
});
