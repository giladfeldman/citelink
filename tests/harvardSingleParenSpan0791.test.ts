/**
 * A Harvard paren holding one citation spans the whole paren, 0.7.91.
 *
 * Mechanism: the 0.7.91 member parser emitted every parenthetical citation at its member span,
 * so "(Reyna 2004)" came back as raw "Reyna 2004" — a change of `raw` and `position` for the
 * most common Harvard shape, unlike the APA detector and earlier releases (corpus check before
 * release). Class members: a plain paren, a lead-in, a page locator, a label colon, a secondary
 * "as cited in". Controls: members of a `;`-list and of a year list still span themselves.
 */
import { describe, it, expect } from '@jest/globals';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const raws = (t: string) => detectHarvardCitations(t).map((c) => c.raw);

describe('Harvard single-citation paren spans the paren', () => {
  it.each([
    ['plain', 'x (Reyna 2004) y', '(Reyna 2004)'],
    ['lead-in', 'x (see Reyna 2004) y', '(see Reyna 2004)'],
    ['page locator', 'x (Reyna 2004, p. 5) y', '(Reyna 2004, p. 5)'],
    ['label colon', 'x (MAPLE: Lee 2001) y', '(MAPLE: Lee 2001)'],
    ['secondary', 'x (Freud 1923, as cited in Birch 2020) y', '(Freud 1923, as cited in Birch 2020)'],
  ])('%s', (_n, t, want) => {
    expect(raws(t)).toEqual([want]);
  });
  it('control: members of a ; list span themselves', () => {
    expect(raws('x (Lee 2001; Kim 2003) y')).toEqual(['Lee 2001', 'Kim 2003']);
  });
  it('control: each member of a year list carries the whole list as its raw (0.7.94)', () => {
    expect(raws('x (Vallacher & Wegner 1987, 1989) y')).toEqual(['Vallacher & Wegner 1987, 1989', 'Vallacher & Wegner 1987, 1989']);
  });
  it('a list paren with one readable member never gives that member the whole paren', () => {
    const t = 'x (Bruner 1957; 12 items, 2005) y';
    expect(raws(t)).toEqual(['Bruner 1957']);
  });
});

/**
 * A page break inside a paren does not hide a list member, 0.7.91 (corpus check before release:
 * "(...; Förster, Liberman, &\r\n\r\nHiggins 2005; ...)" was read by 0.7.90 and lost by the
 * member parser, whose name separator stops at a blank line by design for narrative text).
 * Class members: a blank line after "&", after a comma, before "et al.", CRLF, a lone member.
 */
describe('Harvard members across a page break inside the paren', () => {
  it.each([
    ['after &', 'x (Bruner 1957; Forster &\n\nHiggins 2005) y', 'forster+higgins|2005'],
    ['after a comma', 'x (Bruner 1957; Forster, Liberman,\n\nand Higgins 2005) y', 'forster+liberman+higgins|2005'],
    ['before et al.', 'x (Bruner 1957; Forster\n\net al. 2005) y', 'forster|2005'],
    ['CRLF', 'x (Bruner 1957; Förster, Liberman, &\r\n\r\nHiggins 2005; Moskowitz 2002) y', 'forster+liberman+higgins|2005'],
    ['lone member', 'x (Forster &\n\nHiggins 2005) y', 'forster+higgins|2005'],
  ])('%s', (_n, t, want) => {
    const keys = detectHarvardCitations(t).map((c) => `${c.authors.filter((a) => !a.isEtAl).map((a) => a.normalized).join('+')}|${c.year}`);
    expect(keys).toContain(want);
  });
});
