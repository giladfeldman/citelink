/**
 * Reject counts for the author-year detectors (0.7.91; debts d-6d2491, d-f7609f). The numeric
 * detector has counted its drops since 0.7.90; `detectCitations` and `detectHarvardCitations`
 * now take the same optional `rejects` object. Each rule's count is tested on a text that trips
 * it, and the citations returned must be the same with or without the object.
 * Invented names and titles.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations, type AuthorYearRejectCounts } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';
import { detectNumericCitations } from '../src/numericCitationDetector.js';

type Detect = (t: string, r?: AuthorYearRejectCounts) => ReturnType<typeof detectCitations>;
const DETECTORS: Array<[string, Detect]> = [
  ['apa', detectCitations],
  ['harvard', detectHarvardCitations],
];

const counted = (detect: Detect, t: string): AuthorYearRejectCounts => {
  const r: AuthorYearRejectCounts = {};
  detect(t, r);
  return r;
};

// Three pages whose first line is the same running header (with a citation in it).
const HEADER = 'Fictional Running Title Of This Paper (Orvik, 2020)';
const HEADER_HARVARD = 'Fictional Running Title Of This Paper (Orvik 2020)';
const paged = (header: string) =>
  [1, 2, 3].map((k) => `\f${header}\nPage ${k} text goes here.\nMore page text follows here.\n`).join('');

describe('masked running-header copies are counted (header:masked-line)', () => {
  it.each(DETECTORS)('%s: one count per header copy blanked', (d, detect) => {
    expect(counted(detect, paged(d === 'apa' ? HEADER : HEADER_HARVARD))['header:masked-line']).toBe(3);
  });
  it('numeric: the same mask is counted in NumericRejectCounts', () => {
    const r: Record<string, number> = {};
    detectNumericCitations(paged('Fictional Running Title Of This Paper [12]'), undefined, r);
    expect(r['header:masked-line']).toBe(3);
  });
  it.each(DETECTORS)('%s control: a text with no page breaks counts no header line', (_d, detect) => {
    expect(counted(detect, 'Text (Orvik, 2020) and Orvik (2020).')['header:masked-line']).toBeUndefined();
  });
});

describe('table-cell drops are counted (table-cell:narrative)', () => {
  it.each(DETECTORS)('%s: an author and a lone "(year)" a blank line apart', (_d, detect) => {
    const t = 'Sattler\n\n(2020)\n\nPoland';
    expect(detect(t)).toEqual([]);
    expect(counted(detect, t)['table-cell:narrative']).toBe(1);
  });
  it.each(DETECTORS)('%s control: prose split by a blank line is kept and not counted', (_d, detect) => {
    const t = 'shown by Peters et al.\n\n(2006) in four studies';
    expect(detect(t).length).toBe(1);
    expect(counted(detect, t)['table-cell:narrative']).toBeUndefined();
  });
});

describe('the "See" decision at a lead-in strip is counted (see:lead-in, see:surname)', () => {
  it.each([
    ['apa', 'x (See, Lee, 2001; Kim, 2005) y', 'see:lead-in'],
    ['apa', 'x (See, 2003; Kim, 2005) y', 'see:surname'],
    ['harvard', 'x (See e.g. Lee 2001; Kim 2005) y', 'see:lead-in'],
    ['harvard', 'x (See 2003; Kim 2005) y', 'see:surname'],
  ])('%s: %s counts %s once', (d, t, key) => {
    const detect = d === 'apa' ? detectCitations : detectHarvardCitations;
    const r = counted(detect, t);
    expect(r[key]).toBe(1);
    expect(r[key === 'see:lead-in' ? 'see:surname' : 'see:lead-in']).toBeUndefined();
  });
  it.each(DETECTORS)('%s control: a lowercase "see" lead-in is not the ambiguous See', (d, detect) => {
    const t = d === 'apa' ? 'x (see Lee, 2001; Kim, 2005) y' : 'x (see Lee 2001; Kim 2005) y';
    const r = counted(detect, t);
    expect(r['see:lead-in']).toBeUndefined();
    expect(r['see:surname']).toBeUndefined();
  });
});

describe('the word filters are counted by name', () => {
  it('apa: a month before a year is month-name', () => {
    expect(counted(detectCitations, 'It ran (January, 2020) as planned.')['month-name']).toBeGreaterThanOrEqual(1);
  });
  it('harvard: a common word before a year is common-word', () => {
    expect(counted(detectHarvardCitations, 'This was Although (2020) said.')['common-word']).toBeGreaterThanOrEqual(1);
  });
});

describe('counting never changes what is detected', () => {
  const TEXTS = [
    paged(HEADER),
    paged(HEADER_HARVARD),
    'Sattler\n\n(2020)\n\nPoland',
    'x (See, Lee, 2001; Kim, 2005) y (See 2003; Kim 2005) and Lee (2001) found it (Park et al., 2019).',
    'It ran (January, 2020) as planned; This was Although (2020) said.',
  ];
  for (const [d, detect] of DETECTORS) {
    it.each(TEXTS)(`${d}: same citations with and without rejects`, (t) => {
      expect(detect(t, {})).toEqual(detect(t));
    });
  }
  it('a call without rejects after one with them counts nothing into the old object', () => {
    const r: AuthorYearRejectCounts = {};
    detectCitations('Sattler\n\n(2020)\n\nPoland', r);
    const before = JSON.stringify(r);
    detectCitations('Sattler\n\n(2020)\n\nPoland');
    detectHarvardCitations('Sattler\n\n(2020)\n\nPoland');
    expect(JSON.stringify(r)).toBe(before);
  });
});

describe('every other drop rule reachable from a short text is counted under its name', () => {
  it.each([
    ['apa', 'Recently et al. (2021) found it.', 'sentence-connector'],
    ['apa', 'It was shown (Jones, p. 5) again.', 'year-elided:no-dated-author'],
    ['apa', '(Since 2008) it was.', 'non-author-before-year'],
    ['harvard', '(Image 1750) it was.', 'non-author-before-year'],
    ['apa', '(The Results Section, 2019)', 'org-lead'],
    ['apa', '(Smith, 2020; the next one; Lee, 2019)', 'bundle:unread-member'],
    ['apa', 'see 3Aguinis and Vandenberg (2014) x', 'digit-glued-index'],
    ['apa', 'Fox, Lee, and Kim (2019) found it.', 'contained'],
    ['apa', '(Smith, 2020, 2021) shows', 'duplicate:overlap'],
    ['harvard', '(Lee 2001) and (Lee 2001)', 'duplicate:paren'],
  ])('%s: %s counts %s', (d, t, key) => {
    const detect = d === 'apa' ? detectCitations : detectHarvardCitations;
    expect(counted(detect, t)[key]).toBeGreaterThanOrEqual(1);
    expect(detect(t, {})).toEqual(detect(t));
  });
});
