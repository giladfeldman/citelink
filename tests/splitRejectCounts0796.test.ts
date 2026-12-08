/**
 * What the reference splitter and the entry filter turn down is counted (0.7.96 review).
 *
 * Mechanism: a step that skips a split point or drops an entry did so silently, so a corpus run
 * could not tell a lost entry from one that was never there. Each cell builds a list that makes
 * one step turn something down and asks for that step's count in the `rejects` object; the
 * references returned must be the same with and without it.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const LONG = 'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua '.repeat(3);
const AFTER = 'Wilkinson, R. G., & Pickett, K. E. (2009). Income inequality. Annual Review of Sociology, 35, 493-511.';

const CASES: [string, string, string][] = [
  [
    'split:running-head-before-opening',
    'apa',
    `Wilson, R. E., Harris, K., & Vazire, S. (2015). Personality and friendship. European Journal of Personality, 29, 173-186. doi:10.1002/per.1996 Sun, Vazire Wilson, R. E., Thompson, R. J., & Vazire, S. (2016). Are fluctuations in personality states more than fluctuations in affect? Journal of Research in Personality, 69, 110-123.\n${AFTER}`,
  ],
  [
    'split:running-head-without-whole-entry-before',
    'apa',
    `Haucke, M., Miosga, J., Hoekstra, R., & van Ravenzwaaij, over the past 30 years. Perceptual and Motor Skills, D. (2019). Bayesian frequentists: Examining the paradox between what researchers can conclude from their data and what they believe. 112, 331-348.\n${AFTER}`,
  ],
  [
    'split:url-tail-moved-to-previous',
    'apa',
    `American Diabetes Association. (2012). Toolkit No. 1. Retrieved from https://professional.diabetes.org/ sites/files/media/All_about_\nRisk_for_Prediabetes_T2D_and_Heart_Disease.pdf American Diabetes Association. (2017a). Diabetes myths. Retrieved from http://www.example.org/myths/\n${AFTER}`,
  ],
  [
    'split:entry-ending-moved-to-previous',
    'apa',
    `Davis, K., & Lee, M. (2021). Representations of things. A case of omissions.\n\nThe Social Science Journal. Advance online publication. Defense Logistics Agency. (2019). Law enforcement support office. https://www.example.org/leso\n${AFTER}`,
  ],
  [
    'split:part-of-work-opening',
    'apa',
    `Smith, J. (2004). Risk assessment guidance. Volume I. Human health evaluation manual, 1-156. Washington, DC: Agency (2004).\n${AFTER}`,
  ],
  [
    'split:fragment-merged-into-previous',
    'apa',
    `Kass, R. (1995). Bayes factors. Journal of the American Statistical Association, 90, 773-795.

Smith, J. (2004). ${LONG}
Research, A. Methods notes and more

${AFTER}`,
  ],
  [
    'split:after-page-range',
    'apa',
    `Smith, J., Lee, K., Brown, A., Green, B.,
White, C., & Black, D. (2004). A title. Journal, 3, 1-9. Supplementary Material, Table S1.
Kass, R. (1995). Bayes. JASA, 90, 773-795.`,
  ],
  [
    'split:no-author-and-date',
    'apa',
    `Smith, J. (2004). ${LONG}
Journal of Things, 3, 1-9.
Kass, R. (1995). Bayes. JASA, 90, 773-795.`,
  ],
  [
    'split:place-of-publication',
    'apa',
    `Sophocles. (2015). Trachiniae. In The dramas of Sophocles, rendered in English verse, dramatic and lyric (G. Young, Trans.). London, England: Sagwan Press. (Original work published ~500 BC) Statista. (2017a). Number of Olympic Games TV viewers worldwide from 2002 to 2014. Retrieved from http://www.statista.com/statistics/28\n${AFTER}`,
  ],
  [
    'split:already-split',
    'apa',
    `Frith, U. (2003). Autism: Explaining the enigma (2nd ed.). Oxford, England: Blackwell. Kovács, Á. M., Téglás, E., & Endress, A. D. (2010). The social sense: Susceptibility to others' beliefs. Science, 330, 1830-1834.
${AFTER}`,
  ],
  [
    'split:list-number-before-opening',
    'vancouver',
    `23. Eisenstein M, Bodman JW. 1986 Expressions of gratitude by native and non-native speakers of English. Appl. Linguist. 7, 167-185. (doi:10.1093/applin/7.2.167) 24. Ozdemir C, Rezvani SA. 2010 Interlanguage pragmatics in action. Procedia Soc. Behav. Sci. 3, 194-202.\n25. Cui X. 2012 A cross-linguistic study on expressions of gratitude. J. Lang. Teach. Res. 3, 753-760.`,
  ],
  [
    'entry:prose-as-author',
    'apa',
    `Smith, J. (2004). Risk assessment guidance for things. Journal of Things, 3, 1-9.\n\n2. Participants who did not finish the task were excluded before any analysis was run (see Smith, 2004, for the same rule), which left the sample described in the Method section.\n\n${AFTER}`,
  ],
  [
    'entry:no-author-and-year-or-link',
    'apa',
    `Smith, J. (2004). Risk assessment guidance for things. Journal of Things, 3, 1-9.\n\nSome loose words that are not a reference at all and carry no date\n\n${AFTER}`,
  ],
];

describe('each turned-down item is counted', () => {
  it.each(CASES)('%s', (reason, style, body) => {
    const rejects: Record<string, number> = {};
    const text = `References\n${body}\n`;
    const counted = parseReferences(text, style as 'apa', rejects);
    expect(rejects[reason] ?? 0).toBeGreaterThan(0);
    expect(counted.map((r) => r.raw)).toEqual(parseReferences(text, style as 'apa').map((r) => r.raw));
  });
});
