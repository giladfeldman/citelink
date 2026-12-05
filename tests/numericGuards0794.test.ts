/**
 * Numeric citations, 0.7.94 (d-96edc9, d-9ca705, d-999977, d-06056a, d-685e40).
 *
 * Mechanism: a guard decided from one character or word next to the number, whatever the
 * context said.
 *  - Round brackets: a lone capital ("vitamin D (23)"), a year ("in 1998 (24)") or a
 *    lowercase "group"/"trial" before the bracket read as a statistic, a number or a label.
 *  - Unicode superscripts: a digit, percent sign or space before the superscript lost it
 *    ("COVID-19¹²", "45%³¹", "a note ³²"); a single capital before ² or ³ read as an
 *    exponent ("vitamin D²"); superscripts on author names above an affiliation list
 *    were read as citations ("John Smith¹").
 *  - Issues: the glued, "refs.", compound and standalone branches never attached
 *    numericIssues, and the standalone branch capped members at 300 whatever the list length.
 * Controls: statistics, powers of ten, isotopes, exponent letters, labels, footnotes.
 */
import { describe, it, expect } from '@jest/globals';
import { detectNumericCitations } from '../src/numericCitationDetector.js';

const refs = (n: number) => '\n\nReferences\n\n' + Array.from({ length: n }, (_, i) => `${i + 1}. Author A, Other B. A title number ${i + 1}. J Res. 2001;${i + 1}:1-9.`).join('\n') + '\n';
const read = (body: string, n = 40) => detectNumericCitations(body + refs(n)).map((c) => `${c.raw}:${(c.citationNumbers ?? []).join(',')}`);
const R = 'The effect was found in earlier work (1). Later studies agreed (2, 3). Others disagree (4–6). ';
const S = 'The effect was found in earlier work¹. Later studies agreed²,³. Others disagree⁴⁻⁶. More work⁷. Again⁸. ';

describe('round brackets after a capital, a year or a prose noun', () => {
  const got = read(R + 'Low vitamin D (23) predicts it. Introduced in 1998 (24) it spread. A randomized trial (12) tested it. The control group (14) did not.');
  for (const c of ['(23):23', '(24):24', '(12):12', '(14):14']) it(`reads ${c}`, () => expect(got).toContain(c));
  const ctl = read(R + 'We found t (23) = 2.1 and F (2, 30) = 4.1. In Group (21) and Table (22). Between 10 (14) units. In 1998 (24) = x.');
  for (const c of ['(23):23', '(2, 30):2,30', '(21):21', '(22):22', '(14):14', '(24):24']) it(`control: never ${c}`, () => expect(ctl).not.toContain(c));
});

describe('superscripts after a digit, a percent sign or a space', () => {
  const got = read(S + 'In COVID-19¹² cases rose. About 45%³¹ agreed. A note ³² here. IL-6⁹ too.');
  for (const c of ['¹²:12', '³¹:31', '³²:32', '⁹:9']) it(`reads ${c}`, () => expect(got).toContain(c));
  const ctl = read(S + 'We used 10¹⁶ cells and 2×10¹⁹ and 1x10¹⁷ cells. The ³²P label and ¹H NMR.');
  for (const c of ['¹⁶:16', '¹⁹:19', '¹⁷:17', '³²:32', '¹:1']) {
    it(`control: never ${c}`, () => expect(ctl.filter((x) => x === c).length).toBe(c === '¹:1' ? 1 : 0));
  }
});

describe('a ² or ³ on a single capital', () => {
  it('is a citation when it is the next number first cited', () => {
    expect(read('Low vitamin D¹ levels. Low vitamin D² levels. Group A³ was larger.')).toEqual(['¹:1', '²:2', '³:3']);
  });
  it('control: statistics and exponents stay out', () => {
    expect(read('Work¹. The R² was .4. I² was 30%. Q² and T² and F² and H² and x². Then more².')).toEqual(['¹:1', '²:2']);
  });
  it.each([
    ['a variable letter', 'Work¹. Then the variable X² increases.'],
    ['an axis letter after "the"', 'Work¹. Plotted on the Y² scale.'],
    ['a capital after "parameter"', 'Work¹. The parameter K² was fixed.'],
    ['a capital after "matrix"', 'Work¹. The matrix A² is singular.'],
    ['a capital after "coefficient"', 'Work¹. The coefficient B² grew.'],
  ])('control: a maths symbol is an exponent (%s)', (_n, t) => {
    expect(read(t)).toEqual(['¹:1']);
  });
  it('control: a capital after citation 8 is not the next number', () => {
    expect(read(S + 'Low vitamin D² levels later.')).not.toContain('²:2');
  });
});

describe('author affiliation labels', () => {
  it('names above an affiliation list are not citations', () => {
    const got = read('John Smith¹, Jane Doe² and Ann Lee³\n¹ University of X\n² Department of Y\n³ Institute Z\n\nAbstract\n' + S);
    expect(got).toEqual(['¹:1', '²,³:2,3', '⁴⁻⁶:4,5,6', '⁷:7', '⁸:8']);
  });
  it('control: a footnote line with no institution changes nothing', () => {
    expect(read('Intro by Smith¹ here. ' + S.slice(39) + '\n¹ This footnote explains.\n')).toContain('¹:1');
  });
});

describe('numericIssues in every branch', () => {
  const issues = (body: string, n: number) => detectNumericCitations(body + refs(n)).flatMap((c) => (c.numericIssues ?? []).map((i: { kind: string }) => `${c.raw}:${i.kind}`));
  it('glued', () => expect(issues('Many studies1–150. Others agree2. Then more3. And4. And5.', 200)).toContain('s1–150:long-range'));
  it('refs.', () => expect(issues('As shown in refs. 1-150, it holds [151].', 200)).toContain('1-150:long-range'));
  it('compound', () => expect(issues('In COVID-1910-150 it rose.', 200)).toContain('10-150:long-range'));
  it('standalone', () => expect(issues('One claim.\n1–150\nAnother.\n151\nA third.\n152\nEnd.', 200)).toContain('1–150:long-range'));
  it('standalone reads members up to the list length, not 300', () => {
    const t = 'One claim.\n310\nAnother.\n311\nA third.\n312\nEnd.' + refs(320);
    expect(detectNumericCitations(t, t.indexOf('References')).map((c) => c.raw)).toEqual(['310', '311', '312']);
  });
});
