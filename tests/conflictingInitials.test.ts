/**
 * Two printed initials that contradict each other are two people: such a link is never an exact
 * agreement and never `matched`.
 *
 * Mechanism: the initial was a 3% tie-break between entries and nothing else, so with one entry in
 * the list "(C. Smith, 2020)" was `matched` to "Smith, A. (2020)" at 0.979 as an exact agreement.
 * Class: the first initial, a later one, a hyphenated one; any cited author; each place in the
 * matcher that can restore the match (a sole candidate, several, the same-key rule, the confidence
 * of the alternatives). Controls: the same initials, fewer on one side, none, an accent, a given
 * name for its initial.
 */
import { describe, it, expect } from '@jest/globals';
import { analyze } from '../src/analyze.js';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';
import { matchCitationToReferences } from '../src/citationMatcher.js';
import { normalizeName } from '../src/referenceParser.js';
/* eslint-disable @typescript-eslint/no-explicit-any */

const TAIL = 'A title about things. Journal of Tests, 1(2), 3-9.';
/** The one link of a text with one citation, through the whole pipeline. */
const link = (cited: string, ...entries: string[]): any => {
  const a: any = analyze(`It was shown before by ${cited} that this holds.\n\nReferences\n\n${entries.map((e) => `${e} ${TAIL}`).join('\n\n')}\n`);
  expect(a.matches).toHaveLength(1);
  return a.matches[0];
};
const verdict = (m: any) => [m.status, m.matchDetails?.exactAgreement];

describe('contradicting initials, one entry listed: suggested, never matched', () => {
  it.each([
    ['one author', '(C. Smith, 2020)', 'Smith, A. (2020).'],
    ['narrative', 'C. Smith (2020)', 'Smith, A. (2020).'],
    ['a particle surname', '(C. van den Berg, 2020)', 'van den Berg, A. (2020).'],
    ['two initials, the first differs', '(C. D. Smith, 2020)', 'Smith, A. D. (2020).'],
    ['two initials, the second differs', '(J. M. Smith, 2020)', 'Smith, J. A. (2020).'],
    ['the cited one is the second initial', '(A. Smith, 2020)', 'Smith, J. A. (2020).'],
    ['initials without stops in the entry', '(J. M. Smith, 2020)', 'Smith JA (2020).'],
    ['hyphenated in the citation', 'J.-P. Smith (2020)', 'Smith, A. (2020).'],
    ['hyphenated in the entry', '(C. Smith, 2020)', 'Smith, J.-P. (2020).'],
    ['hyphenated in both, the second differs', 'J.-P. Smith (2020)', 'Smith, J.-M. (2020).'],
    ['et al., before the surname', '(C. Jones et al., 2020)', 'Jones, B., Smith, A., & Brown, D. (2020).'],
    ['et al., after the surname', '(Jones C. et al., 2020)', 'Jones, B., Smith, A., & Brown, D. (2020).'],
    ['two authors, the first differs', '(C. Jones & A. Smith, 2020)', 'Jones, B., & Smith, A. (2020).'],
    ['two authors, the second differs', '(B. Jones & C. Smith, 2020)', 'Jones, B., & Smith, A. (2020).'],
    ['two authors, only the second has one', '(Jones & C. Smith, 2020)', 'Jones, B., & Smith, A. (2020).'],
    ['a later author has the cited initial', '(C. Smith, 2020)', 'Smith, A., & Smith, C. (2020).'],
  ])('%s: %s against %s', (_n, cited, entry) => {
    const m = link(cited, entry);
    expect(verdict(m)).toEqual(['suggested', false]);
    expect(m.confidence).toBeLessThan(0.75);
  });
});

describe('control: initials that do not contradict stay matched', () => {
  it.each([
    ['the same', '(A. Smith, 2020)', 'Smith, A. (2020).'],
    ['none cited', '(Smith, 2020)', 'Smith, A. (2020).'],
    ['none listed', '(C. Smith, 2020)', 'Smith (2020).'],
    ['fewer cited', '(J. Smith, 2020)', 'Smith, J. A. (2020).'],
    ['fewer listed', '(J. A. Smith, 2020)', 'Smith, J. (2020).'],
    ['a middle one left out', '(J. M. Smith, 2020)', 'Smith, J. A. M. (2020).'],
    ['without stops', '(J. A. Smith, 2020)', 'Smith JA (2020).'],
    ['hyphen or space', '(J. P. Smith, 2020)', 'Smith, J.-P. (2020).'],
    ['hyphenated in both', 'J.-P. Smith (2020)', 'Smith, J.-P. (2020).'],
    ['four initials', 'J. R. R. T. Smith (2020)', 'Smith, J. R. R. T. (2020).'],
    ['an accent left out', '(E. Smith, 2020)', 'Smith, \u00C9. (2020).'],
    ['a given name in capitals', '(J. A. Smith, 2020)', 'SMITH, JOHN (2020).'],
    ['two authors', '(B. Jones & A. Smith, 2020)', 'Jones, B., & Smith, A. (2020).'],
    ['et al.', '(Jones B. et al., 2020)', 'Jones, B., Smith, A., & Brown, D. (2020).'],
  ])('%s: %s against %s', (_n, cited, entry) => expect(verdict(link(cited, entry))).toEqual(['matched', true]));
});

