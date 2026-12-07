/**
 * Two shapes from a Vancouver list printed as one run of text (0.7.96, d-27c18e).
 *
 * 1. An organisation name followed by its acronym in brackets ("General Data Protection Regulation
 *    (GDPR). (n.d.).", "World Health Organization (WHO). (2020).") opens an entry. The name shape
 *    stopped at the bracket, so the entry stayed inside the one before it and that entry took its
 *    "n.d." as its year. Grid: name × where the entry opens × date shape.
 * 2. A one-author Vancouver entry whose year follows the journal ("Gagné M. Autonomy support …
 *    Journal of Applied Sport Psychology. 2003; 15 (4) 372-390.") keeps one author and its year.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const ORGS = [
  ['General Data Protection Regulation', 'GDPR'],
  ['World Health Organization', 'WHO'],
  ['Centers for Disease Control and Prevention', 'CDC'],
  ['Committee on publication ethics', 'COPE'],
];
const FAUL = 'Faul F, Erdfelder E, Lang AG, Buchner A. G* Power 3: A flexible statistical power analysis program. Behavior Research Methods. 2007; 39 (2) 175-191.';
const GAGNE = 'Gagné M. Autonomy support and need satisfaction in the motivation and well-being of gymnasts. Journal of Applied Sport Psychology. 2003; 15 (4) 372-390.';
const AFTER_APA = 'Wilkinson, R. G., & Pickett, K. E. (2009). Income inequality and social dysfunction. Annual Review of Sociology, 35, 493-511.';
const BEFORE_APA = 'Kass, R. E., & Raftery, A. E. (1995). Bayes factors. Journal of the American Statistical Association, 90, 773-795.';

describe('an organisation with its acronym in brackets opens an entry', () => {
  for (const [name, acr] of ORGS) {
    const org = `${name} (${acr})`;
    it(`${acr}: run of text after a journal-year entry, (n.d.)`, () => {
      const refs = parseReferences(`References\n${FAUL} ${org}. (n.d.). Retrieved from https://example.org/ ${AFTER_APA}\n`, 'apa');
      expect(refs).toHaveLength(3);
      expect(refs[0].year).toBe('2007');
      expect(refs[1].raw.startsWith(org)).toBe(true);
    });
    it(`${acr}: run of text after a page range, (2020)`, () => {
      const refs = parseReferences(`References\n${BEFORE_APA} ${org}. (2020). A report on things that matter. https://example.org/ ${AFTER_APA}\n`, 'apa');
      expect(refs.map((r) => r.year)).toEqual(['1995', '2020', '2009']);
    });
    it(`${acr}: own line`, () => {
      const refs = parseReferences(`References\n${BEFORE_APA}\n${org}. (2020). A report on things that matter. https://example.org/\n${AFTER_APA}\n`, 'apa');
      expect(refs.map((r) => r.year)).toEqual(['1995', '2020', '2009']);
      expect(refs[1].raw.startsWith(org)).toBe(true);
    });
    it(`${acr}: Harvard, no stop after the date`, () => {
      const refs = parseReferences(`References\nKass, R. E. and Raftery, A. E. (1995) Bayes factors. Journal of the American Statistical Association, 90, 773-795. ${org} (2020) A report on things that matter. Wilkinson, R. G. and Pickett, K. E. (2009) Income inequality. Annual Review of Sociology, 35, 493-511.\n`, 'harvard');
      expect(refs.map((r) => r.year)).toEqual(['1995', '2020', '2009']);
    });
  }
});

describe('a one-author Vancouver entry with its year after the journal', () => {
  for (const [name, before] of [['after a PubMed note', `${FAUL} [PubMed: 17695343]`], ['after a page range', FAUL]] as const) {
    it(name, () => {
      const refs = parseReferences(`References\n${before} ${GAGNE} Grolnick WS, Ryan RM, Deci EL. Inner resources for school achievement. Journal of Educational Psychology. 1991; 83 (4) 508.\n`, 'vancouver');
      const g = refs.find((r) => r.raw.startsWith('Gagné'));
      expect(g?.year).toBe('2003');
      expect(g?.authors.map((a) => a.lastName)).toEqual(['Gagné']);
    });
  }
  it('then an organisation with its acronym', () => {
    const refs = parseReferences(`References\n${FAUL} ${GAGNE} General Data Protection Regulation (GDPR). (n.d.). Retrieved from https://gdpr.eu/ Gerke, S, Minssen, T, Cohen, G. Artificial Intelligence in Healthcare. Academic Press; 2020. 295-336.\n`, 'apa');
    const g = refs.find((r) => r.raw.startsWith('Gagné'));
    expect(g?.year).toBe('2003');
    expect(g?.authors.map((a) => a.lastName)).toEqual(['Gagné']);
    expect(refs.some((r) => r.raw.startsWith('General Data Protection Regulation (GDPR)'))).toBe(true);
  });
});
