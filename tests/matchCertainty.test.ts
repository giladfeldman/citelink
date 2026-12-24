/**
 * A link is `matched` only when the citation and the entry agree exactly.
 *
 * Mechanism: the matcher's tolerances (a similar surname, a surname that contains the cited one,
 * a year one off, another year letter, an abbreviation found inside a word, a list number that
 * names two entries) each produced a score above the auto-match threshold, so a citation whose
 * reference is MISSING from the list was reported as `matched` to a different work. Each member
 * below is one tolerance, with a control that must still be `matched`. All names are invented.
 */
import { describe, it, expect } from '@jest/globals';
import {
  analyze,
  matchCitationToReferences,
  matchCitationsToReferences,
  normalizeName,
  parseReferences,
  validateDOIFormat,
  validateURLFormat,
} from '../src/index.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
const cit = (o: any): any => ({ raw: '', normalized: '', type: 'single', citationStyle: 'parenthetical', authors: [], year: '2020', position: { start: 0, end: 0 }, context: '', ...o });
const auth = (raw: string, o: any = {}): any => ({ raw, normalized: normalizeName(raw), isEtAl: false, isOrganization: false, ...o });
const ref = (o: any): any => ({ raw: '', authors: [], authorCount: 1, firstAuthorLastName: '', firstAuthorLastNameNormalized: '', allAuthorLastNames: [], allAuthorLastNamesNormalized: [], year: '2020', title: 'T', isGroupAuthor: false, type: 'journal', ...o });
const person = (name: string, o: any = {}): any => ref({ firstAuthorLastName: name, firstAuthorLastNameNormalized: normalizeName(name), allAuthorLastNames: [name], allAuthorLastNamesNormalized: [normalizeName(name)], authors: [{ lastName: name, lastNameNormalized: normalizeName(name), isOrganization: false }], raw: `${name} (2020). Title.`, ...o });
const org = (name: string, abbr?: string): any => ref({ isGroupAuthor: true, groupName: name, groupAbbreviation: abbr, firstAuthorLastName: name, firstAuthorLastNameNormalized: normalizeName(name), raw: `${name}. (2020). Title.` });
const one = (c: any, refs: any[]) => matchCitationToReferences(c, refs)[0];
const single = (name: string, o: any = {}) => cit({ authors: [auth(name)], ...o });

const apaRef = (authors: string, year: string | number, n: number) => `${authors} (${year}). A synthetic title about topic number ${n}. Journal of Synthetic Studies, ${10 + n}(2), ${100 + n}-${120 + n}.`;
const doc = (body: string, refs: string[]) => `Introduction\n\n${body}\n\nReferences\n\n${refs.join('\n\n')}\n`;
const linkOf = (text: string, cited: string) => {
  const m = analyze(text).matches.find((x) => x.citation.raw.includes(cited));
  if (!m) throw new Error(`citation ${cited} was not detected`);
  return m;
};

