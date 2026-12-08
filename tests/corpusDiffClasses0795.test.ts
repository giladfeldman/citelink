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
import { cpuMs } from './cpuTime.js';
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
    expect(cpuMs(() => {
      detectCitations(t);
      detectHarvardCitations(t);
      parseReferences(`References\n\n${t}`, 'apa');
    })).toBeLessThan(8000);
  }, 120000);
});

/**
 * 8. Found by the second corpus diff against 0.7.94 (2026-12-06): a value 0.7.94 read and a
 *    0.7.95 build lost, or neither read.
 *    a. A narrative citation's note longer than 80 characters (a quoted definition) or holding a
 *       short parenthesis with no year ("volume 56 (3)") lost its citation.
 *    b. A ';' list continued after a page of body text, its "(" more than 600 characters back:
 *       the lost-"(" restore looked back only 600 characters, put a "(" inside the list and cut
 *       off a member.
 *    c. A space or a line break between "(" and its year ("Roese and Hur (\n1997)") was read by
 *       neither reader, nor by 0.7.94.
 *    Controls: a note with a cited year in an inner parenthesis still reads that citation; a note
 *    that never closes reads nothing; a lone "(\n2001)" after a common word stays text.
 */
describe('8. notes, long continued lists and a space after "("', () => {
  const body = 'word '.repeat(200).slice(0, 800);
  const CASES: Array<[string, string, string[]]> = [
    ['long quoted note', 'as Nisbett and Wilson (1977, "the influence of a global evaluation on evaluations of individual attributes of a person," p. 250) argued.', ['nisbett+wilson|1977']],
    ['short inner parenthesis in a note', 'as Fredrickson (2001, in volume 56 (3), page 218) showed.', ['fredrickson|2001']],
    ['list continued after a page of text', `Prior (Hafner, 2012; ${body}.\r\n\r\n1993; McEleney & Byrne, 2006; Lee, 1997; Roese & Olson, 1997; Su, 2011). Next.`,
      ['hafner|2012', 'mceleney+byrne|2006', 'lee|1997', 'roese+olson|1997', 'su|2011']],
    ['the same with a line break in a member', `Prior (Hafner, 2012; ${body}.\r\n\r\n1993; McEleney & Byrne, 2006; Roese & Hur,\r\n1997; Roese & Olson, 1997; Su, 2011). Next.`,
      ['hafner|2012', 'mceleney+byrne|2006', 'roese+hur|1997', 'roese+olson|1997', 'su|2011']],
    ['line break after "("', 'Prior work by Roese and Hur (\r\n1997). Next.', ['roese+hur|1997']],
    ['space after "(" with a locator', 'Prior work by Roese and Hur ( 1997, p. 3). Next.', ['roese+hur|1997']],
    ['line break after "(" before a ; list', 'Lee et al. (\r\n2001; Kim, 2003) found', ['lee+et al|2001', 'kim|2003']],
    ['control: inner parenthesis with a cited year', 'as Lee (2001, see Kim (2005) for more) showed.', ['kim|2005']],
    ['control: a note that never closes', 'as Lee (2001, a note that goes on and on with no end but no stop in the middle and it continues', []],
    ['control: a lone year after a common word', 'the study (\n2001) showed', []],
  ];
  for (const [name, detector] of Object.entries(DETECTORS)) {
    for (const [label, text, want] of CASES) {
      it(`${name}: ${label}`, () => expect(keys(detector, text)).toEqual(want));
    }
  }
});

/**
 * 9. A ';'-list member with a sentence of prose before its name: a footnote and a page end the
 *    text extraction put inside the list ("(Dolls, Doerrenberg," + "* First author. ...
 *    paper." + page break + "Peichl & Stichnoth, 2018; ...)"). The cut points after which a
 *    member may start had no sentence end, so the member was lost; 0.7.94 read it only because
 *    the unmasked running head ended the prose. Controls: "et al." and an initial end no
 *    sentence; a member with no prose reads as before.
 */
describe('9. prose ending in a sentence before a list member', () => {
  const PAGE = '\r\n\r\n\f      \r\n\r\n      \r\n\r\n';
  const CASES: Array<[string, string, string[]]> = [
    ['footnote and page break', `retired (Dolls, Doerrenberg,\r\n* First author. Dept of Psychology.${PAGE}Peichl & Stichnoth, 2018; Leimgruber, 2012). Here`, ['peichl+stichnoth|2018', 'leimgruber|2012']],
    ['a sentence and a line break', 'retired (Dolls, Doerrenberg,\r\nWe thank them.\r\nPeichl & Stichnoth, 2018; Leimgruber, 2012). Here', ['peichl+stichnoth|2018', 'leimgruber|2012']],
    ['a sentence on the same line', 'shown (see the review. Lee, 2001; Kim, 2003) here', ['lee|2001', 'kim|2003']],
    ['control: et al. ends no sentence', 'shown (Lee et al. Park, 2001; Kim, 2003) here', ['kim|2003']],
    ['control: a plain list', 'shown (Lee, 2001; Kim & Park, 2003) here', ['lee|2001', 'kim+park|2003']],
  ];
  for (const [name, detector] of Object.entries(DETECTORS)) {
    for (const [label, text, want] of CASES) {
      it(`${name}: ${label}`, () => expect(keys(detector, text)).toEqual(want));
    }
  }
});

