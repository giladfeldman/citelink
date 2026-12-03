/**
 * Reference-list boundaries (0.7.92). Mechanism: the list is cut into entries by line-shape rules
 * that misread some entries -- a filter for author biographies, a section-end word, an undated
 * organisation line, a printed list number placed before a continuation, a heading word that is
 * also a body-section title. One test per member; all entries are invented.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences, findReferenceSectionStart } from '../src/referenceParser.js';
import type { CitationStyleType } from '../src/types.js';

function refsOf(section: string, style: CitationStyleType) {
  return parseReferences(`Body text.\n\nReferences\n\n${section}\n`, style);
}

describe('d-836380: an entry is not read as an author biography or a section end', () => {
  it('"Surname MD et al. (2018)" (MD = initials, not the degree)', () => {
    const refs = refsOf('Casel M et al. (2021) Globalization and outcomes. Journal of Science 61, 86-111.\nCatta MD et al. (2018) Manipulation testing based on density. The Stata Journal 18, 234-61.\nCava C and Ferw J (2023) How conflict generates support. The Journal of Politics 85, 19-33.', 'harvard');
    expect(refs.map(r => r.firstAuthorLastName)).toEqual(['Casel', 'Catta', 'Cava']);
  });
  it('"Surname RN and Other K (2019)"', () => {
    const refs = refsOf('Casel M et al. (2021) Globalization and outcomes. Journal of Science 61, 86-111.\nSmit RN and Jone K (2019) Nursing workloads in wards. Journal of Care 3, 1-9.\nCava C and Ferw J (2023) How conflict generates support. The Journal of Politics 85, 19-33.', 'harvard');
    expect(refs.map(r => r.firstAuthorLastName)).toEqual(['Casel', 'Smit', 'Cava']);
  });
  it('an organisation named with a section word ("Ethics Committee …")', () => {
    const refs = refsOf('Adams, B. (2019). A first title here. Journal of Things, 2, 1-9.\nEthics Committee of the Example Society. (2019). Guidelines for research. Example Society.\nZane, C. (2020). A last title here. Journal of Things, 3, 1-9.', 'apa');
    expect(refs.map(r => r.firstAuthorLastName)).toEqual(['Adams', 'Ethics Committee of the Example Society', 'Zane']);
  });
  it('a real biography after the list still ends it', () => {
    const refs = refsOf('Adams, B. (2019). A first title here. Journal of Things, 2, 1-9.\nZane, C. (2020). A last title here. Journal of Things, 3, 1-9.\n\nRavi S. Ramani PhD received his doctorate from the University of Somewhere in 2015.', 'apa');
    expect(refs).toHaveLength(2);
  });
});

describe("d-d40a62: the article's own citation line is not a reference", () => {
  it('"Cite this article: …" after the list', () => {
    const refs = refsOf('Adams B (2019) A first title here. Journal of Things 2, 1-9.\nZane C (2020) A last title here. Journal of Things 3, 1-9.\n\nCite this article: Owen G, Pratt M (2024). Our own paper. Journal of Politics 54, 892-916. https://doi.org/10.1017/x', 'harvard');
    expect(refs.map(r => r.firstAuthorLastName)).toEqual(['Adams', 'Zane']);
  });
});

describe('d-cbaf3d: undated and forthcoming entries are their own entries', () => {
  const LIST = 'Smith, J. A. (2020). A study of things. Journal of Things, 12(3), 45-67.\nWorld Health Organization. (n.d.). Mental health facts. https://www.who.int/x\nJones, B. (in press). Forthcoming work on stuff. Psychological Science.';
  it('an organisation (n.d.) line and an (in press) line', () => {
    const refs = refsOf(LIST, 'apa');
    expect(refs.map(r => r.year)).toEqual(['2020', 'n.d.', 'in press']);
    expect(refs[1].firstAuthorLastName).toBe('World Health Organization');
  });
  it('an organisation without an organisation keyword', () => {
    const refs = refsOf('Smith, J. A. (2020). A study of things. Journal of Things, 12(3), 45-67.\nOpen Science Framework. (n.d.). About the platform. https://osf.io/x\nJones, B. (2021). Another work on stuff. Psychological Science, 3, 1-9.', 'apa');
    expect(refs).toHaveLength(3);
  });
  it('the source is the journal, not the title', () => {
    expect(refsOf(LIST, 'apa')[0].source).toBe('Journal of Things');
  });
});

describe('d-510120: a list number before a continuation fragment', () => {
  it('is merged back into the entry it continues', () => {
    const refs = refsOf('1. Newm GE, Bloo P. 2014 Value judgments and the self. Personal. Soc. Psychol. Bull. 40, 203–216.\n2. Schle RJ, Hick JA. 2011 Feeling like you know who you are. Personal.\n3. Soc. Psychol. Bull. 37, 745–756. (doi:10.5555/0000111122223333)\n4. Strom N, Knob J. 2017 The true self. Perspect. Psychol. Sci. 12, 551–560.', 'vancouver');
    expect(refs).toHaveLength(3);
    expect(refs[1].firstAuthorLastName).toBe('Schle');
    expect(refs[1].volume).toBe('37');
    expect(refs[1].doi).toBe('10.5555/0000111122223333');
  });
  it('a numbered entry with no year but its own author is not merged', () => {
    const refs = refsOf('1. Newm GE. 2014 Value judgments and the self. Personal. Bull. 40, 203–216.\n2. Hall K. Coding the genome. Genome Res. 29, 1–9.', 'vancouver');
    expect(refs).toHaveLength(2);
  });
});

describe('Royal Society format: "Authors. YEAR Title."', () => {
  it('authors, year and title are separated', () => {
    const refs = refsOf('1. Newm GE, Bloo P, Knob J. 2014 Value judgments and the true self. Personal. Soc. Psychol. Bull. 40, 203–216.\n2. Hall K. 2019 Coding the genome. Genome Res. 29, 1–9.', 'vancouver');
    expect(refs[0].allAuthorLastNames).toEqual(['Newm', 'Bloo', 'Knob']);
    expect(refs[0].year).toBe('2014');
    expect(refs[0].title).toBe('Value judgments and the true self');
  });
});

describe('a DOI broken by a space', () => {
  it('after the slash', () => {
    expect(refsOf('1. Newm GE. 2014 Value judgments. Bull. 40, 203–216. (doi:10.5555/ 0000444455556666)\n2. Hall K. 2019 Coding the genome. Genome Res. 29, 1–9.', 'vancouver')[0].doi).toBe('10.5555/0000444455556666');
  });
  it('after a period, inside "(doi: …)"', () => {
    expect(refsOf('1. Defr J. 2017 Origins of belief. Trends Cogn. Sci. 21, 634–636. (doi:10.5555/j.abcd. 2017.05.009)\n2. Hall K. 2019 Coding the genome. Genome Res. 29, 1–9.', 'vancouver')[0].doi).toBe('10.5555/j.abcd.2017.05.009');
  });
  it('a DOI ending a sentence is not extended into the next words', () => {
    expect(refsOf('Smith, J. (2020). A title here. Journal of Things, 2, 1-9. doi:10.5555/abc. Retrieved later.', 'apa')[0].doi).toBe('10.5555/abc');
  });
});

describe('d-c10254: a body section titled "Literature" is not the reference section', () => {
  const BODY = 'Introduction\nSome text here.\n\nLiterature\nPrior work (Smith, 2019) showed that effects vary. Later studies (Jones & Lee, 2020) disagreed with this view and argued for more.\nThe debate continues (Brown, 2021).\n\nMethod\nWe ran the study.\n';
  it('with no other heading, no reference section is found there', () => {
    const at = findReferenceSectionStart(BODY);
    expect(at === null || at > BODY.indexOf('Method')).toBe(true);
  });
  it('a "Literature" heading followed by entries is still the reference section', () => {
    const text = 'Body text here.\n\nLiterature\nAdams, B. (2019). A first title here. Journal of Things, 2, 1-9.\nZane, C. (2020). A last title here. Journal of Things, 3, 1-9.\n';
    const at = findReferenceSectionStart(text);
    expect(at).not.toBeNull();
    expect(text.slice(at!, at! + 15).trim().startsWith('Literature')).toBe(true);
  });
  it('a body "Literature" section and a real "References" heading: the real one wins', () => {
    const text = `${BODY}\nReferences\nAdams, B. (2019). A first title here. Journal of Things, 2, 1-9.\n`;
    const at = findReferenceSectionStart(text);
    expect(at).not.toBeNull();
    expect(text.slice(at!, at! + 15).trim().startsWith('References')).toBe(true);
  });
});

describe('a year inside a DOI does not make a locator line a new entry', () => {
  it('"…of London. Series B, Biological sciences, 365, …" stays in its entry', () => {
    const refs = refsOf('Adams, B. (2019). A first title here. Journal of Things, 2, 1–9.\nCagn, F., Boit, L., & Boyc, M. S. (2010). Animal ecology meets telemetry. Philosophical transactions of the Royal Society of London. Series B, Biological sciences, 365, 2157–2162. 10.5555/abcd.2010.0107\nZane, C. (2020). A last title here. Journal of Things, 3, 1–9.', 'apa');
    expect(refs.map(r => r.firstAuthorLastName)).toEqual(['Adams', 'Cagn', 'Zane']);
    expect(refs[1].doi).toBe('10.5555/abcd.2010.0107');
  });
  it('nor does a page range that looks like years ("361(1475), 2009–2021")', () => {
    const refs = refsOf('Adams, B. (2019). A first title here. Journal of Things, 2, 1–9.\n\nCagn, F. , & Boyc, M. S. (2006). Animal telemetry and other things of note. Philosophical transactions of the Royal Society of London. Series B, Biological Sciences, 361(1475), 2009–2021. 10.5555/abcd.2006.1928\n\nZane, C. (2020). A last title here. Journal of Things, 3, 1–9.', 'apa');
    expect(refs.map(r => r.firstAuthorLastName)).toEqual(['Adams', 'Cagn', 'Zane']);
  });
  it('an entry glued on the same line with its own year still splits', () => {
    const refs = refsOf('Adams, B. (2019). A first title here. Journal of Things, 2, 1–9. 10.5555/abcd.2019.01 Zane, C. (2020). A last title here. Journal of Things, 3, 1–9.\nWard, D. (2021). Another title. Journal of Things, 4, 1–9.', 'apa');
    expect(refs.map(r => r.firstAuthorLastName)).toEqual(['Adams', 'Zane', 'Ward']);
  });
});