describe('a similar surname is a suggestion, never a match', () => {
  it.each([
    ['Wang', 'Wong'],
    ['Chen', 'Cheng'],
    ['Park', 'Parker'],
    ['Hall', 'Halloran'],
    ['Smith', 'Smithson'],
    ['King', 'Hawking'],
    ['Stein', 'Bernstein'],
  ])('%s cited, only %s listed', (cited, listed) => {
    const r = one(single(cited), [person(listed)]);
    expect(r.status).not.toBe('matched');
    expect(r.status).not.toBe('ambiguous');
    expect(r.confidence).toBeLessThan(0.75);
    expect(r.matchDetails?.exactAgreement).not.toBe(true);
  });

  it('a different surname is still no link', () => {
    expect(one(single('Smith'), [person('Jonas')]).status).toBe('no_match');
  });

  it('an "et al." citation follows the same rule', () => {
    const r = one(cit({ type: 'et_al', authors: [auth('Chen'), auth('et al.', { isEtAl: true })] }), [person('Cheng', { authorCount: 3, allAuthorLastNames: ['Cheng', 'Lee', 'Ortiz'] })]);
    expect(r.status).not.toBe('matched');
  });

  it('through the public entry point', () => {
    const text = doc('Prior work examined several samples. This was shown before (Wang, 2020). Another view exists (Baker, 2018).', [apaRef('Baker, T. R.', 2018, 1), apaRef('Wong, L. M.', 2020, 2)]);
    expect(linkOf(text, 'Wang').status).toBe('suggested');
    expect(linkOf(text, 'Baker').status).toBe('matched');
    const text2 = doc('Prior work examined several samples. This was shown before (King, 2020). Another view exists (Baker, 2018).', [apaRef('Baker, T. R.', 2018, 1), apaRef('Hawking, L. M.', 2020, 2)]);
    expect(linkOf(text2, 'King').status).toBe('suggested');
  });

  it('controls: the same surname is still a match', () => {
    expect(one(single('Wang'), [person('Wang')]).status).toBe('matched');
    expect(one(single('Wang'), [person('Wang')]).matchDetails?.exactAgreement).toBe(true);
    // a whole word of a compound surname is the same person
    expect(one(single('Berg'), [person('van der Berg')]).status).toBe('matched');
    expect(one(single('Peyton'), [person('Bigda-Peyton')]).status).toBe('matched');
    expect(one(single('García'), [person('Garcia')]).status).toBe('matched');
    expect(one(single("Smith's"), [person('Smith')]).status).toBe('matched');
  });
});

describe('a later author of the entry is a suggestion, never a match', () => {
  const two = (a: string, b: string, o: any = {}) => person(a, { authorCount: 2, secondAuthorLastName: b, secondAuthorLastNameNormalized: normalizeName(b), allAuthorLastNames: [a, b], allAuthorLastNamesNormalized: [normalizeName(a), normalizeName(b)], ...o });
  it('(Lee, 2020) with only Kim & Lee (2020) listed', () => {
    const r = one(single('Lee'), [two('Kim', 'Lee')]);
    expect(r.status).toBe('suggested');
    expect(r.matchDetails?.exactAgreement).toBe(false);
  });
  it('a similar first author does not become exact through a co-author of the same name', () => {
    // "(Wang, 2020)": "Wong & Wang (2020)" resembles it, "Wang (2021)" is a year off; neither is certain
    const r = one(single('Wang'), [two('Wong', 'Wang'), person('Wang', { year: '2021' })]);
    expect(r.status).not.toBe('matched');
  });
  it('control: the first author of a two-author entry is a match', () => {
    expect(one(single('Kim'), [two('Kim', 'Lee')]).status).toBe('matched');
  });
});

describe('an exact entry is not made ambiguous by a similar one', () => {
  it('Wang cited, Wang and Wong listed', () => {
    for (const refs of [[person('Wang'), person('Wong')], [person('Wong'), person('Wang')]]) {
      const r = one(single('Wang'), refs);
      expect(r.status).toBe('matched');
      expect(r.reference?.firstAuthorLastName).toBe('Wang');
    }
  });
  it('two similar entries and no exact one: ambiguous, in either list order', () => {
    for (const refs of [[person('Alexandersen'), person('Alexanderson')], [person('Alexanderson'), person('Alexandersen')]]) {
      expect(one(single('Alexandersxn'), refs).status).toBe('ambiguous');
    }
  });
  it('two entries whose names share no a-z letter: ambiguous, in either list order', () => {
    const a = person('\u738b\u5c0f\u660e\u660e');
    const b = person('\u738b\u5c0f\u660e\u7ea2');
    expect(one(single('\u738b\u5c0f\u660e'), [a, b]).status).toBe('ambiguous');
    expect(one(single('\u738b\u5c0f\u660e'), [b, a]).status).toBe('ambiguous');
  });
});

