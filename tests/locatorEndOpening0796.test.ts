/**
 * An entry that ends in a DOI or web address ending in one letter or digit after a dot, then a
 * closing bracket or a stop, is followed by an entry of its own (0.7.96).
 *
 * Mechanism: the split finder took a sentence end only after two letters or digits, and took a
 * DOI or web address only when whitespace came straight after it. "(doi:10.1111/…2007.tb00230.x)
 * Meyer M, …" met neither, so the next entry stayed inside this one and every later numbered
 * entry moved by one. Grid: style × locator × last characters × how it closes.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const LOCATORS: Record<string, (end: string) => string> = {
  doi: (e) => `doi:10.1111/j.1467-7687.2009${e}`,
  'doi address': (e) => `https://doi.org/10.1111/j.1467-7687.2009${e}`,
  'web address': (e) => `https://example.org/data/file${e}`,
};
const ENDS: Record<string, string> = { 'letter after dot': '.x', letters: '.abc', digits: '.00881', 'one digit': '.5' };
const CLOSES: Record<string, (s: string) => string> = {
  none: (s) => s,
  bracket: (s) => `(${s})`,
  'square bracket': (s) => `[${s}]`,
  'bracket and stop': (s) => `(${s}).`,
  stop: (s) => `${s}.`,
};
const ENTRIES = {
  vancouver: [
    'Brand RJ, Tapscott S. 2007 Acoustic packaging of action sequences by infants. Infancy 11, 321-332.',
    'Kenyon M, Hard B. 2011 Maternal speech and action synchrony. Dev. Sci. 3, 124-138.',
    'Gerson SA, Woodward AL. 2014 Labels facilitate comparison. J. Cogn. Dev. 15, 197-212.',
  ],
  apa: [
    'Brand, R. J., & Tapscott, S. (2007). Acoustic packaging of action sequences by infants. Infancy, 11, 321-332.',
    'Kenyon, M., & Hard, B. (2011). Maternal speech and action synchrony. Developmental Science, 3, 124-138.',
    'Gerson, S. A., & Woodward, A. L. (2014). Labels facilitate comparison. Journal of Cognition, 15, 197-212.',
  ],
} as const;

describe('an entry ending in a DOI or web address is followed by an entry of its own', () => {
  for (const style of ['vancouver', 'apa'] as const) {
    const [first, next, third] = ENTRIES[style];
    for (const [locName, loc] of Object.entries(LOCATORS)) {
      for (const [endName, end] of Object.entries(ENDS)) {
        if (locName === 'web address' && endName !== 'letter after dot' && endName !== 'digits') continue;
        for (const [closeName, close] of Object.entries(CLOSES)) {
          it(`${style}: ${locName}, ${endName}, ${closeName}`, () => {
            const refs = parseReferences(`References\n${first} ${close(loc(end))} ${next} ${third}\n`, style);
            expect(refs.map((r) => r.firstAuthorLastName)).toEqual(['Brand', 'Kenyon', 'Gerson']);
          });
        }
      }
    }
  }
});
