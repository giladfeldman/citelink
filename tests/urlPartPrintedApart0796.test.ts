/**
 * A web address cut after its "/" whose last part was printed apart ends its entry (0.7.96).
 *
 * Mechanism: "… https://hrs.isr.umich.edu/ about U.S. Bureau of Economic Analysis. (2024, March
 * 13). …" — the split step took a web address as an entry's end only when a capital followed it,
 * and here the address's last part ("about") came first, so the next entry stayed inside this
 * one and a citation of it linked to another entry. Grid: the part × what opens next.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const FIRST = 'University of Michigan. (2024). Health and Retirement Study, public use dataset [Data set]. https://hrs.isr.umich.edu/';
const PARTS = ['about', 'data-products', 'index.html', 'en/home'];
const NEXT: [string, string, string][] = [
  ['organisation, month date', 'U.S. Bureau of Economic Analysis. (2024, March 13). Real Gross Domestic Product [GDPC1]. FRED, Federal Reserve Bank of St. Louis. https://fred.stlouisfed.org/series/GDPC1', 'U.S. Bureau'],
  ['organisation, year', 'Pew Research Center. (2019). Trust and distrust in America. https://www.pewresearch.org/trust', 'Pew Research'],
  ['person', 'Wilkinson, R. G., & Pickett, K. E. (2009). Income inequality and social dysfunction. Annual Review of Sociology, 35, 493-511.', 'Wilkinson'],
];

describe('a web address part printed apart ends the entry', () => {
  for (const part of PARTS) {
    for (const [name, next, start] of NEXT) {
      it(`${part}, then ${name}`, () => {
        const refs = parseReferences(`References\n${FIRST} ${part} ${next}\n`, 'apa');
        expect(refs).toHaveLength(2);
        expect(refs[1].raw.startsWith(start)).toBe(true);
      });
    }
  }
  it('a lower-case word after a web address inside an entry does not split it', () => {
    const text = `References\nSmith, J. (2020). Data from https://osf.io/abcd/ and Supplementary Materials for the study of things. Journal of Things, 3, 1-9.\nKass, R. (1995). Bayes. JASA, 90, 773-795.\n`;
    expect(parseReferences(text, 'apa').map((r) => r.firstAuthorLastName)).toEqual(['Smith', 'Kass']);
  });
});