describe('a year that does not agree is a suggestion, never a match', () => {
  it('one year off', () => {
    const r = one(single('Smith', { year: '2019' }), [person('Smith')]);
    expect(r.status).toBe('suggested');
    expect(r.confidence).toBeLessThan(0.75);
  });
  it('one year off and a similar surname', () => {
    expect(one(single('Wang', { year: '2019' }), [person('Wong')]).status).not.toBe('matched');
  });
  it('another year letter (2020a cited, 2020b listed)', () => {
    expect(one(single('Smith', { yearSuffix: 'a' }), [person('Smith', { yearSuffix: 'b' })]).status).not.toBe('matched');
  });
  it('a letter on the citation and none on the entry is a suggestion, not a missing reference', () => {
    expect(one(single('Smith', { yearSuffix: 'a' }), [person('Smith')]).status).toBe('suggested');
    const text = doc('Prior work examined several samples. This was shown before (Smith, 2020a). Another view exists (Baker, 2018).', [apaRef('Baker, T. R.', 2018, 1), apaRef('Smith, L. M.', 2020, 2)]);
    expect(linkOf(text, 'Smith').status).toBe('suggested');
  });
  it('"in press" cited, a dated entry listed: a suggestion, not a missing reference', () => {
    expect(one(single('Smith', { year: 'in press' }), [person('Smith', { year: '2021' })]).status).toBe('suggested');
  });
  it('an undated work follows the same letter rule', () => {
    expect(one(single('Smith', { year: 'n.d.', yearSuffix: 'a' }), [person('Smith', { year: 'n.d.' })]).status).toBe('suggested');
    expect(one(single('Smith', { year: 'n.d.', yearSuffix: 'a' }), [person('Smith', { year: 'n.d.', yearSuffix: 'b' })]).status).not.toBe('matched');
    expect(one(single('Smith', { year: 'n.d.', yearSuffix: 'a' }), [person('Smith', { year: 'n.d.', yearSuffix: 'a' })]).status).toBe('matched');
    expect(one(single('Smith', { year: 'n.d.' }), [person('Smith', { year: 'n.d.', yearSuffix: 'a' })]).status).toBe('matched');
  });
  it('controls: the same year, a missing letter on the citation, "in press" and "n.d." on both sides', () => {
    expect(one(single('Smith'), [person('Smith')]).status).toBe('matched');
    expect(one(single('Smith'), [person('Smith', { yearSuffix: 'a' })]).status).toBe('matched');
    expect(one(single('Smith', { year: 'in press' }), [person('Smith', { year: 'in press' })]).status).toBe('matched');
    expect(one(single('Smith', { year: 'n.d.' }), [person('Smith', { year: 'n.d.' })]).status).toBe('matched');
    expect(one(single('Smith', { year: '2019' }), [person('Smith', { year: '2021' })]).status).toBe('no_match');
  });
});

describe('an organisation abbreviation is matched as a word, not as letters inside a name', () => {
  const who = cit({ type: 'group', authors: [auth('WHO', { isOrganization: true, abbreviation: 'WHO' })] });
  it.each(['Wholey', 'Whorton'])('WHO cited, %s listed', (name) => {
    expect(one(who, [person(name)]).status).toBe('no_match');
  });
  it('UN cited, Dunmore listed; APA cited, Kapalka listed', () => {
    expect(one(cit({ type: 'group', authors: [auth('UN', { isOrganization: true, abbreviation: 'UN' })] }), [person('Dunmore')]).status).toBe('no_match');
    expect(one(cit({ type: 'group', authors: [auth('APA', { isOrganization: true, abbreviation: 'APA' })] }), [person('Kapalka')]).status).toBe('no_match');
  });
  it('controls: the abbreviation as a word of the entry, and the listed organisation', () => {
    expect(one(who, [person('WHO Expert Committee')]).status).toBe('matched');
    expect(one(who, [org('World Health Organization', 'WHO')]).status).toBe('matched');
  });
});