/**
 * 10. A ';'-list member of two names with a comma before "and" or "&" ("Friedman, and Pekrun,
 *    2009") was dropped by the APA reader, which allowed that comma in a standalone parenthesis and
 *    in a list member of three or more names but not in a two-name member; the Harvard reader read
 *    it (present in 0.7.94). The sentence-end cut point of section 9 brought it out: in a list a
 *    footnote interrupts ("Elliot, Maier, Binser," footnote "... The Netherlands." "Friedman, and
 *    Pekrun, 2009)") the member after the footnote is now that two-name member, where 0.7.94 cut
 *    after "and" and read "Pekrun, 2009".
 */
describe('10. a two-name list member with a comma before "and"', () => {
  const CASES: Array<[string, string, string[]]> = [
    ['", and"', 'shown (Lee, 2001; Friedman, and Pekrun, 2009). Then', ['lee|2001', 'friedman+pekrun|2009']],
    ['", &"', 'shown (Lee, 2001; Friedman, & Pekrun, 2009). Then', ['lee|2001', 'friedman+pekrun|2009']],
    ['after a lead-in', 'shown (versus gray; Friedman, and Pekrun, 2009). Then', ['friedman+pekrun|2009']],
    ['after a footnote inside the list', 'back (versus gray; Elliot, Maier, Binser,\r\n\r\nThis research was supported by a grant on Affect\r\nRegulation.\r\nCorresponding author at: Department of Psychology, University of Amsterdam,\r\nWeesperplein 4, 1018 XA Amsterdam, The Netherlands.\r\n\r\nFriedman, and Pekrun, 2009). These', ['friedman+pekrun|2009']],
    ['control: no comma', 'shown (Lee, 2001; Friedman and Pekrun, 2009). Then', ['lee|2001', 'friedman+pekrun|2009']],
    ['control: three names', 'shown (Lee, 2001; Kim, Friedman, and Pekrun, 2009). Then', ['lee|2001', 'kim+friedman+pekrun|2009']],
  ];
  for (const [name, detector] of Object.entries(DETECTORS)) {
    for (const [label, text, want] of CASES) {
      it(`${name}: ${label}`, () => expect(keys(detector, text)).toEqual(want));
    }
  }
});

/**
 * 11. Second-model review of the comparison fixes (2026-12-06).
 *  a. A citation inside a narrative citation's note ("Lee (2001, see also Smith, 2005)") was read
 *     by the Harvard reader but not by the author-year reader, which took the note as part of the
 *     narrative and dropped the citation inside it as contained (present in 0.7.94).
 *  b. A lowercase abbreviation ending in a stop counted as a sentence end (section 9), so the name
 *     before it was cut off: "(Lee, 2002; Smith vs. Jones, 2001)" read Jones 2001.
 */
describe('11a. a citation inside a narrative note', () => {
  const CASES: Array<[string, string[]]> = [
    ['Lee (2001, see also Smith, 2005) held.', ['lee|2001', 'smith|2005']],
    ['Lee (2001, cf. Smith, 2005) held.', ['lee|2001', 'smith|2005']],
    ['Lee (2001, p. 5, and the replication by Smith, 2005, in the same samples) held.', ['lee|2001', 'smith|2005']],
    ['Lee (2001, replicated by Smith & Kim, 2005) held.', ['lee|2001', 'smith+kim|2005']],
    ['Lee (2001, as cited in Kim, 2005) held.', ['lee|2001', 'kim|2005']],
    ['control: Lee (2001, Study 2, N = 2005) held.', ['lee|2001']],
    ['control: Lee (2001, pp. 1999-2005) held.', ['lee|2001']],
    ['control: Merida-Lopez and Rey (2017) held.', ['meridalopez+rey|2017']],
    ['control: Lee (2001, 2005) held.', ['lee|2001', 'lee|2005']],
  ];
  for (const [name, detector] of Object.entries(DETECTORS)) {
    for (const [text, want] of CASES) {
      it(`${name}: ${text}`, () => expect(keys(detector, text.replace(/^control: /, ''))).toEqual(want));
    }
  }
});

describe('11b. a lowercase abbreviation ends no sentence', () => {
  const CASES: Array<[string, string[]]> = [
    ['It held (Lee, 2002; Smith vs. Jones, 2001). Then.', ['lee|2002']],
    ['It held (Lee, 2002; Smith et al. vs. Jones, 2001). Then.', ['lee|2002']],
    ['It held (Lee, 2002; Smith resp. Jones, 2001). Then.', ['lee|2002']],
    ['control: It held (Lee, 2002; see the review. Jones, 2001). Then.', ['lee|2002', 'jones|2001']],
  ];
  for (const [name, detector] of Object.entries(DETECTORS)) {
    for (const [text, want] of CASES) {
      it(`${name}: ${text}`, () => expect(keys(detector, text.replace(/^control: /, ''))).toEqual(want));
    }
  }
});
