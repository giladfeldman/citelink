/**
 * Three entry boundaries that earlier 0.7.96 changes took away (0.7.96 corpus comparison).
 *
 * 1. A place of publication is no opening, but the entry after "Place: Publisher." opens right
 *    there. Reading the place as an opening had put the boundary there by chance; without it an
 *    entry whose opening the patterns miss (an accented initial, a two-word surname, "Dalai Lama
 *    & …") stayed merged into the one before. Grid: place × the next entry's opening.
 * 2. An entry whose name holds lower-case words but carries its own date ("BBC climate change
 *    poll. (2010).") is an entry, not prose: date after the name, or date closing the entry.
 * 3. Digits inside a DOI or web address ("10.1037/0022-3514.70.5.945.") are no page range, so an
 *    entry after it still opens. Grid: address shape × the next entry's opening.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const PLACES = ['Oxford, England: Blackwell', 'Kandy, Sri Lanka: Buddhist Publication Society', 'London, England: Rider', 'Paris, France: Hermann'];
const NEXT: [string, string][] = [
  ['accented initial', 'Kovács, Á. M., Téglás, E., & Endress, A. D. (2010). The social sense. Science, 330, 1830-1834.'],
  ['two-word surname', 'Wilson VanVoorhis, C. R., & Morgan, B. L. (2007). Understanding power and rules of thumb. Tutorials in Quantitative Methods for Psychology, 3, 43-50.'],
  ['name and "&"', 'Dalai Lama & Berzin, A. (1997). The Gelug/Kagyu tradition of Mahamudra. New York, NY: Snow Lion Publications.'],
];

describe('the entry after a place and its publisher opens there', () => {
  for (const place of PLACES) {
    for (const [name, next] of NEXT) {
      it(`${place.split(',')[0]}, then ${name}`, () => {
        const refs = parseReferences(`References\nFrith, U. (2003). Autism: Explaining the enigma (2nd ed.). ${place}. ${next}\n`, 'apa');
        expect(refs).toHaveLength(2);
        expect(refs[0].raw.endsWith(`${place}.`)).toBe(true);
        expect(refs[1].raw).toBe(next);
      });
    }
  }
});

describe('a dated entry with lower-case words in its name is kept', () => {
  const AROUND = ['Bénabou, R., & Tirole, J. (2006). Belief in a just world. The Quarterly Journal of Economics, 121, 699-746.', 'Feygina, I., Jost, J. T., & Goldsmith, R. E. (2010). System justification. Personality and Social Psychology Bulletin, 36, 326-338.'];
  for (const entry of [
    'BBC climate change poll. (2010). Retrieved March 23, 2010, from http://news.bbc.co.uk/poll.pdf',
    'Índice de Paz México. Identificar y medir los factores que impulsan la paz, Sídney. Institute for Economics & Peace. (2020).',
  ]) {
    it(entry.slice(0, 30), () => {
      const refs = parseReferences(`References\n${entry}\n${AROUND.join('\n')}\n`, 'apa');
      expect(refs).toHaveLength(3);
      expect(refs[0].raw).toBe(entry);
    });
  }
});

describe('digits inside a DOI are no page range', () => {
  const ENDS = ['https://doi.org/10.1037/0022-3514.70.5.945.', 'doi:10.1037/0022-3514.70.5.945', '10.1037/0022-3514.70.5.945.'];
  for (const end of ENDS) {
    for (const next of ['Connell, R, W (1995). Masculinities (2nd). Berkeley, CA: University of California Press.', 'Kovács, Á. M., & Endress, A. D. (2010). The social sense. Science, 330, 1830-1834.']) {
      it(`${end.slice(0, 16)}, then ${next.slice(0, 8)}`, () => {
        const refs = parseReferences(`References\nCohen, D., Bowdle, B. F., Nisbett, R. E., & Schwarz, N. (1996). Insult, aggression, and the southern culture of honor. Journal of Personality and Social Psychology, 70(5), 945. ${end} ${next}\n`, 'apa');
        expect(refs).toHaveLength(2);
        expect(refs[1].raw).toBe(next);
      });
    }
  }
});

describe('an accented initial opens an entry in every opening shape', () => {
  const BEFORE = 'Wilson, R. E., Harris, K., & Vazire, S. (2015). Personality and friendship. European Journal of Personality, 29, 173-186. doi:10.1002/per.1996';
  const CASES: [string, string, string][] = [
    ['after a running head', `${BEFORE} Sun, Vazire Kovács, Á. M., & Endress, A. D. (2010). The social sense. Science, 330, 1830-1834.`, 'Kovács'],
    ['with a particle', `${BEFORE} De Roni, Á., & Endress, A. D. (2010). The social sense. Science, 330, 1830-1834.`, 'De Roni'],
    ['own line, comma form', `${BEFORE}\nÖzdemir, Ö., & Endress, A. D. (2010). The social sense. Science, 330, 1830-1834.`, 'Özdemir'],
  ];
  for (const [name, body, start] of CASES) {
    it(name, () => {
      const refs = parseReferences(`References\n${body}\n`, 'apa');
      expect(refs).toHaveLength(2);
      expect(refs[1].raw.startsWith(start)).toBe(true);
    });
  }
});
