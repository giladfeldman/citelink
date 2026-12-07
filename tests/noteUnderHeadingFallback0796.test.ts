/**
 * A numbered note printed under the References heading does not switch a short author-year list
 * to the numbered reading (0.7.96).
 *
 * Mechanism: with fewer than five entries the parser retries the list in other styles and keeps
 * the reading with the most entries that have an author and a year. A note ("1. Although many
 * researchers theorize that gesture and speech … (e.g., McNeill, 1992) …") counted as one, with a
 * run of prose as its "author", so the numbered reading won and every real entry lost its
 * co-authors and initials; a citation of a four-author work then found no match.
 * Grid: the note's wording × how many entries follow.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const ENTRIES = [
  'Barr, D. J. (2013). Random effects structure for testing interactions in linear mixed-effects models. Frontiers in Psychology, 4, Article 328. Retrieved from http://journal.frontiersin.org/ article/10.3389/fpsyg.2013.00328/full',
  'Barr, D. J., Levy, R., Scheepers, C., & Tily, H. J. (2013). Random effects structure for confirmatory hypothesis testing: Keep it maximal. Journal of Memory and Language, 68, 255-278.',
  'Bates, D., Maechler, M., Bolker, B., & Walker, S. (2014). lme4: Linear mixed-effects models using Eigen and S4 [R Package Version 1.0-6]. Retrieved from http://CRAN.R-project.org/ package=lme4',
];
const NOTES: [string, string][] = [
  ['e.g. citation', '1. Although many researchers theorize that gesture and speech form an integrated system (e.g., McNeill, 1992), gesture and speech can be decoupled. For example, when native speakers who are advanced learners of English speak English, they speak like monolingual speakers but gesture like speakers of their first language, which shows that gesture is not inevitably tied to speech.'],
  ['see citation', '2. Participants who did not finish the task were excluded before any analysis was run (see Smith, 2004, for the same rule), which left the sample described in the Method section and changed none of the conclusions reported in the Results section of this article.'],
];

describe('a numbered note does not decide the reading of a short list', () => {
  for (const [noteName, note] of NOTES) {
    for (const n of [2, 3]) {
      it(`${noteName}, ${n} entries`, () => {
        const list = ENTRIES.slice(0, n);
        const refs = parseReferences(`References\n\n${note}\n\n${list.join('\n')}\n`, 'apa');
        expect(refs.map((r) => r.firstAuthorLastName)).toEqual(list.map((e) => e.split(',')[0]));
        const four = refs.find((r) => r.raw.startsWith('Barr, D. J., Levy'));
        if (four) expect(four.authors.map((a) => a.lastName)).toEqual(['Barr', 'Levy', 'Scheepers', 'Tily']);
      });
    }
  }
});

describe('names with joining words are still names', () => {
  const NAMES: [string, string][] = [
    ['organisation with "of"', 'National Bureau of Economic Research. (2024). Business cycle dating. https://www.nber.org/research/business-cycle-dating'],
    ['organisation with "on"', 'Committee on Publication Ethics. (2019). Guidelines on good publication practice. https://publicationethics.org/guidance'],
    ['surname particles', 'van der Berg, J. A. (2018). Particles in surnames. Journal of Names, 4, 1-9.'],
    ['organisation in partly lower case', 'Committee on publication ethics. (2019). Guidelines on good publication practice. https://publicationethics.org/guidance'],
    ['joining word and capitals', 'Open Science Collaboration. (2015). Estimating the reproducibility of psychological science. Science, 349, aac4716.'],
  ];
  for (const [name, entry] of NAMES) {
    it(name, () => {
      const refs = parseReferences(`References\n\n${ENTRIES[1]}\n${entry}\n${ENTRIES[2]}\n`, 'apa');
      expect(refs).toHaveLength(3);
    });
  }
});
