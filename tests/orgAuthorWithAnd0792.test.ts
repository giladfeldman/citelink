/**
 * An organisation whose name contains "and" ("Centers for Disease Control and Prevention",
 * "European Centre for Disease Prevention and Control"). Mechanism: the APA detector stops an
 * organisation run at "and" so that "(Smith and Jones, 2020)" stays two people; the organisation
 * was then read as two invented people ("Control and Prevention"), or dropped as a ';'-list
 * member. Found in 0.7.92 when the reference parser began keeping the whole organisation name:
 * the one link the old pair of errors happened to make was lost. One test per citation form; the
 * two-author controls must stay as they are. All text is invented.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';

const cite = (text: string): string[] =>
  detectCitations(text).map(c => `${(c.authors ?? []).map(a => a.raw).join('+')}|${c.year}|${c.citationStyle}`);

const CDC = 'Centers for Disease Control and Prevention';
const ECDC = 'European Centre for Disease Prevention and Control';

describe('an organisation named with "and" is one author', () => {
  it('the whole parenthesis', () => {
    expect(cite(`guidance (${CDC}, 2019) states`)).toEqual([`${CDC}|2019|parenthetical`]);
    expect(cite(`data (${ECDC}, 2020), by April`)).toEqual([`${ECDC}|2020|parenthetical`]);
  });
  it('after a signal phrase', () => {
    expect(cite(`risk (e.g., ${CDC}, 2020) here`)).toEqual([`${CDC}|2020|parenthetical`]);
  });
  it('with a page number', () => {
    expect(cite(`risk (${CDC}, 2020, p. 4) here`)).toEqual([`${CDC}|2020|parenthetical`]);
  });
  it('narrative', () => {
    expect(cite(`As shown by ${CDC} (2020), the risk is high.`)).toEqual([`${CDC}|2020|narrative`]);
  });
  it('narrative after "The"', () => {
    expect(cite(`The ${CDC} (2020) reported more.`)).toEqual([`${CDC}|2020|narrative`]);
  });
  it('as a member of a ";" list', () => {
    expect(cite(`infected (World Health Organization, 2020; ${CDC}, 2020). More.`))
      .toEqual(['World Health Organization|2020|parenthetical', `${CDC}|2020|parenthetical`]);
  });
});

describe('controls: people joined by "and" stay two authors', () => {
  it('(Smith and Jones, 2020)', () => {
    expect(cite('prior work (Smith and Jones, 2020) showed')).toEqual(['Smith+Jones|2020|parenthetical']);
  });
  it('(Johnson and Johnson, 2020)', () => {
    expect(cite('prior work (Johnson and Johnson, 2020) showed')).toEqual(['Johnson+Johnson|2020|parenthetical']);
  });
  it('narrative "Smith and Jones (2020)"', () => {
    expect(cite('As Smith and Jones (2020) showed, it holds.')).toEqual(['Smith+Jones|2020|narrative']);
  });
  it('a list of people', () => {
    expect(cite('work (Lee, 2019; Smith and Jones, 2020) showed')).toEqual(['Lee|2019|parenthetical', 'Smith+Jones|2020|parenthetical']);
  });
});

// The run may cross line breaks, so it must stop where an organisation name never goes. Found by
// the 0.7.92 corpus check: a heading line, a blank line, a sentence end or a stray identifier was
// taken into the "organisation", which swallowed a real two-person citation.
const flat = (text: string): string[] => cite(text).map(s => s.replace(/\s+/g, ' '));

describe('an organisation with "and" stops where a name cannot continue', () => {
  it('a heading line before a two-person narrative citation', () => {
    expect(flat('Attribution versus Mere Association\nCarlston and Skowronski (2005) have made the case.'))
      .toEqual(['Carlston+Skowronski|2005|narrative']);
  });
  it('a blank line before a two-person narrative citation', () => {
    expect(flat('Department of Psychology\n\nHolzman and Levis (1991) appear to agree.'))
      .toEqual(['Holzman+Levis|1991|narrative']);
  });
  it('a sentence end before the organisation', () => {
    expect(flat('It was published by Routledge. Centers for Disease Control and Prevention (2018) reported more.'))
      .toEqual([`${CDC}|2018|narrative`]);
  });
  it('an identifier token before the organisation', () => {
    expect(flat('see X12345_06 Office of Disease Prevention and Health Promotion (2020) for more.'))
      .toEqual(['Office of Disease Prevention and Health Promotion|2020|narrative']);
  });
  // A reference-list entry ("Name. (2020). Title.") is not a narrative citation; v0.7.91 detected
  // no organisation in that shape, and the first 0.7.92 build detected 213 of them on the corpus.
  it("a reference-list entry ending in the name's full stop is not a citation", () => {
    expect(flat(`${CDC}. (2020). A report title. Atlanta.`)).toEqual([]);
    expect(flat(`References

Office of Management and Budget. (2018). Budget. Washington.`)).toEqual([]);
    expect(flat('World Health Organization. (2020). A report title. Geneva.')).toEqual([]);
  });
  it('CONTROL a line break after a function word stays inside the name', () => {
    expect(flat('Figures from the Office of\nManagement and Budget (2018) show more.'))
      .toEqual(['Office of Management and Budget|2018|narrative']);
  });
  it('CONTROL "U.S." keeps its periods', () => {
    expect(flat('the U.S. Department of Health and Human Services (2005) says more.'))
      .toEqual(['U.S. Department of Health and Human Services|2005|narrative']);
  });
});

// Consult 2026-12-03 (Sonnet), both reproduced before the fix.
describe('consult members', () => {
  it('an organisation noun followed only by capitalised words is not an organisation', () => {
    expect(flat('Social Service Smith and Jones (2020) found that.')).not.toContain('Social Service Smith and Jones|2020|narrative');
    expect(flat('as noted by the Research Council Smith and Jones (2020).')).not.toContain('Council Smith and Jones|2020|narrative');
  });
  it('"(The Centers for … and Prevention, 2019)": the leading "The" is dropped inside a parenthesis', () => {
    expect(flat(`(The ${CDC}, 2019)`)).toEqual([`${CDC}|2019|parenthetical`]);
  });
  it('CONTROL names with a function word after the noun still pass', () => {
    expect(flat('as the Society for Personality and Social Psychology (2019) says.'))
      .toEqual(['Society for Personality and Social Psychology|2019|narrative']);
    expect(flat('(Psychological Association Task Force on Gender Identity and Gender Variance, 2009)'))
      .toEqual(['Psychological Association Task Force on Gender Identity and Gender Variance|2009|parenthetical']);
  });
});