describe('two organisations that share an abbreviation', () => {
  const psychological = cit({ type: 'group_full', authors: [auth('American Psychological Association', { isOrganization: true, abbreviation: 'APA' })] });
  it('Psychological cited, only Psychiatric listed', () => {
    expect(one(psychological, [org('American Psychiatric Association', 'APA')]).status).toBe('no_match');
    const text = doc('Prior work examined several samples. The guidance was revised (American Psychological Association [APA], 2020). Another view exists (Baker, 2018).', [apaRef('American Psychiatric Association.', 2020, 2), apaRef('Baker, T. R.', 2018, 1)]);
    expect(linkOf(text, 'Psychological').status).toBe('no_match');
  });
  it('control: the same organisation', () => {
    expect(one(psychological, [org('American Psychological Association', 'APA')]).status).toBe('matched');
  });
  it('two full names that differ are a suggestion at most', () => {
    const full = (name: string) => cit({ type: 'group_full', authors: [auth(name, { isOrganization: true })] });
    expect(one(full('National Institute of Mental Health'), [org('National Institute of Dental Health')]).status).not.toBe('matched');
    // A shorter form of the listed name stays a match (the released rule for organisations).
    expect(one(full('Ministry of Health'), [org('Ministry of Health and Welfare')]).status).toBe('matched');
    expect(one(full('US Census Bureau'), [org('United States Census Bureau')]).status).toBe('matched');
    expect(one(full('National Institute of Mental Health'), [org('National Institute of Mental Health')]).status).toBe('matched');
    expect(one(full('The National Institute of Mental Health'), [org('National Institute of Mental Health (NIMH)')]).status).toBe('matched');
  });
});

describe('a list number that names two entries', () => {
  const num = cit({ type: 'numeric', raw: '[2]', citationNumbers: [2] });
  const a = () => person('Adams', { listNumber: 2 });
  const b = () => person('Brown', { listNumber: 2 });
  const c = () => person('Clark', { listNumber: 1 });
  it('is ambiguous, with both entries, in either list order', () => {
    for (const refs of [[c(), a(), b()], [c(), b(), a()]]) {
      const [r] = matchCitationsToReferences([num], refs, 'vancouver');
      expect(r.status).toBe('ambiguous');
      const names = [r.reference?.firstAuthorLastName, ...(r.alternativeMatches ?? []).map((x) => x.reference.firstAuthorLastName)].sort();
      expect(names).toEqual(['Adams', 'Brown']);
    }
  });
  it('a printed number outranks an unnumbered entry at that position, in either list order', () => {
    for (const refs of [[person('Adams', { listNumber: 2 }), person('Brown')], [person('Clark'), person('Brown'), person('Adams', { listNumber: 2 })]]) {
      const [r] = matchCitationsToReferences([num], refs, 'vancouver');
      expect(r.status).toBe('matched');
      expect(r.reference?.firstAuthorLastName).toBe('Adams');
    }
  });
  it('control: unique numbers still match at confidence 1', () => {
    const [r] = matchCitationsToReferences([num], [c(), a(), person('Brown', { listNumber: 3 })], 'vancouver');
    expect(r.status).toBe('matched');
    expect(r.confidence).toBe(1);
    expect(r.reference?.firstAuthorLastName).toBe('Adams');
  });
});

describe('a whole DOI is left whole', () => {
  const doiOf = (doi: string) => parseReferences(`References\n\nSmith, J. (2020). Title of paper. Journal of Things, 1, 1-2. https://doi.org/${doi}`).map((r) => r.doi);
  it.each([
    ['10.58079/pdf', '10.58079/pdf'],
    ['10.1000/abc(1)', '10.1000/abc(1)'],
    ['10.1000/PMC1234567', '10.1000/PMC1234567'],
    ['10.1002/(SICI)1097-4679(199911)55:11<1321::AID-JCLP1>3.0.CO;2-9', '10.1002/(SICI)1097-4679(199911)55:11<1321::AID-JCLP1>3.0.CO;2-9'],
  ])('%s', (written, expected) => {
    expect(doiOf(written)).toEqual([expected]);
  });
  it.each([
    ['10.1000/xyzPMC1234567', '10.1000/xyz'],
    ['10.1000/xyz/full', '10.1000/xyz'],
    ['10.1000/xyz).', '10.1000/xyz'],
    ['10.1000/xyz].', '10.1000/xyz'],
    ['10.1000/abc', '10.1000/abc'],
  ])('controls: what follows a DOI is still cut (%s)', (written, expected) => {
    expect(doiOf(written)).toEqual([expected]);
  });
});

