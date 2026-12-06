/**
 * Classes found by the 0.7.95 second-model review (round 2, 2026-12-06), each a wrong value.
 *
 * 1. A wrapped journal line read as an organisation entry: "N Engl J Med. 2010 Mar 4;362" opened a
 *    reference of its own and the real entry lost its year. An organisation opener now needs words
 *    of two letters or more and no month after its year.
 * 2. A place or function word at the head of a name list was dropped wherever it stood, so "As shown
 *    by Ireland, Smith, and Lee (2001)" lost its first author ("To, Chan, and Lee" too). A country is
 *    now dropped only after a place preposition ("In Germany, ..."); "To" is a surname.
 * 3. The same-author year-list loop kept a place ("In Spain, Lee (2001, 2003)" keyed on Spain in the
 *    APA reader).
 * 4. A capitalised prose word inside a parenthesis was joined to the surname ("(Compare Lee, 2001)"
 *    keyed "compare lee"); a month too in one branch.
 * 5. A DOI citation took its year from the last reference with that DOI, the matcher the first.
 * 6. "Smith Jr. 2001" read as an organisation.
 * 7. A title opening in lowercase ("2016 ggplot2: ...", "2016 mRNA levels"): the authors ran on into the
 *    title and the journal was read as the title (already so in 0.7.94).
 * Controls: organisation entries, a no-stop entry, places after "in"/"across"/"the United States",
 * two-word surnames, "Box", and a numbered list stay as they were.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';
import { parseReferences } from '../src/referenceParser.js';
import { detectDoiCitations } from '../src/doiCitationDetector.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const authors = (detect: (t: string) => Array<{ authors: Array<{ normalized: string }>; year: string }>, t: string) =>
  detect(t).map((c) => `${c.authors.map((a) => a.normalized).join('+')}|${c.year}`);
const refs = (t: string) => parseReferences(t, 'vancouver').map((r) => `${r.authors.map((a) => a.lastName).join(';')}|${r.year}|${r.isGroupAuthor}`);

describe('1. a wrapped journal line is no organisation entry', () => {
  it('"N Engl J Med. 2010 Mar 4;362" stays in its entry', () =>
    expect(refs('References\n\nSmith AB, Jones C. A long title that wraps across the\nN Engl J Med. 2010 Mar 4;362(9):1-9.\nWu A, Li B. 2012 Another study. Nature 3, 4-5.\n'))
      .toEqual(['Smith;Jones|2010|false', 'Wu;Li|2012|false']));
  it('control: organisation entries are still their own references', () =>
    expect(refs('References\n1.\n2.\n3.\n\nCote J, Clobert J. 2007 Social personalities. Proc. R. Soc. B 274, 383-390.\nTruven Health Analytics. 2016 Truven health poll: fewer Americans eating meat. Business Wire.\nWickham H. 2016 Ggplot2: elegant graphics. Springer.\n'))
      .toEqual(['Cote;Clobert|2007|false', 'Truven Health Analytics|2016|true', 'Wickham|2016|false']));
});

describe('2-3. a place or function word heads a list only as prose', () => {
  const CASES: Array<[string, string[]]> = [
    ['As shown by Ireland, Smith, and Lee (2001), it works.', ['ireland+smith+lee|2001']],
    ['As shown by To, Chan, and Lee (2018), it works.', ['to+chan+lee|2018']],
    ['To, Chan, and Lee (2018) showed it.', ['to+chan+lee|2018']],
    ['In Spain, Lee (2001, 2003) found it.', ['lee|2001', 'lee|2003']],
    // controls
    ['In Germany, Smith, and Lee (2001) found it.', ['smith+lee|2001']],
    ['Across Germany, Smith, Kim, and Lee (2001) found it.', ['smith+kim+lee|2001']],
    ['In the United States, Smith, Kim, and Lee (2001) found it.', ['smith+kim+lee|2001']],
    ['According to, Smith, Kim, and Lee (2001) it is.', ['smith+kim+lee|2001']],
    ['While in Spain, Roco et al. (2015) found it.', ['roco+et al|2015']],
  ];
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [t, want] of CASES) it(`${d}: ${t}`, () => expect(authors(detect, t)).toEqual(want));
  }
});

describe('4. a prose word inside the parenthesis is no part of the surname', () => {
  const CASES: Array<[string, string[]]> = [
    ['Prior work (Compare Lee, 2001) shows.', ['lee|2001']],
    ['Prior work (Source Lee 2001) shows.', ['lee|2001']],
    ['Prior (Using Lee et al., 2001; Following Kim, 2003) shows.', ['lee+et al|2001', 'kim|2003']],
    ['Prior work (June Lee, 2001) shows.', ['lee|2001']],
    // controls
    ['Prior (Levy Karin et al. 2020) shows.', ['levy karin+et al|2020']],
    ['Prior (Schmid Mast, 2004) shows.', ['schmid mast|2004']],
    ['Prior (Box & Jenkins, 1976) shows.', ['box+jenkins|1976']],
  ];
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [t, want] of CASES) it(`${d}: ${t}`, () => expect(authors(detect, t)).toEqual(want));
  }
});

describe('5. a DOI citation takes the year of the reference the matcher takes', () => {
  it('the first of two references sharing a DOI', () => {
    const t = 'Body text cites doi:10.1234/abc here.\n\nReferences\n\n';
    const shared = [{ doi: '10.1234/abc', year: '2010', authors: [] }, { doi: '10.1234/abc', year: '2008', authors: [] }] as never[];
    expect(detectDoiCitations(t, shared, t.indexOf('References')).map((c) => c.year)).toEqual(['2010']);
  });
});

describe('6. a name suffix is a person', () => {
  it('"Smith Jr. 2001" is Smith, no organisation', () =>
    expect(refs('References\n\n1. Smith Jr. 2001 Title of the thing. Journal 3, 4.\n')).toEqual(['Smith|2001|false']));
});

describe('7. a title that opens in lowercase', () => {
  const one = (e: string) => { const r = parseReferences(`References

1. ${e}
`, 'vancouver')[0]; return [r.authors.map((a) => a.lastName), r.year, r.title, r.isGroupAuthor]; };
  it('one author with initials', () => expect(one('Wickham H. 2016 ggplot2: elegant graphics for data analysis. Springer.')).toEqual([['Wickham'], '2016', 'ggplot2: elegant graphics for data analysis', false]));
  it('two authors', () => expect(one('Lee J, Kim K. 2016 mRNA levels in cells. Nature 3, 4-5.')).toEqual([['Lee', 'Kim'], '2016', 'mRNA levels in cells', false]));
  it('et al.', () => expect(one('Hou K et al. 2022 microbiota in health. Signal Transduct. 7, 135.')).toEqual([['Hou'], '2022', 'microbiota in health', false]));
  it('a full name is kept as written, no organisation', () => expect(one('Hadley Wickham. 2016 ggplot2: elegant graphics for data analysis. Springer.')).toEqual([['Hadley Wickham'], '2016', 'ggplot2: elegant graphics for data analysis', false]));
  it('control: a Vancouver entry with "suppl" after the year keeps its author and title', () => expect(one('Smith J. A study of things. Lancet. 2010 suppl 2:3-4.')).toEqual([['Smith'], '2010', 'A study of things', false]));
});

describe('7b. a full name with a lowercase title starts its own entry (d-706a8e)', () => {
  const list = (mid: string) => refs(`References

Cote J, Clobert J. 2007 Social personalities. Proc. R. Soc. B 274, 383-390.
${mid}
Wu A, Li B. 2012 Another study. Nature 3, 4-5.
`);
  it('"Hadley Wickham. 2016 ggplot2: ..." after another entry', () =>
    expect(list('Hadley Wickham. 2016 ggplot2: elegant graphics for data analysis. Springer.'))
      .toEqual(['Cote;Clobert|2007|false', 'Hadley Wickham|2016|false', 'Wu;Li|2012|false']));
  it('"John Smith. 2016 mRNA levels ..." after another entry', () =>
    expect(list('John Smith. 2016 mRNA levels in cells. Nature 3, 4-5.'))
      .toEqual(['Cote;Clobert|2007|false', 'John Smith|2016|false', 'Wu;Li|2012|false']));
  // The author-year reader merged the same entry into the one before it (the shape d-706a8e names).
  const apaList = (mid: string) => parseReferences(`References

Cote J, Clobert J. 2007 Social personalities. Proc. R. Soc. B 274, 383-390.
${mid}
Lee J, Kim K. 2016 mRNA levels in cells. Nature 3, 4-5.
Wu A, Li B. 2012 Another study. Nature 3, 4-5.
`, 'apa').map((r) => `${r.authors[0]?.lastName.replace(/\.$/, '')}|${r.year}`);
  it('author-year reader: "Hadley Wickham. 2016 ggplot2: ..." is an entry of its own', () =>
    expect(apaList('Hadley Wickham. 2016 ggplot2: elegant graphics for data analysis. Springer.'))
      .toEqual(['Cote|2007', 'Hadley Wickham|2016', 'Lee|2016', 'Wu|2012']));
  // A short list, where the author-year reader does no line joining: the case d-706a8e names.
  const shortApa = (t: string) => parseReferences(`References\n\n${t}\n`, 'apa').map((r) => `${r.authors[0]?.lastName.replace(/\.$/, '')}|${r.year}`);
  it('author-year reader, two entries: "Hadley Wickham. 2016 ..." + "Lee J, Kim K. 2016 ..."', () =>
    expect(shortApa('Hadley Wickham. 2016 ggplot2: elegant graphics for data analysis. Springer.\nLee J, Kim K. 2016 mRNA levels in cells. Nature 3, 4-5.'))
      .toEqual(['Hadley Wickham|2016', 'Lee|2016']));
  it('author-year reader, two entries: "Wu A, Li B. 2012 ..." + "Hou K et al. 2022 ..."', () =>
    expect(shortApa('Wu A, Li B. 2012 Another study. Nature 3, 4-5.\nHou K et al. 2022 microbiota in health. Signal Transduct. 7, 135.'))
      .toEqual(['Wu|2012', 'Hou|2022']));
  it('control: an APA entry with a wrapped title stays one entry', () =>
    expect(shortApa('Smith, A. B. (2010). A long title that wraps\nacross two lines. Journal of Things, 3, 4-5.'))
      .toEqual(['Smith|2010']));
  for (const style of ['apa', 'vancouver'] as const) {
    it(`control (${style}): a journal line under an unfinished title stays in its entry`, () =>
      expect(parseReferences(`References

Smith, A. (2010). A long title that wraps across the
Social Psychology. 2010 special issue on stuff, 3, 4-5.
Wu, A. (2012). Another study. Nature, 3, 4-5.
Kim, B. (2014). A third study of things. Science, 5, 6-7.
`, style).map((r) => r.year)).not.toContain(undefined));
  }
  it('control (apa): a journal line under an unfinished title opens no entry', () =>
    expect(parseReferences(`References

Smith, A. (2010). A long title that wraps across the
Social Psychology. 2010 special issue on stuff, 3, 4-5.
Wu, A. (2012). Another study. Nature, 3, 4-5.
Kim, B. (2014). A third study of things. Science, 5, 6-7.
`, 'apa').map((r) => r.authors[0]?.lastName)).toEqual(['Smith', 'Wu', 'Kim']));
  for (const tail of ['2010 suppl 2:3-4.', '2010 in press.']) {
    it(`control: a wrapped journal line "Science Advances. ${tail}" stays in its entry`, () =>
      expect(refs(`References

Smith AB, Jones C. A long title that wraps across the
Science Advances. ${tail}
Wu A, Li B. 2012 Another study. Nature 3, 4-5.
`)).toEqual(['Smith;Jones|2010|false', 'Wu;Li|2012|false']));
  }
});