describe('several entries of one surname and year', () => {
  it('none has the cited initial: a suggestion, and no alternative at the auto-match level', () => {
    const m = link('(C. Smith, 2020)', 'Smith, A. (2020).', 'Smith, B. (2020).');
    expect(verdict(m)).toEqual(['suggested', false]);
    expect(m.alternativeMatches).toHaveLength(1);
    expect(m.alternativeMatches[0].confidence).toBeLessThan(0.75);
  });
  it.each([
    ['listed last', ['Smith, A. (2020).', 'Smith, C. (2020).']],
    ['listed first', ['Smith, C. (2020).', 'Smith, A. (2020).']],
    ['with a year letter', ['Smith, A. (2020).', 'Smith, C. (2020a).']],
  ])('the entry with the cited initial is the match: %s', (_n, entries) => {
    const m = link('(C. Smith, 2020)', ...entries);
    expect(verdict(m)).toEqual(['matched', true]);
    expect(m.reference.raw).toMatch(/^Smith, C\./);
  });
  it('an entry without initials is the match before one that contradicts', () => {
    const m = link('(C. Smith, 2020)', 'Smith, A. (2020).', 'Smith (2020).');
    expect(verdict(m)).toEqual(['matched', true]);
    expect(m.reference.raw).toMatch(/^Smith \(/);
  });
  it('the second author\u2019s initial picks the entry', () => {
    const m = link('(Jones & C. Smith, 2020)', 'Jones, B., & Smith, A. (2020).', 'Jones, B., & Smith, C. (2020).');
    expect(verdict(m)).toEqual(['matched', true]);
    expect(m.reference.raw).toContain('Smith, C.');
  });
});

describe('the matcher on its own, authors given by the caller', () => {
  const citation = (type: string, ...names: Array<[string, string?]>): any => ({
    raw: '', normalized: '', type, citationStyle: 'parenthetical', year: '2020', position: { start: 0, end: 0 }, context: '',
    authors: names.map(([n, initials]) => ({ raw: n, normalized: normalizeName(n), initials, isEtAl: false, isOrganization: false })),
  });
  const reference = (...names: Array<[string, { initials?: string; firstName?: string }]>): any => ({
    raw: `${names.map(([n]) => n).join(', ')} (2020). Title.`, year: '2020', title: 'Title', isGroupAuthor: false, type: 'journal',
    authorCount: names.length, firstAuthorLastName: names[0][0], firstAuthorLastNameNormalized: normalizeName(names[0][0]),
    secondAuthorLastName: names[1]?.[0],
    allAuthorLastNames: names.map(([n]) => n), allAuthorLastNamesNormalized: names.map(([n]) => normalizeName(n)),
    authors: names.map(([n, given]) => ({ lastName: n, lastNameNormalized: normalizeName(n), isOrganization: false, ...given })),
  });
  const check = (c: any, r: any) => verdict(matchCitationToReferences(c, [r])[0]);

  it('a given name stands for its initial', () => {
    expect(check(citation('single', ['Smith', 'C.']), reference(['Smith', { firstName: 'Adam' }]))).toEqual(['suggested', false]);
    expect(check(citation('single', ['Smith', 'A.']), reference(['Smith', { firstName: 'Adam' }]))).toEqual(['matched', true]);
    expect(check(citation('single', ['Smith', 'J. M.']), reference(['Smith', { firstName: 'Jean-Pierre M.' }]))).toEqual(['matched', true]);
  });
  it('a lowercase particle after or before the given name is no initial', () => {
    expect(check(citation('single', ['Berg', 'C.']), reference(['Berg', { firstName: 'van den C.' }]))).toEqual(['matched', true]);
  });
  it('two authors cited in the other order are each compared with their own entry author', () => {
    const entry = reference(['Jones', { initials: 'B.' }], ['Smith', { initials: 'A.' }]);
    const details = (...names: Array<[string, string?]>) => matchCitationToReferences(citation('two_authors', ...names), [entry])[0].matchDetails;
    expect(details(['Smith', 'A.'], ['Jones', 'B.'])).toEqual(details(['Smith'], ['Jones']));
  });
  it('a co-author named in an et al. citation', () => {
    const entry = reference(['Jones', { initials: 'B.' }], ['Smith', { initials: 'A.' }], ['Brown', { initials: 'D.' }]);
    expect(check(citation('et_al', ['Jones', 'B.'], ['Smith', 'C.']), entry)).toEqual(['suggested', false]);
    expect(check(citation('et_al', ['Jones', 'B.'], ['Smith', 'A.']), entry)).toEqual(['matched', true]);
  });
});

describe('the detectors keep the initials of every cited author', () => {
  it.each([
    ['apa', detectCitations, 'x (B. Jones & C. Smith, 2020) y', ['B.', 'C.']],
    ['harvard, control: the first', detectHarvardCitations, 'x (B. Jones & Smith 2020) y', ['B.', undefined]],
    ['harvard, hyphenated', detectHarvardCitations, 'x J.-P. Smith (2020) y', ['J.-P.']],
    ['apa, hyphenated', detectCitations, 'x J.-P. Smith (2020) y', ['J.-P.']],
    ['apa, only the second', detectCitations, 'x (Jones & C. Smith, 2020) y', [undefined, 'C.']],
    ['apa, control: none', detectCitations, 'x (Jones & Smith, 2020) y', [undefined, undefined]],
  ])('%s', (_n, detect, text, want) => {
    expect((detect as (t: string) => any[])(text)[0].authors.map((a: any) => a.initials)).toEqual(want);
  });
});

/** The links of a text printed as given, entries after it. */
const links = (text: string, ...entries: string[]): any[] => (analyze(
  `${text}\n\nReferences\n\n${entries.map((e) => `${e} ${TAIL}`).join('\n\n')}\n`) as any).matches;

describe('a letter that may end the sentence before does not block the match (as in 0.7.98)', () => {
  it.each([
    ['vitamin', 'We studied deficiency of vitamin D. Smith (2020) found this.'],
    ['vitamin at the sentence start', 'We gave a dose. Vitamin D. Smith (2020) found this.'],
    ['hepatitis', 'All of them had hepatitis B. Smith (2020) found this.'],
    ['appendix', 'The items are in Appendix A. Smith (2020) found this.'],
    ['abbreviated label', 'The items are in App. A. Smith (2020) found this.'],
    ['country', 'This is common in the U.S. Smith (2020) found this.'],
    ['country after a comma', 'They met in Cambridge, U.K. Smith (2020) found this.'],
    ['city after a comma', 'They met in Washington, D. C. Smith (2020) found this.'],
    ['list of letters', 'They took vitamins A, B, and D. Smith (2020) found this.'],
    ['order of conditions', 'Condition A was followed by B. Smith (2020) found this.'],
    ['et al.', 'We studied deficiency of vitamin D. Smith et al. (2020) found this.'],
    // second-model review, 2027-01-01
    ['after "but"', 'The compound was not vitamin C but D. Smith (2020) confirmed this.'],
    ['after "that"', 'Nobody studied that D. Smith (2020) confirmed this.'],
    ['after "e.g."', 'Some are fat-soluble, e.g. D. Smith (2020) found this.'],
    ['after "i.e."', 'It is the last one, i.e. D. Smith (2020) found this.'],
    ['after a colon', 'One vitamin was low: D. Smith (2020) found this.'],
    ['a cause after "by"', 'The effect was mediated by D. Smith (2020) found this.'],
    ['after "for example,"', 'Some dissolve in fat, for example, D. Smith (2020) found this.'],
  ])('%s: %s', (_n, text) => {
    const entry = /et al/.test(text) ? 'Smith, J., Doe, K., & Poe, L. (2020).' : 'Smith, J. (2020).';
    expect(links(text, entry).map(verdict)).toEqual([['matched', true]]);
  });
  it('it still picks between two entries (the 3% tie-break)', () => {
    const [m] = links('All of them had hepatitis B. Smith (2020) found this.', 'Smith, J. (2020).', 'Smith, B. (2020).');
    expect([m.status, m.reference.raw.slice(0, 9)]).toEqual(['matched', 'Smith, B.']);
  });
});

describe('a clear initial blocks the match', () => {
  it.each([
    ['text start', 'C. Smith (2020) found this.'],
    ['sentence start', 'We studied recall. C. Smith (2020) found this.'],
    ['after a question mark', 'Is this so? C. Smith (2020) found this.'],
    ['after a citation', 'It was so (Doe, 2019). C. Smith (2020) found this.'],
    ['paragraph start', 'We studied recall\n\nC. Smith (2020) found this.'],
    ['after "by"', 'It was found by C. Smith (2020) before.'],
    ['after "study by"', 'In the study by C. Smith (2020) it held.'],
    ['hyphenated, which no sentence ends with', 'This extends the work of J.-P. Smith (2020).'],
    ['after a sentence-opening word', 'We studied recall. As C. Smith (2020) found, it fell.'],
    ['after an introductory word', 'We studied recall. However, C. Smith (2020) found this.'],
    ['after a title', 'We thank Dr. C. Smith (2020) for this.'],
    ['in a parenthesis', 'It fell (C. Smith, 2020).'],
    ['in a parenthesis, after a word', 'It fell (see also C. Smith, 2020).'],
  ])('%s: %s', (_n, text) => {
    const m = links(text, 'Smith, A. (2020).').find((x) => x.citation.year === '2020');
    expect(verdict(m)).toEqual(['suggested', false]);
  });
});

describe('initials are read at the author\u2019s own place', () => {
  const two = 'It was shown (A. Li, 2019; C. Li, 2020) before.';
  it('a namesake cited just before does not hide them', () => {
    expect(links(two, 'Li, A. (2019).', 'Li, A. (2020).', 'Li, C. (2020).').map((m) => [m.status, m.reference.raw.slice(0, 13)]))
      .toEqual([['matched', 'Li, A. (2019)'], ['matched', 'Li, C. (2020)']]);
  });
  it('nor when the cited person is not listed', () => {
    expect(links(two, 'Li, A. (2019).', 'Li, A. (2020).').map(verdict)).toEqual([['matched', true], ['suggested', false]]);
  });
  it.each([
    ['apa', detectCitations, 'x (A. Li, 2019; C. Li, 2020) y', ['A.', 'C.']],
    ['harvard', detectHarvardCitations, 'x (A. Li 2019; C. Li 2020) y', ['A.', 'C.']],
    ['apa, the second has none', detectCitations, 'x (A. Li, 2019; Li, 2020) y', ['A.', undefined]],
    ['harvard, the second has none', detectHarvardCitations, 'x (A. Li 2019; Li 2020) y', ['A.', undefined]],
    ['apa, one author, two years', detectCitations, 'x (A. Li, 2019, 2020) y', ['A.', 'A.']],
    ['narrative after narrative', detectCitations, 'By A. Li (2019), C. Li (2020) y', ['A.', 'C.']],
    ['surname inside a longer one', detectCitations, 'x (A. Lindell & C. Lin, 2020) y', ['A.']],
  ])('%s: %s', (_n, detect, text, want) => {
    expect((detect as (t: string) => any[])(text).map((c: any) => c.authors[0].initials)).toEqual(want);
  });
});

describe('a transliterated initial of two letters never blocks a match (Cyrillic has several spellings)', () => {
  it.each(['Yu', 'Ya', 'Zh', 'Kh', 'Ch', 'Sh', 'Ts'])('%s.', (g) => {
    for (const entry of [`Smirnov, ${g}. V. (2020).`, `Smirnov ${g}. V. (2020).`, `Smirnov, ${g[0]}. V. (2020).`, 'Smirnov, I. V. (2020).']) {
      for (const cited of [`${g}. V.`, `${g}.V.`, `${g}.`]) {
        expect([cited, entry, ...links(`It was found by ${cited} Smirnov (2020) before.`, entry).map(verdict)]).toEqual([cited, entry, ['matched', true]]);
      }
    }
  });
});

describe('what the entry prints is read as initials only when it is', () => {
  it.each([
    ['a generational suffix', '(A. B. Smith, 2020)', 'Smith, A. III (2020).'],
    ['a short given name in capitals', '(A. B. Smith, 2020)', 'SMITH, AMY (2020).'],
  ])('%s: %s against %s', (_n, cited, entry) => expect(verdict(link(cited, entry))).toEqual(['matched', true]));
});

describe('two cited authors of one surname are compared in their printed order first (0.7.99 corpus run)', () => {
  const ZJ = 'Neal, Z. P., & Neal, J. W. (2013).';
  const JZ = 'Neal, J. W., & Neal, Z. P. (2013).';
  it.each([
    ['the first has the initials', '(Z. P. Neal & Neal, 2013)', /^Neal, Z/],
    ['the second has them', '(Neal & J. W. Neal, 2013)', /^Neal, Z/],
    ['both have them', '(Z. P. Neal & J. W. Neal, 2013)', /^Neal, Z/],
    ['both, the other way round', '(J. W. Neal & Z. P. Neal, 2013)', /^Neal, J/],
  ])('%s: %s', (_n, cited, want) => {
    for (const entries of [[ZJ, JZ], [JZ, ZJ]]) {
      const m = link(cited, ...entries);
      expect(verdict(m)).toEqual(['matched', true]);
      expect(m.reference.raw).toMatch(want);
    }
  });
  it('the other order alone is still a match, and another person is not', () => {
    expect(verdict(link('(Z. P. Neal & Neal, 2013)', JZ))).toEqual(['matched', true]);
    expect(verdict(link('(K. W. Neal & Neal, 2013)', JZ))).toEqual(['suggested', false]);
  });
});

// Not read in any release, so not here: a lone "(Tanya L. Smith, 2020)" and "(Jones & Tanya L. Smith, 2020)".
describe('a middle initial after a given name is not the first initial (0.7.99 corpus run)', () => {
  it.each([
    ['a surname with a particle', '(Joshua R. de Leeuw, 2020)', 'de Leeuw, J. R. (2020).'],
    ['et al.', '(Kenneth A. Jones et al., 2020)', 'Jones, Kenneth A., Smith, A., & Brown, D. (2020).'],
    ['several authors', '(Tanya L. Jones, Smith, & Brown, 2020)', 'Jones, T. L., Smith, A., & Brown, D. (2020).'],
    ['an accent', '(\u00C9milie L. Smith, 2020)', 'Smith, \u00C9. L. (2020).'],
    ['running text', 'As Tanya L. Smith (2020)', 'Smith, T. L. (2020).'],
  ])('%s: %s against %s', (_n, cited, entry) => {
    const m = links(`It was shown before, ${cited}, that this holds.`, entry).find((x) => x.citation.year === '2020');
    expect(verdict(m)).toEqual(['matched', true]);
  });
  it.each([
    ['a word that leads to a name', '(See C. Smith, 2020)'],
    ['a lowercase word', '(see also C. Smith, 2020)'],
  ])('control, %s: %s', (_n, cited) => expect(verdict(link(cited, 'Smith, A. (2020).'))).toEqual(['suggested', false]));
});

it('the last name of a longer list, read on its own, does not block the match (0.7.99 corpus run)', () => {
  const m = links('It fell (E. Hale-Jones, Price, & C. Hale-Jones, 2015).', 'Hale-Jones, E., Price, T. F., & Hale-Jones, C. (2015).');
  expect(m.map(verdict)).toEqual(m.map(() => ['matched', true]));
  expect(m.length).toBeGreaterThan(0);
});

describe('a middle initial after a given name ranks as a later initial (second-model review, 2027-01-02)', () => {
  const two = ['Smith, A. (2020).', 'Smith, L. (2020).', 'Smith, T. L. (2020).', 'Smith, L. T. (2020).'];
  it.each([
    ['running text', 'As Tanya L. Smith (2020) showed, this holds.'],
    ['a line break inside the name', 'As shown by Tanya\nL. Smith (2020), this holds.'],
    ['et al. after it', 'As Tanya L. Smith et al. (2020) showed, this holds.'],
  ])('%s: the entry "T. L." is the match wherever it is listed', (_n, text) => {
    const entries = /et al/.test(text) ? two.map((e) => e.replace(' (', ', Doe, K., & Poe, M. (')) : two;
    for (const other of entries.filter((e) => !e.startsWith('Smith, T.'))) {
      const right = entries.find((e) => e.startsWith('Smith, T.'))!;
      for (const list of [[other, right], [right, other]]) {
        const [m] = links(text, ...list);
        expect([m.status, m.reference.raw.slice(0, 11)]).toEqual(['matched', 'Smith, T. L']);
      }
    }
  });
  it('a hyphenated given name gives both its initials', () => {
    const [m] = links('As Jean-Pierre L. Smith (2020) showed, this holds.', 'Smith, J. M. L. (2020).', 'Smith, J.-P. L. (2020).');
    expect([m.status, m.reference.raw.slice(0, 11)]).toEqual(['matched', 'Smith, J.-P']);
  });
  it('the second of two authors', () => {
    const [m] = links('It fell (Jones & Tanya L. Smith, 2020).', 'Smith, L. (2020).', 'Smith, T. L. (2020).');
    expect(m.reference.raw).toMatch(/^Smith, T/);
  });
  it.each(['In all of Europe C. Smith (2020) found this.', 'Yesterday C. Smith (2020) found this.'])(
    'control: a capitalised word that is no given name does not hide the initial: %s', (text) => {
      for (const list of [['Smith, A. (2020).', 'Smith, C. (2020).'], ['Smith, C. (2020).', 'Smith, A. (2020).']]) {
        const [m] = links(text, ...list);
        expect([m.status, m.reference.raw.slice(0, 9)]).toEqual(['matched', 'Smith, C.']);
      }
    });
  it('the detectors keep the given name apart from the initials', () => {
    const [a] = (detectCitations('As Tanya L. Smith (2020) showed') as any[])[0].authors;
    expect([a.initials, a.givenName, a.initialsUncertain]).toEqual(['L.', 'Tanya', true]);
  });
});

describe('what only looks like a given name or a list end does not excuse a contradiction (second-model review, 2027-01-02)', () => {
  const cases: Array<[string, string, string[]]> = [
    ['a heading', 'General Discussion\n\nC. Smith (2020) found this.', ['Smith, A. (2020).']],
    ['a heading, blank line with spaces', 'General Discussion\n  \n  C. Smith (2020) found this.', ['Smith, A. (2020).']],
    ['a heading, Windows line ends', 'General Discussion\r\n\r\nC. Smith (2020) found this.', ['Smith, A. (2020).']],
    ['another citation, "; and"', 'It fell (Doe, 2019; and C. Smith, 2020).', ['Doe, J. (2019).', 'Smith, A. (2020).']],
    ['another citation, ", and"', 'It fell (Doe, 2019, and C. Smith, 2020).', ['Doe, J. (2019).', 'Smith, A. (2020).']],
    ['another citation, a year letter', 'It fell (Doe, 2019a and C. Smith, 2020).', ['Doe, J. (2019a).', 'Smith, A. (2020).']],
    ['narrative after narrative, hyphenated', 'As Doe (2019) and J.-P. Smith (2020) showed, it fell.', ['Doe, J. (2019).', 'Smith, A. (2020).']],
    ...['Compare', 'Also', 'Cf.', 'Recently', 'Reviewed in', 'E.g.,'].map(
      (w): [string, string, string[]] => [`lead word ${w}`, `It fell (${w} C. Smith, 2020).`, ['Smith, A. (2020).']]),
    ['a lead word in running text', 'We studied recall. Contra C. Smith (2020), it fell.', ['Smith, A. (2020).']],
  ];
  it.each(cases)('%s: %j', (_n, text, entries) => {
    const m = links(text, ...entries).find((x) => x.citation.year === '2020');
    expect(verdict(m)).toEqual(['suggested', false]);
  });
});

// "(Contra C. Smith, 2020)" is read as an organisation, in every release: no wrong link, and none at all.
it.each(['Contra', 'Following', 'Contrast', 'Versus'])('"(%s C. Smith, 2020)" is never matched to another Smith', (w) => {
  for (const m of links(`It fell (${w} C. Smith, 2020).`, 'Smith, A. (2020).')) expect(m.status).not.toBe('matched');
});

describe('initials between the surname and "et al." are read in every printed form (second-model review, 2027-01-02)', () => {
  const entry = 'Jones, A., Smith, B., & Brown, C. (2020).';
  it.each(['J.-P.', 'J.\u2010P.', 'J.P.', 'J. P. K.', 'J. P. K. L.', 'J.'])('%s contradicts "A."', (g) => {
    expect(links(`It fell (Jones ${g} et al., 2020).`, entry).map(verdict)).toEqual([['suggested', false]]);
    expect(links(`It fell (Jones ${g} et al., 2020).`, entry.replace('A.', g.replace('\u2010', '-'))).map(verdict)).toEqual([['matched', true]]);
  });
  it('control: a romanised initial of two letters never blocks a match', () => {
    expect(links('It fell (Jones Yu. V. et al., 2020).', entry).map(verdict)).toEqual([['matched', true]]);
  });
  it('harvard', () => {
    expect((detectHarvardCitations('x (Jones J.-P. et al. 2020) y') as any[])[0].authors[0].initials).toBe('J.-P.');
  });
});
