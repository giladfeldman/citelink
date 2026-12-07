/**
 * A running head is skipped only between two whole entries (0.7.96).
 *
 * Mechanism: the running-head rule took any "Word and Word" or "Word, Word" before a
 * "Surname, I." opening as a page's running head and opened an entry after it. A journal name
 * inside an entry whose text was run together from two columns ("… van Ravenzwaaij, over the past
 * 30 years. Perceptual and Motor Skills, D. (2019). Bayesian frequentists …") reads the same
 * way, so the entry was cut at "Skills, D." and lost its authors. A real running head follows an
 * entry that is whole (it has its date); this one did not.
 * Grid: the joining word × the date form after the initial; plus the real running head still split.
 * ("Perceptual, Motor Skills, D." is left out: "Surname, Firstname" is an ASA author opening.)
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const BEFORE = 'Gigerenzer, G. (2004). Mindless statistics. The Journal of Socio-Economics, 33, 587-606.';
const AFTER = 'Wilkinson, R. G., & Pickett, K. E. (2009). Income inequality. Annual Review of Sociology, 35, 493-511.';
const HEADS: [string, string][] = [
  ['and', 'Perceptual and Motor Skills, D.'],
  ['ampersand', 'Perceptual & Motor Skills, D.'],
];
const DATES: [string, string][] = [
  ['bracketed year', '(2019).'],
  ['bracketed year with letter', '(2019a).'],
];

describe('a journal name inside an entry does not open an entry', () => {
  for (const [headName, head] of HEADS) {
    for (const [dateName, date] of DATES) {
      it(`${headName}, ${dateName}`, () => {
        const garbled = `Haucke, M., Miosga, J., Hoekstra, R., & van Ravenzwaaij, over the past 30 years. ${head} ${date} Bayesian frequentists: Examining the paradox between what researchers can conclude. 112, 331-348.`;
        const refs = parseReferences(`References\n${BEFORE}\n${garbled}\n${AFTER}\n`, 'apa');
        expect(refs.map((r) => r.firstAuthorLastName)).toEqual(['Gigerenzer', 'Haucke', 'Wilkinson']);
      });
    }
  }
});

describe('a running head between two whole entries is still skipped', () => {
  for (const [headName, head] of [['comma', 'Sun, Vazire'], ['and', 'Sun and Vazire'], ['ampersand', 'Sun & Vazire']] as const) {
    it(headName, () => {
      const text = `References\nWilson, R. E., Harris, K., & Vazire, S. (2015). Personality and friendship. European Journal of Personality, 29, 173-186. doi:10.1002/per.1996 ${head} Wilson, R. E., Thompson, R. J., & Vazire, S. (2016). Are fluctuations in personality states more than fluctuations in affect? Journal of Research in Personality, 69, 110-123.\n${AFTER}\n`;
      const refs = parseReferences(text, 'apa');
      expect(refs.map((r) => [r.firstAuthorLastName, r.year])).toEqual([['Wilson', '2015'], ['Wilson', '2016'], ['Wilkinson', '2009']]);
    });
  }
});
