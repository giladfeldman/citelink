/**
 * The APA citation-form check reads each parenthesis and each ";" member (0.7.96).
 *
 * Mechanism: each check was one pattern over the whole citation text, blind to parentheses and to
 * the author's shape. "(Smith et al. 2020)" was reported as missing parentheses (it has them; the
 * comma is missing), a missing comma was seen only after a single bare word, "et al" without its
 * stop only straight after "(", and three names only as three ASCII words.
 *
 * The grid renders one citation for each author shape in each form and asks for exactly the codes
 * that form earns.
 */
import { describe, it, expect } from '@jest/globals';
import { validateCitationFormat } from '../src/styleValidation/apaStyleValidator.js';

const AUTHORS: Record<string, string> = {
  single: 'Smith',
  two: 'Smith & Lee',
  twoAnd: 'Smith and Lee',
  etAl: 'Smith et al.',
  particle: 'van der Berg',
  accented: 'Müller',
  hyphen: 'Smith-Jones',
  apostrophe: "O'Brien",
  org: 'World Health Organization',
};

const codes = (t: string) => validateCitationFormat({ id: 'c', citation_text: t } as never).map((v) => v.code).sort();

const cells: [string, string, string, string[]][] = [];
for (const [shape, a] of Object.entries(AUTHORS)) {
  cells.push([shape, 'parenthetical', `(${a}, 2020)`, []]);
  cells.push([shape, 'no comma', `(${a} 2020)`, ['CITATION_MISSING_COMMA']]);
  cells.push([shape, 'no comma, second member', `(Kass, 1995; ${a} 2020)`, ['CITATION_MISSING_COMMA']]);
  cells.push([shape, 'no comma, after a lead word', `(see ${a} 2020)`, ['CITATION_MISSING_COMMA']]);
  cells.push([shape, 'narrative', `${a} (2020)`, []]);
  cells.push([shape, 'with a page', `(${a}, 2020, p. 4)`, []]);
}
for (const shape of ['etAl', 'two'] as const) {
  cells.push([shape, 'no parentheses', `as shown by ${AUTHORS[shape]}, 2020, the effect`, ['CITATION_MISSING_PARENS']]);
  cells.push([shape, 'no parentheses, no comma', `as shown by ${AUTHORS[shape]} 2020, the effect`, ['CITATION_MISSING_PARENS']]);
}
// A single name or an organisation before ", 2020" outside parentheses is not read as a citation:
// "born in Boston, 1985" has the same shape (second-model review, 2026-12-07).
for (const shape of ['single', 'org'] as const) {
  cells.push([shape, 'no parentheses (not read)', `as shown by ${AUTHORS[shape]}, 2020, the effect`, []]);
}

describe('citation form, every author shape', () => {
  it.each(cells)('%s, %s: %s', (_shape, _form, text, want) => {
    expect(codes(text)).toEqual(want);
  });
});

describe('the reported case and the other codes', () => {
  it('"(Smith et al. 2020)" is a missing comma, not missing parentheses', () => {
    expect(codes('(Smith et al. 2020)')).toEqual(['CITATION_MISSING_COMMA']);
  });

  it('"Smith et al. 2020" with no parentheses is missing parentheses', () => {
    expect(codes('Smith et al. 2020')).toEqual(['CITATION_MISSING_PARENS']);
  });

  it.each([
    ['(Smith et al, 2020)'],
    ['Smith et al (2020)'],
    ['(Kass, 1995; Smith et al, 2020)'],
  ])('"et al" without its stop: %s', (t) => {
    expect(codes(t)).toContain('CITATION_MISSING_PERIOD');
  });

  it.each([
    ['(Smith, Jones, & Lee, 2020)'],
    ['(Müller, Øster, & Ñúñez, 2020)'],
    ['(Smith, Jones, and Lee, 2020)'],
    ['(Kass, 1995; Smith, Jones, & Lee, 2020)'],
    ['Smith, Jones, and Lee (2020)'],
  ])('three names instead of et al.: %s', (t) => {
    expect(codes(t)).toContain('CITATION_SHOULD_USE_ET_AL');
  });

  // Found by a second-model review (Sonnet, 2026-12-07), each reproduced first.
  it.each([
    ['(Smith, 2020, see also Lee 2021)', ['CITATION_MISSING_COMMA']],
    ['(Smith 1850)', ['CITATION_MISSING_COMMA']],
    ['(Freud 1856/1953)', ['CITATION_MISSING_COMMA']],
    ['Smith (2020) and Jones, Lee, and Wu (2021)', ['CITATION_SHOULD_USE_ET_AL']],
    ['Smith, Jones, and Lee (2020; see also Kim, 2021)', ['CITATION_SHOULD_USE_ET_AL']],
    ['(Smith 2020 and Lee 2021)', ['CITATION_MISSING_COMMA']],
    ['(Smith, 2020 and Lee 2021)', ['CITATION_MISSING_COMMA']],
    ['(Smith, 2020 (see (Appendix B)); Lee 2021)', ['CITATION_MISSING_COMMA']],
  ])('a second citation in one member, an old year, a second narrative group: %s', (t, want) => {
    expect(codes(t)).toEqual(want);
  });

  it.each([
    ['(March 2020)'],
    ['(Spring 2020)'],
    ['(Smith, 2020 (see Appendix))'],
    ['(Smith, 2020, p. 4 (emphasis added))'],
    ['(Smith, 2020'],
    ['(Department of Health, Education, and Welfare, 2020)'],
    ['Department of Health, Education, and Welfare (2020)'],
    ['(Smith, J., & Lee, K., 2020)'],
    ['(Freud, 1856/1953)'],
    ['born in Boston, 1985'],
    ['(Tokyo 2020 Olympics)'],
    ['(Winter Olympics 2022)'],
    ['(Johns Hopkins University, Baltimore, Maryland, 2020)'],
    ['(Smith, Jr., & Lee, 2020)'],
    ['Furthermore, Smith, and Lee (2020)'],
    ['(Smith, 2020 (see (Appendix B)))'],
  ])('no code for a date, a nested or unclosed parenthesis, an organisation, initials, a place: %s', (t) => {
    expect(codes(t)).toEqual([]);
  });

  it.each([
    ['(2020)'],
    ['(e.g., 2020)'],
    ['(N = 2020)'],
    ['(Study 2, 2020)'],
    ['in March, 2020, the study ran'],
    ['(Smith, 2019, 2020)'],
    ['(Smith & Lee, 2020)'],
    ['(Smith, n.d.)'],
    ['(Smith, in press)'],
  ])('no code for a well-formed or non-citation text: %s', (t) => {
    expect(codes(t)).toEqual([]);
  });
});
