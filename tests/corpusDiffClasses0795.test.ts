/**
 * Classes found by the 0.7.95 corpus diff against 0.7.94 (8,806 papers, 2026-12-06), each a value
 * 0.7.94 read right and the first 0.7.95 build read wrong.
 *
 * 1. A two-word name in a ';' list member with a line break before or inside it kept only its last
 *    word ("(European\r\nUnion, 2009; ...)" -> union; "2005;\r\nSchmid Mast, 2002" -> mast;
 *    "(gender equality;\r\nWorld Bank, 2015)" -> bank). 45 citations.
 * 2. The same member with plain spaces was typed 'single', not 'group_full' as in its own
 *    parenthesis ("(Hall, 2005; World Bank, 2015)"). 172 citations.
 * 3. The surname See opening a narrative comma list was dropped as a lead word: "See, Petty, and
 *    Fabrigar (2008)" -> petty+fabrigar.
 * 4. A group or a construct before an et-al member was read as its first author: "(e.g., Southern
 *    Italians, Latrofa et al., 2009)", "(e.g., Left-wing Authoritarianism, Conway et al., 2018)".
 * 5. An organisation's own article counted as a title lead word, so its head was cut: "The
 *    President's Council of Advisors ..." -> "Council of Advisors ...", "The North American Society
 *    of ..." -> "Society of ...".
 * Controls: a two-word surname before co-authors ("Dores Cruz, Thielmann et al."), a surname ending
 * in -ans ("Lloyd Evans"), "see Petty and Fabrigar", a title gerund before an organisation, and two
 * names a page break brought together ("Blakeslee\n\nShapiro, Lu et al.") stay apart.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';
import { maskRepeatedPageLines } from '../src/citationDetector.js';
import { parseReferences } from '../src/referenceParser.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const keys = (detect: (t: string) => Array<{ authors: Array<{ normalized: string }>; year: string }>, t: string) =>
  detect(t).map((c) => `${c.authors.map((a) => a.normalized).join('+')}|${c.year}`);

describe('1. a line break in a two-word list member keeps both words', () => {
  const CASES: Array<[string, string]> = [
    ['flee (European\r\nUnion, 2009; Human Rights Watch, 2009). It', 'european union|2009'],
    ['more (Hall, 2005;\r\nSchmid Mast, 2002) and', 'schmid mast|2002'],
    ['the (gender equality;\r\nWorld Bank, 2015), and', 'world bank|2015'],
    ['more (Hall, 2005;\nStatistics\nCanada, 2017) and', 'statistics canada|2017'],
  ];
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [t, want] of CASES) it(`${d}: ${JSON.stringify(t)}`, () => expect(keys(detect, t)).toContain(want));
  }
  it('control: two names a page break brought together stay apart', () =>
    expect(keys(detectCitations, 'models (Blakeslee & McCourt, 1999; Blakeslee\n\nShapiro, Lu et al., 2005; Dakin & Bex, 2003).'))
      .not.toContain('blakeslee shapiro+lu+et al|2005'));
  it('control: a line break before co-authors joins nothing', () =>
    expect(keys(detectCitations, 'models (Dakin & Bex, 2003; Blakeslee\nShapiro, Lu et al., 2005).'))
      .not.toContain('blakeslee shapiro+lu+et al|2005'));
});

describe('2. a two-word list member is typed as in its own parenthesis', () => {
  it('(Hall, 2005; World Bank, 2015)', () => {
    const own = detectCitations('x (World Bank, 2015) y')[0].type;
    const member = detectCitations('x (Hall, 2005; World Bank, 2015) y').find((c) => c.year === '2015')!.type;
    expect([own, member]).toEqual(['group_full', 'group_full']);
  });
});

describe('3. the surname See opening a narrative list', () => {
  const CASES: Array<[string, string]> = [
    ['For example, See, Petty, and Fabrigar (2008) measured it.', 'see+petty+fabrigar|2008'],
    ['See, Petty, and Fabrigar (2008, 2010) measured it.', 'see+petty+fabrigar|2010'],
    // control: a lead-in "see"
    ['For example, see Petty and Fabrigar (2008).', 'petty+fabrigar|2008'],
  ];
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [t, want] of CASES) it(`${d}: ${t}`, () => expect(keys(detect, t)).toContain(want));
  }
});

describe('4. a group or construct before an et-al member is no author', () => {
  const CASES: Array<[string, string[]]> = [
    ['other members (e.g., homosexuals, Cadinu et al., 2009; Southern Italians, Latrofa et al., 2009). Finally', ['cadinu+et al|2009', 'latrofa+et al|2009']],
    ['within the Left\r\n(e.g., Left-wing Authoritarianism, Conway et al., 2018;\r\nCostello et al., 2022), assessments', ['conway+et al|2018', 'costello+et al|2022']],
    ['x (Lee, 2001; Asian Americans, Kim & Park, 2010) y', ['lee|2001', 'kim+park|2010']],
    // controls: two-word surnames
    ['x (Lee, 2001; Dores Cruz, Thielmann et al., 2021) y', ['lee|2001', 'dores cruz+thielmann+et al|2021']],
    ['x (Lee, 2001; Lloyd Evans, Kim & Park, 2010) y', ['lee|2001', 'lloyd evans+kim+park|2010']],
  ];
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [t, want] of CASES) it(`${d}: ${t}`, () => expect(keys(detect, t)).toEqual(want));
  }
});

describe('5. an organisation keeps its head after its article', () => {
  const CASES: Array<[string, string]> = [
    ["concepts. The President's Council of Advisors on Science and Technology (2012) recently identified", "president's council of advisors on science and technology|2012"],
    ['by the Task Force of The European Society of Cardiology and The North American Society of Pacing and Electrophysiology (1996). To', 'north american society of pacing and electrophysiology|1996'],
    // control: a title's gerund before the organisation is still cut
    ['Reducing Avoidance Centers for Disease Control and Prevention (2011) says', 'centers for disease control and prevention|2011'],
  ];
  for (const [t, want] of CASES) it(t, () => expect(keys(detectCitations, t)).toContain(want));
});

/**
 * 6. Page furniture in CRLF text (d-0d70df, 10.1525/collabra.117108): a running head two lines
 *    from its page break counted as away from it, because each half of a CRLF counted as a line;
 *    and a short running head ("Collabra: Psychology", under the 30-character floor) was never
 *    furniture. Its last word was read as the author of the "et al., 2021)" that opened the next
 *    page. Controls: a short repeated line with a year, and one never at a page break, stay text.
 */
