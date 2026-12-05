/**
 * Regressions from the second cross-model review of 0.7.91 (Sonnet seat, consult 2026-12-03,
 * round 2). The seat could not run code; each finding below was reproduced here first.
 *
 * 1. A year list BEFORE "as cited in" bound a year into `originalAuthor` ("Freud 1923"), in the
 *    Harvard and APA bundle readers; the standalone APA paren with a year list on either side
 *    was not read as secondary at all (Freud cited as a primary source).
 * 3. The style detector's member count missed bundled shapes (Harvard no-comma "(Lee 2001;
 *    Kim 2003)", inner capitals, page locators), so a bundle-citing paper could still be read
 *    as numeric.
 * 6. A Harvard paren with one citation plus prose spanned the prose.
 * 8. A sentence-opening word before a narrative author ("Following Peters et al.") made a
 *    blank-line split read as table cells, and the citation was dropped.
 * 9. Once a line qualified as a running header, every copy was masked, including one in the
 *    body far from any page break.
 * Invented names and titles.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations, maskRepeatedPageLines } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';
import { detectCitationStyle } from '../src/citationStyleDetector.js';

const keys = (cs: ReturnType<typeof detectCitations>) =>
  cs.map((c) => `${c.authors.filter((a) => !a.isEtAl).map((a) => a.normalized).join('+')}|${c.year}`);

describe('finding 1: year lists on either side of "as cited in"', () => {
  it.each([
    ['harvard', 'x (Freud 1923, 1925, as cited in Birch 2020) y'],
    ['harvard', 'x (Lee 2001; Freud 1923, 1925, as cited in Birch 2020) y'],
    ['apa', 'x (WHO, 2020; Freud, 1923, 1925, as cited in Birch, 2020) y'],
    ['apa', 'x (Freud, 1923, 1925, as cited in Birch, 2020) y'],
  ])('%s: %s keeps the original as Freud, 1923', (d, t) => {
    const detect = d === 'apa' ? detectCitations : detectHarvardCitations;
    const sec = detect(t).filter((c) => c.type === 'secondary');
    expect(sec.map((c) => [c.originalAuthor, c.originalYear, c.year])).toEqual([['Freud', '1923', '2020']]);
  });
  it('apa standalone: every year after "as cited in" is a secondary citation, raw is the text', () => {
    const t = 'x (Freud, 1923, as cited in Birch, 2020, 2021) y';
    const cs = detectCitations(t);
    expect(cs.map((c) => c.type)).toEqual(['secondary', 'secondary']);
    expect(keys(cs)).toEqual(['birch|2020', 'birch|2021']);
    // raw is the caller's text: a year-list member's raw is the list, which holds its own span (0.7.94)
    for (const c of cs) {
      expect(t).toContain(c.raw);
      expect(c.raw).toContain(t.slice(c.position.start, c.position.end));
    }
  });
});

describe('finding 3: bundled author-year shapes count as author-year evidence', () => {
  const NAMES = ['Orvik', 'Belcan', 'Dravet', 'Hessel', 'Pirlo', 'Quandt', 'Rasko', 'Talmer', 'Ussing', 'Vardo', 'Welkin', 'Yarrow'];
  const paper = (bundle: (i: number) => string) => {
    const body: string[] = [];
    for (let i = 0; i < 12; i += 2) body.push(`Earlier work found this pattern ${bundle(i)}.`);
    body.push('One study reported it (Orvik, 2015). Another also did (Belcan, 2016).');
    for (let i = 0; i < 8; i++) body.push(`As ${NAMES[i]} (20${10 + i}) showed, the effect held in sample${i + 2} and condition${i + 12}.`);
    for (let i = 0; i < 26; i++) body.push(`Participants rated item${i + 3} and scale${i + 20} on a seven-point scale.`);
    const refs = NAMES.map((n, i) => `${i + 1}. ${n}, A. (20${10 + i}). A fictional title. Journal of Tests, ${i + 1}, 1-9.`);
    return `Introduction\n\n${body.join('\n')}\n\nReferences\n\n${refs.join('\n')}\n`;
  };
  const n = (i: number) => NAMES[i % 12];
  it.each([
    ['Harvard no-comma bundle', (i: number) => `(${n(i)} 20${10 + i}; ${n(i + 3)} 20${11 + i})`],
    ['inner capital', (i: number) => `(Mc${n(i)}, 20${10 + i}; De${n(i + 3)}, 20${11 + i})`],
    ['page locator and second year', (i: number) => `(${n(i)}, 20${10 + i}, p. 5; ${n(i + 3)}, 20${11 + i}, 2019)`],
  ])('%s: the paper stays author-year', (_name, bundle) => {
    expect(detectCitationStyle(paper(bundle)).paradigm).toBe('author-year');
  });
});

describe('finding 6: a Harvard paren with one citation and prose spans the citation', () => {
  it('trailing prose is not part of the span', () => {
    expect(detectHarvardCitations('x (Lee 2001, but see the discussion in chapter 3) y').map((c) => c.raw)).toEqual(['Lee 2001']);
  });
  it('control: a lead-in and a page locator still give the whole paren', () => {
    expect(detectHarvardCitations('x (but see e.g. Lee 2001: 211) y').map((c) => c.raw)).toEqual(['(but see e.g. Lee 2001: 211)']);
  });
});

describe('finding 8: a sentence-opening word before a split narrative citation is prose', () => {
  for (const [d, detect] of [['apa', detectCitations], ['harvard', detectHarvardCitations]] as const) {
    it(`${d}: "Following Peters et al." across a blank line is kept`, () => {
      expect(keys(detect('Following Peters et al.\n\n(2006)\n\nIn four studies'))).toEqual(['peters|2006']);
    });
  }
});

describe('finding 9: only header copies next to a page break are masked', () => {
  it('a body copy of the header text, far from any break, keeps its citation', () => {
    const header = 'Fictional Running Title Of This Paper (Orvik, 2020)';
    const page = (k: number) => `\f${header}\nPage ${k} text goes here.\nMore page text follows here.\nAnd more lines of text.\n`;
    const body = 'Line one of a long section.\nLine two of it.\nLine three of it.\nLine four of it.\n';
    const t = `${page(1)}${page(2)}${body}${header}\n${body}${page(3)}`;
    expect(keys(detectCitations(t)).filter((k) => k === 'orvik|2020').length).toBe(1);
  });
});

describe('masking a running header keeps its brackets (full-corpus check before 0.7.91)', () => {
  // A paren split by a page break used to close on the header's ")"; with the header blanked
  // it ran on to the next ")" and swallowed a later citation on the new page.
  const header = 'Opening the Door to Fictional Reports: A Census of Journals (2013-2020)';
  const page = (body: string) => `\f${header}\n\n${body}\n`;
  const paper = (bundle: string) =>
    page('Intro text on page one goes here.') +
    page('Earlier sentence on page two (Orvik & Belcan,\n\nVol. 7, Issue 1, 2021\n') +
    page(`Next page text. Registered reports publish more null results ${bundle}. More text.`) +
    page('Last page text.');
  it.each([
    ['apa', '(Dravet & Hessel, 2019; Pirlo et al., 2021)'],
    ['harvard', '(Dravet & Hessel 2019; Pirlo et al. 2021)'],
  ])('%s: the citations after the header are kept', (d, bundle) => {
    const detect = d === 'apa' ? detectCitations : detectHarvardCitations;
    const k = keys(detect(paper(bundle)));
    expect(k).toContain('dravet+hessel|2019');
    expect(k).toContain('pirlo|2021');
  });
  it('the header text itself is still masked, offsets kept', () => {
    const t = paper('(Dravet & Hessel, 2019)');
    const m = maskRepeatedPageLines(t);
    expect(m).not.toContain('Opening the Door');
    expect(m.length).toBe(t.length);
  });
});
