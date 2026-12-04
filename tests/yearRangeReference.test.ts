/**
 * d-656198: a reference dated with a year range was dropped (no year found, so the entry failed the
 * author + year check). Every shape of the range, alone and inside a list. The first year is the key,
 * as the APA in-text reader keys "(Okonkwo, 2019–2020)". Synthetic references.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const parse = (text: string, style: string) => parseReferences(`References\n${text}\n`, style as any) as any[];
const TAIL_H = 'Memory and choice. Journal of Test Methods 27, 412-430.';
const TAIL_A = 'Memory and choice. Journal of Test Methods, 27, 412-430.';

const CASES: Array<[string, string, string, string, string | undefined]> = [
  ['Harvard bare, en dash, comma before', 'harvard', `Okonkwo, A., 2019–2020. ${TAIL_H}`, '2019', undefined],
  ['Harvard bare, short second year, no comma', 'harvard', `Okonkwo, A. B. 2019-20. ${TAIL_H}`, '2019', undefined],
  ['APA in parentheses', 'apa', `Okonkwo, A. (2019–2020). ${TAIL_A}`, '2019', undefined],
  ['Harvard in parentheses', 'harvard', `Okonkwo, A. (2019–2020) ${TAIL_H}`, '2019', undefined],
  ['APA range with a letter', 'apa', `Okonkwo, A. (2019–2020a). ${TAIL_A}`, '2019', 'a'],
  ['em dash', 'apa', `Okonkwo, A. (2019—2020). ${TAIL_A}`, '2019', undefined],
];

describe('year-range reference dates', () => {
  for (const [name, style, line, year, suffix] of CASES)
    it(name, () => {
      const r = parse(line, style);
      expect(r).toHaveLength(1);
      expect(r[0].authors[0].lastName).toBe('Okonkwo');
      expect(r[0].year).toBe(year);
      expect(r[0].yearSuffix ?? undefined).toBe(suffix);
      expect(r[0].title).toBe('Memory and choice.');
    });

  it('a ranged entry inside a Harvard list is kept beside its neighbour', () => {
    const r = parse(`Okonkwo, A., 2019–2020. ${TAIL_H}\nLindqvist, C., 2018. Other work. Journal of Test Methods 26, 1-20.`, 'harvard');
    expect(r.map((x) => [x.authors[0].lastName, x.year])).toEqual([['Okonkwo', '2019'], ['Lindqvist', '2018']]);
  });

  it('control: a page range in locator position is not the year', () => {
    const r = parse('Okonkwo, A. (2019). Memory and choice. Philosophical Transactions B, 365, 2009–2021.', 'apa');
    expect(r[0].year).toBe('2019');
    expect(r[0].pages).toBe('2009–2021');
  });

  it('control: a range inside the title of a bare-year entry is not the year', () => {
    const r = parse('Okonkwo, A., 2019. Memory and choice (1990–2000). Journal of Test Methods 27, 412-430.', 'harvard');
    expect(r[0].year).toBe('2019');
    expect(r[0].title).toBe('Memory and choice (1990–2000).');
  });
});