describe('6. page furniture in CRLF text', () => {
  const page = (body: string, head: string) => `${body}\r\n\r\n${head}\r\n\r\n\f`;
  const SHORT = 'Collabra: Psychology';
  const LONG = 'Making Judgments of Learning Either Enhances or Impairs Memory';
  it('a short running head is masked; its word is no author of the next page\'s "et al."', () => {
    // As in the paper: the long title head opens every page, the short journal head closes it.
    const t = page('First page text ends here.', SHORT) + `${LONG}\r\n\r\n`
      + page('Second page text ends here.', SHORT)
      + `${LONG}\r\n\r\net al., 2021), and more text (Lee, 2001).\r\n\r\n${SHORT}\r\n\r\n\f${LONG}\r\n\r\nEnd.`;
    for (const detect of [detectCitations, detectHarvardCitations]) {
      expect(keys(detect, t)).toEqual(['lee|2001']);
    }
  });
  it('a long running head two CRLF lines from its page break is masked', () => {
    const t = [1, 2, 3].map((n) => `Body ${n} text.\r\n\r\n${LONG} Smith et al. (2020)\r\n\r\n\f`).join('') + 'End (Kim, 2005).';
    expect(maskRepeatedPageLines(t)).not.toContain('Smith');
  });
  it('control: a short repeated line with a year stays text', () => {
    const t = [1, 2, 3].map((n) => `Body ${n}.\r\n\r\nSee Lee (2001)\r\n\r\n\f`).join('');
    expect(maskRepeatedPageLines(t)).toBe(t);
  });
  it('control: a short repeated line never at a page break stays text', () => {
    const t = 'Intro.\r\n\r\n' + [1, 2, 3].map((n) => `Results and Discussion\r\nBody ${n} line one.\r\nline two.\r\nline three.\r\n`).join('') + '\r\n\r\n\fEnd.';
    expect(maskRepeatedPageLines(t)).toBe(t);
  });
});

/**
 * 7. A look-behind over a run of spaces tried at every position (the enumerator pattern and the
 *    reference-list split patterns of 0.7.95) rescanned the whole run from each space in it: time
 *    grew with the square of the run. 400 pages with a 5,000-space line took tens of seconds.
 */
describe('7. long runs of spaces read in linear time', () => {
  const t = ('\fA Running Title Of This Fictional Paper (Orvik, 2020)\nText with a claim (Lee, 2001) here.\n'
    + ' '.repeat(5000) + '\n\n      \n').repeat(400);
  it('both readers and the reference reader', () => {
    const s = Date.now();
    detectCitations(t);
    detectHarvardCitations(t);
    parseReferences(`References\n\n${t}`, 'apa');
    expect(Date.now() - s).toBeLessThan(8000);
  }, 120000);
});