describe('the DOI and URL format checks read the prefix without regard to case', () => {
  const codes = (vs: { code: string }[]) => vs.map((v) => v.code);
  it('an upper-case resolver address or label is the accepted form', () => {
    expect(codes(validateDOIFormat('HTTPS://DOI.ORG/10.1000/x'))).toEqual([]);
    expect(codes(validateDOIFormat('DOI:10.1000/x'))).toEqual([]);
    expect(codes(validateURLFormat('HTTPS://example.org'))).toEqual([]);
  });
  it('the suggestion holds the bare DOI once', () => {
    for (const d of ['http://doi.org/10.1000/x', 'HTTP://DX.DOI.ORG/10.1000/x', '10.1000/x']) {
      const vs = validateDOIFormat(d);
      expect(codes(vs)).toContain('DOI_INVALID_PREFIX');
      for (const v of vs) expect(v.suggestion).toBe('Format as: "https://doi.org/10.1000/x"');
    }
  });
  it('controls', () => {
    expect(codes(validateDOIFormat('https://doi.org/10.1000/x'))).toEqual([]);
    expect(codes(validateDOIFormat('http://doi.org/10.1000/x'))).toContain('DOI_INSECURE');
    expect(codes(validateURLFormat('example.org/page'))).toContain('URL_MISSING_PROTOCOL');
    expect(codes(validateURLFormat('http://example.org'))).toContain('URL_INSECURE');
  });
});

/**
 * Found by the second-model review of the release (2026-12-23): an exactness test that was too
 * strict for a spelling, and two co-author forms and one status it did not reach.
 */
const linkIn = (body: string, entries: string) =>
  matchCitationsToReferences(analyze(`Text ${body}.`).citations, parseReferences(`Text.\n\nReferences\n\n${entries}`))[0];

describe('British and American spelling name one organisation', () => {
  it.each([
    ['(Organization for Economic Co-operation and Development, 2019)', 'Organisation for Economic Cooperation and Development'],
    ['(Behavioural Insights Team, 2019)', 'Behavioral Insights Team'],
    ['(National Defence Research Centre, 2019)', 'National Defense Research Center'],
  ])('%s is matched to %s', (cited, listed) => {
    const m = linkIn(cited, `${listed}. (2019). A synthetic title. Synthetic Press.`);
    expect([m.status, m.matchDetails?.exactAgreement]).toEqual(['matched', true]);
  });
  it('control: a differing naming word is still a suggestion', () => {
    const m = linkIn('(National Institute of Mental Health, 2019)', 'National Institute of Dental Health. (2019). A synthetic title. Synthetic Press.');
    expect(m.status).toBe('suggested');
  });
});

describe('a cited co-author the entry does not name, or two later authors, are a tolerance', () => {
  it.each([
    ['(Lee & Park, 2020)', 'Kim, A., Lee, B., & Park, C.', 'suggested'],
    ['(Klein, Hegarty, & Fischer, 2020)', 'Klein, O., Hegarty, P., & Moore, B.', 'suggested'],
    ['(Kim & Lee, 2020)', 'Kim, A., Lee, B., & Park, C.', 'matched'],
    ['(Klein, Hegarty, & Moore, 2020)', 'Klein, O., Hegarty, P., & Moore, B.', 'matched'],
  ])('%s against %s is %s', (cited, authors, status) => {
    expect(linkIn(cited, apaRef(authors, 2020, 1)).status).toBe(status);
  });
});

