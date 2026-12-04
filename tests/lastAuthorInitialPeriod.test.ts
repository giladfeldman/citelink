/**
 * d-5bc58e: the author after '&' (or 'and') lost the period of its last initial ('Lindqvist, C. D'),
 * unlike every author before it. Same reading for every position and connector. Synthetic references.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const first = (text: string, style = 'apa') => (parseReferences(`References\n${text}\n`, style as any) as any[])[0];
const TAIL = '(2014). Memory and choice. Journal of Test Methods, 27(3), 412-430.';

describe('the last author keeps the period of its initials', () => {
  it.each([
    ['two initials after &', `Okonkwo, A. B., & Lindqvist, C. D. ${TAIL}`, 'C. D.'],
    ['one initial after &', `Okonkwo, A. B., & Lindqvist, C. ${TAIL}`, 'C.'],
    ['three authors, & before the last', `Okonkwo, A. B., Park, J., & Lindqvist, C. D. ${TAIL}`, 'C. D.'],
    ['hyphenated initials after &', `Okonkwo, A. B., & Lindqvist, J.-P. ${TAIL}`, 'J.-P.'],
    ['Harvard "and"', 'Okonkwo, A.B. and Lindqvist, C.D. 2014. Memory and choice. Journal of Test Methods 27, 412-430.', 'C.D.'],
  ])('%s', (_n, line, initials) => {
    const r = first(line, _n.startsWith('Harvard') ? 'harvard' : 'apa');
    const last = r.authors[r.authors.length - 1];
    expect(last.lastName).toBe('Lindqvist');
    expect(last.initials).toBe(initials);
  });

  it('control: an author before & keeps its period as before', () => {
    expect(first(`Okonkwo, A. B., & Lindqvist, C. D. ${TAIL}`).authors[0].initials).toBe('A. B.');
  });

  it('control: an organisation after & loses only the list period', () => {
    const r = first(`Okonkwo, A. B., & World Health Organization. ${TAIL}`);
    expect(r.authors[r.authors.length - 1].lastName).toBe('World Health Organization');
  });
});

describe('hyphenated initials are initials in every position', () => {
  it.each([
    ['first', `Lindqvist, J.-P., & Okonkwo, A. B. ${TAIL}`, 0],
    ['middle', `Okonkwo, A. B., Lindqvist, J.-P., & Park, J. ${TAIL}`, 1],
    ['last', `Okonkwo, A. B., & Lindqvist, J.-P. ${TAIL}`, 2 - 1],
  ])('%s', (_n, line, idx) => {
    const a = first(line).authors[idx];
    expect(a.lastName).toBe('Lindqvist');
    expect(a.initials).toBe('J.-P.');
    expect(a.firstName).toBeUndefined();
  });
});
