/**
 * An organisation citation links only to an entry by the same organisation (0.7.96).
 *
 * Mechanism: two organisation names were judged the same body when they shared two words, and
 * the words counted included the ones that name a kind of body ("Research", "Center",
 * "National", "Association", "Department") and function words ("of", "for"). So
 * "Pew Research Center (2014)" was linked to "Consumer Reports National Research Center. (2013)",
 * and "American Psychiatric Association" could stand for "American Psychological Association".
 *
 * Each cell lists one organisation entry and cites another (or the same) organisation with the
 * same year, and asks whether the citation is linked to that entry. Pairs that differ only in
 * their naming words must not link; the same body written fully, shortened, or with "U.S."/"US"
 * must still link.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { parseReferences } from '../src/referenceParser.js';
import { matchCitationsToReferences } from '../src/citationMatcher.js';

const linked = (cited: string, listed: string): boolean => {
  const refs = parseReferences(
    `References\nKass, R. E. (1995). Bayes factors. Journal of the American Statistical Association, 90, 773-795.\n${listed}. (2015). Annual report on things. Washington, DC: Author.\n`,
    'apa',
  );
  const cites = detectCitations(`Prior work reports this pattern (${cited}, 2015). Later work agrees (Kass, 1995).`);
  const m = matchCitationsToReferences(cites, refs, 'apa').find((x) => x.citation.year === '2015');
  return m?.status === 'matched' && (m.reference?.firstAuthorLastName || '').replace(/\.$/, '') === listed;
};

describe('different organisations that share only naming words do not link', () => {
  it.each([
    ['Pew Research Center', 'Consumer Reports National Research Center'],
    ['American Psychological Association', 'American Psychiatric Association'],
    ['World Health Organization', 'Pan American Health Organization'],
    ['National Institute of Mental Health', 'National Institute on Drug Abuse'],
    ['National Center for Education Statistics', 'National Center for Health Statistics'],
    ['U.S. Department of Education', 'U.S. Department of Labor'],
    ['Office for National Statistics', 'Swiss Federal Statistical Office'],
    ['Isle of Man Gambling Supervision Commission', 'UK Gambling Commission'],
    ['Open Science Framework', 'Open Science Collaboration'],
    ['American Board of Professional Psychology', 'Kentucky Board of Examiners of Psychology'],
    ['US Bureau of Economic Analysis', 'National Bureau of Economic Research'],
    ['Statistics New Zealand', 'New Zealand Qualifications Authority'],
    ['Pew Research Center', 'PRC Research Center'],
    ['DOE', 'Department of Justice'],
    ['NIMH', 'National Institute on Drug Abuse'],
    ['NBER', 'National Bureau of Statistics'],
    // A two-letter abbreviation stands only for the body it is known to name ("UK", "US"), and an
    // abbreviation alone spells the whole other name (0.7.96 review).
    ['UK', 'University of Kentucky'],
    ['US', 'University of Sydney'],
    ['WH', 'World Health Organization'],
    ['UK Health Security Agency', 'University of Kentucky Health Security Agency'],
    ['APA', 'American Psychological Association Task Force on Statistical Inference'],
    ['NIH', 'National Institutes of Health Office of Research Integrity'],
  ])('(%s, 2015) is not linked to %s', (cited, listed) => {
    expect(linked(cited, listed)).toBe(false);
  });
});

describe('the same organisation still links', () => {
  it.each([
    ['Pew Research Center', 'Pew Research Center'],
    ['American Psychological Association', 'American Psychological Association'],
    ['US Census Bureau', 'United States Census Bureau'],
    ['U.S. Census Bureau', 'U.S. Census Bureau'],
    ['Census Bureau', 'U.S. Census Bureau'],
    ['Ministry of Education', 'The Ministry of Education'],
    ['U.S. Bureau of Labor Statistics', 'Bureau of Labor Statistics'],
    ['National Institute of Mental Health', 'National Institute of Mental Health'],
    ['APA', 'American Psychological Association'],
    ['WHO', 'World Health Organization'],
    ['OECD', 'Organisation for Economic Co-operation and Development'],
    ['Department of Health', 'Department of Health and Human Services'],
    ['NIH Consensus Development Panel', 'National Institutes of Health Consensus Development Panel'],
    ['NICHD Early Child Care Research Network', 'National Institute of Child Health and Human Development Early Child Care Research Network'],
    ['US Bureau of Labor Statistics', 'United States Bureau of Labor Statistics'],
    ['DOJ', 'Department of Justice'],
    ['NBER', 'National Bureau of Economic Research'],
    ['HRSA', 'Health Resources and Services Administration'],
    ['ESRC', 'Economic and Social Research Council'],
    ['UK Health Security Agency', 'United Kingdom Health Security Agency'],
    ['EU Agency for Fundamental Rights', 'European Union Agency for Fundamental Rights'],
    // A joining word that could give a letter but does not ("and" in NIAAA), a name grown by one
    // word after its abbreviation ("and Prevention"), and a trailing kind of body (release corpus
    // comparison, 0.7.96).
    ['NIAAA', 'National Institute on Alcohol Abuse and Alcoholism'],
    ['NOAA', 'National Oceanic and Atmospheric Administration'],
    ['CDC', 'Centers for Disease Control and Prevention'],
    ['CDC', 'Center for Disease Control and Prevention'],
    ['DPP', 'Diabetes Prevention Program Research Group'],
  ])('(%s, 2015) is linked to %s', (cited, listed) => {
    expect(linked(cited, listed)).toBe(true);
  });
});