it('a co-author named only in the title of the entry is not one of its authors', () => {
  const m = linkIn('(Klein, Hegarty, & Fischer, 2020)', 'Klein, O., Hegarty, P., & Moore, B. (2020). A reply to Fischer. Synthetic Press.');
  expect(m.status).toBe('suggested');
});

it('two merely similar entries: ambiguous, and no confidence at the auto-match level', () => {
  const m = one(single('Wang'), [person('Wong'), person('Wung')]);
  expect(m.status).toBe('ambiguous');
  expect(m.confidence).toBeLessThan(0.75);
  for (const a of m.alternativeMatches ?? []) expect(a.confidence).toBeLessThan(0.75);
});

it.each([['10.1000/xyz/full/', '10.1000/xyz'], ['10.1000/xyz/full', '10.1000/xyz'], ['10.58079/pdf', '10.58079/pdf']])('DOI %s is read as %s', (printed, doi) => {
  expect(parseReferences(`Text.\n\nReferences\n\n${apaRef('Smith, A.', 2020, 1)} https://doi.org/${printed}`)[0].doi).toBe(doi);
});

describe('an entry that carries the whole cited name outranks one that only contains it', () => {
  const both = (a: string, b: string) => [apaRef(a, 2020, 1), apaRef(b, 2020, 2)];
  it.each([
    ['(Marsen et al., 2020)', 'Marsen, I., Gale, F., & Vega, F.', 'Marsen-Escott, J., Villar, S., & Gale, F.', 'Marsen, I.'],
    ['(Marsen-Escott et al., 2020)', 'Marsen, I., Gale, F., & Vega, F.', 'Marsen-Escott, J., Villar, S., & Gale, F.', 'Marsen-Escott'],
    ['(Berg, 2020)', 'Berg, A.', 'van der Berg, B.', 'Berg, A.'],
    ['(United Nations, 2020)', 'United Nations.', 'United Nations Development Programme.', 'United Nations.'],
  ])('%s is matched to its own entry in either list order', (cited, a, b, own) => {
    for (const refs of [both(a, b), both(b, a)]) {
      const m = linkOf(doc(`This was reported ${cited}.`, refs), cited.replace(/[()]/g, ''));
      expect(m.status).toBe('matched');
      expect(m.reference?.raw?.startsWith(own)).toBe(true);
    }
  });
  it('another work whose author has the same whole name is still listed as an alternative', () => {
    for (const refs of [both('Berg, A.', 'Berg, C., & Olsen, K.'), both('Berg, C., & Olsen, K.', 'Berg, A.')]) {
      const m = linkOf(doc('This was reported (Berg, 2020).', refs), 'Berg, 2020');
      expect([m.reference?.raw?.startsWith('Berg, A.'), m.alternativeMatches?.length]).toEqual([true, 1]);
    }
  });
  it('two entries that both only contain the cited name stay ambiguous', () => {
    const m = linkOf(doc('This was reported (Berg, 2020).', both('van der Berg, B.', 'Berg-Olsen, C.')), 'Berg, 2020');
    expect(m.status).toBe('ambiguous');
  });
  it.each([
    ['another number of authors', '(Berg, 2020)', 'Berg, A., & Olsen, K.', 'van der Berg, B.'],
    ['another initial', '(C. Marsen, 2020)', 'Marsen, A.', 'Marsen-Escott, C.'],
    ['another author order', '(Marsen, Leeds, & Kimber, 2020)', 'Marsen, A., Kimber, C., & Leeds, B.', 'Marsen-Escott, J., Leeds, B., & Kimber, C.'],
  ])('a whole name with %s does not set the other entry aside', (_why, cited, a, b) => {
    for (const refs of [both(a, b), both(b, a)]) {
      expect(linkOf(doc(`This was reported ${cited}.`, refs), '2020').status).not.toBe('matched');
    }
  });
  it.each([
    ['(Leeds & Marsen, 2020)', 'Leeds, B., & Marsen, A.', 'Leeds, B., & Marsen-Escott, J.', 'Leeds, B., & Marsen, A.'],
    ['(Leeds & Marsen-Escott, 2020)', 'Leeds, B., & Marsen, A.', 'Leeds, B., & Marsen-Escott, J.', 'Leeds, B., & Marsen-Escott'],
    ['(Smith-Jones, 2020)', 'Smith Jones, A.', 'Jones, B.', 'Smith Jones'],
  ])('%s: the rule holds for a later author and for a hyphen', (cited, a, b, own) => {
    for (const refs of [both(a, b), both(b, a)]) {
      const m = linkOf(doc(`This was reported ${cited}.`, refs), cited.replace(/[()]/g, ''));
      expect([m.status, m.reference?.raw?.startsWith(own)]).toEqual(['matched', true]);
    }
  });
  it('two different works by one name and year stay as they were', () => {
    const m = linkOf(doc('This was reported (Berg, 2020).', both('Berg, A.', 'Berg, C.')), 'Berg, 2020');
    expect(m.status).toBe('matched');
    expect(m.alternativeMatches?.length).toBe(1);
  });
});

