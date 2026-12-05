/**
 * d-5ab615: a lone APA parenthesis with a tool label before a colon, '(MAPLE: Lee, 2001)', was keyed
 * on the label ('maple'); the ';'-bundle and Harvard readers already drop the label. d-714421: a
 * no-comma bundle member with a year list was rebuilt with a stray space, '(Kim , 2003)'.
 * Synthetic text.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';

const keys = (t: string) => (detectCitations(t) as any[])
  .map((c) => `${c.authors.map((a: any) => a.raw).join('+')} ${c.year}`).sort();

describe('label before a colon in a lone parenthesis', () => {
  it.each([
    ['one author', 'We ran it (MAPLE: Lee, 2001) here.', ['Lee 2001']],
    ['two authors', 'We ran it (MAPLE: Lee & Kim, 2001) here.', ['Lee+Kim 2001']],
    ['et al.', 'We ran it (groopM: Imelfort et al., 2014) here.', ['Imelfort+et al. 2014']],
    ['two-word label', 'We ran it (Tool Kit: Lee, 2001) here.', ['Lee 2001']],
    ['lead-in before the label', 'We ran it (e.g., MAPLE: Lee, 2001) here.', ['Lee 2001']],
    ['same as the bundle member', 'We ran it (MAPLE: Lee, 2001; Park, 2005) here.', ['Lee 2001', 'Park 2005']],
  ])('%s', (_n, text, expected) => {
    expect(keys(text)).toEqual(expected);
  });

  it('the citation sits on the author, not the label', () => {
    const text = 'We ran it (MAPLE: Lee, 2001) here.';
    const c = (detectCitations(text) as any[])[0];
    expect(text.slice(c.position.start, c.position.end)).toBe('Lee, 2001');
  });

  it('control: an acronym before an organisation name stays the organisation', () => {
    expect(keys('As stated (KNAW: Royal Netherlands Academy of Arts and Sciences, 2018) here.')).toEqual(['KNAW 2018']);
  });

  it('control: a labelled note with no citation gives nothing', () => {
    expect(keys('As noted (Note: Values were rounded) here.')).toEqual([]);
  });
});

describe('no-comma bundle member with a year list', () => {
  // Since 0.7.94 each member's raw is the caller's text at that member (d-e5e56c), so no
  // rebuilt raw can carry a stray space.
  it('returns each raw as written, without a stray space', () => {
    const raws = (detectCitations('As shown (Lee, 2001; Kim 2003, 2005) here.') as any[]).map((c) => c.raw);
    // a year-list member carries the whole list as written (0.7.94)
    expect(raws).toEqual(['Lee, 2001', 'Kim 2003, 2005', 'Kim 2003, 2005']);
  });
});