describe('an organisation entry that was not parsed as one is still compared as one', () => {
  const listed = (name: string): any => person(name, { raw: `${name}. (2020). Title.` });
  const cited = (raw: string, abbreviation?: string) => cit({ type: 'group', authors: [auth(raw, { isOrganization: true, abbreviation })] });
  const dated = (o: string[]) => [o, [...o].reverse()].map((l) => l.map((raw) => person(raw.split(/[,.] /)[0], { raw })));
  it.each([
    ['UN', ['Un, K. (2020). Title.', 'United Nations. (2020). Title.'], 'United Nations'],
    ['UN', ['UN Women. (2020). Title.', 'United Nations. (2020). Title.'], 'United Nations'],
    ['ESS', ['Ess, C. (2020). Title.', 'European Social Survey. 2020. Title.'], 'European Social Survey'],
  ])('%s with %j listed is the organisation it stands for', (c, entries, own) => {
    for (const refs of dated(entries)) {
      const m = one(cited(c), refs);
      expect([m.status, m.reference?.firstAuthorLastName]).toEqual(['matched', own]);
    }
  });
  it('two organisations that one abbreviation stands for stay ambiguous', () => {
    for (const refs of dated(['European Social Survey. (2020). Title.', 'Eastern Statistics Society. (2020). Title.'])) {
      expect(one(cited('ESS'), refs).status).toBe('ambiguous');
    }
  });
  it.each([
    ['UN', 'United Nations'],
    ['ESS', 'European Social Survey'],
    ['United Nations Development Program', 'United Nations Development Programme'],
    ['National Defense Institute', 'National Defence Institute'],
    ['World Food Program', 'United Nations World Food Programme'],
  ])('%s is %s', (c, r) => {
    expect(one(cited(c), [listed(r)]).status).toBe('matched');
  });
  it.each([
    ['WHO', 'Whorton'], ['UN', 'Dunning'], ['UN', 'Ungerer Novak'], ['UN', 'United Nations Development Programme'],
    ['ESS', 'Essen'], ['ESS', 'Eastern Social Survey Methods Handbook'], ['National Defense Institute', 'National Health Institute'],
  ])('%s is not %s', (c, r) => {
    expect(one(cited(c), [listed(r)]).status).toBe('no_match');
  });
  it('a person with a compound surname does not spell out initials', () => {
    for (const printed of ['van der Berg, B.', 'van der Berg JA.', 'van der Berg, JA.', 'van der Berg, Johan.']) {
      expect(one(cited('VDB'), [person('van der Berg', { raw: `${printed} (2020). Title.` })]).status).toBe('no_match');
    }
    expect(one(cited('VDB'), [listed('Vienna Data Bureau')]).status).toBe('matched');
  });
});
