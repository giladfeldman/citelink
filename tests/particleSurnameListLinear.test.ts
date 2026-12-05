/**
 * d-18b616: the APA surname pattern must take time linear in the number of particle surnames.
 *
 * "De La Cruz" could be read three equal ways, so a list of such names that then failed was retried
 * about 3^n ways (13 names: up to 46 s on 0.7.90-0.7.92). Each name now has one reading. The timing
 * cases use lists that fail at the end (a single-letter last name), the worst case, and lists that
 * match. The reading cases pin that every particle shape still gives the same authors. Synthetic text.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';

const letters = (i: number) => String.fromCharCode(97 + (i % 26));
const LISTS: Record<string, (i: number) => string> = {
  'De La Name': (i) => `De La Cruzo${letters(i)}`,
  'Van Der Name': (i) => `Van Der Berg${letters(i)}`,
  'van der Name': (i) => `van der Berg${letters(i)}`,
  'Santos Name': (i) => `Santos Silva${letters(i)}`,
  'Name de la Name': (i) => `Garci${letters(i)} de la Cruz`,
};

describe('particle-surname lists are linear', () => {
  // The first call pays a one-time setup (about 0.4-0.6 s, the same on 0.7.92); time the lists, not it.
  beforeAll(() => { detectCitations('Prior work agrees (Smith, 2001). More text.'); });
  for (const [name, mk] of Object.entries(LISTS)) {
    it(`${name}: 16 names that match, under 1 s`, () => {
      const text = `Prior work agrees (${Array.from({ length: 16 }, (_, i) => mk(i)).join(', ')}, 2001). More text.`;
      const t0 = Date.now();
      detectCitations(text);
      expect(Date.now() - t0).toBeLessThan(1000);
    });
    it(`${name}: 16 names that fail at the end, under 1 s`, () => {
      const text = `Prior work agrees (${Array.from({ length: 16 }, (_, i) => mk(i)).join(', ')}, De La X, 2001). More text.`;
      const t0 = Date.now();
      detectCitations(text);
      expect(Date.now() - t0).toBeLessThan(1000);
    });
  }
});

const first = (text: string) => detectCitations(text).map((c: any) => (c.authors || []).map((a: any) => a.raw).join(' | '));

describe('particle surnames keep their reading', () => {
  const CASES: Array<[string, string]> = [
    ['(De La Cruz, 2001)', 'De La Cruz'],
    ['(Van Der Berg & Smith, 2001)', 'Van Der Berg'],
    ['(van der Berg & Smith, 2001)', 'van der Berg'],
    ['(Santos Silva, 2001)', 'Santos Silva'],
    ['(Garcia de la Cruz, 2001)', 'Garcia de la Cruz'], // 0.7.94: the whole surname, as the reference parser now keys it (d-b25c80)
    ['(Le et al., 2019)', 'Le'],
    ['(Le & Tran, 2019)', 'Le'],
    ['(Da Silva, Le, & Van Vliet, 2019)', 'Da Silva'],
    ["(van't Veer, 2002)", "van't Veer"],
    ['(Mac Donald, 2010)', 'Mac Donald'],
  ];
  for (const [cite, firstAuthor] of CASES)
    it(cite, () => {
      const got = first(`Prior work agrees ${cite}. More text.`);
      expect(got).toHaveLength(1);
      expect(got[0].startsWith(firstAuthor)).toBe(true);
    });
});

// A particle-word surname as a ';'-bundle member. Several member matchers run case-insensitively, where
// the "not before a capitalised word" guard also saw "et" and "and" as capitalised and dropped the member
// (fpsyg.2020.01540 lost "Le et al., 2019" on the JATS item gate). Each case: the bundle and the expected
// first-author surname of each member, in order.
describe('particle-word surnames inside a ; bundle', () => {
  const CASES: Array<[string, string[]]> = [
    ['(Lovibond and Lovibond, 1995; Le et al., 2019)', ['Lovibond', 'Le']],
    ['(Smith, 1995; Le and Ng, 2019)', ['Smith', 'Le']],
    ['(Le et al., 2019; Smith, 1995)', ['Le', 'Smith']],
    ['(Smith, 1995; Van et al., 2019)', ['Smith', 'Van']],
    ['(Smith, 1995; De et al., 2019)', ['Smith', 'De']],
    ['(Smith, 1995; Le, 2019)', ['Smith', 'Le']],
    ['(Smith, 1995; Lee et al., 2019)', ['Smith', 'Lee']],
  ];
  for (const [cite, firsts] of CASES) {
    it(cite, () => {
      const got = detectCitations(`Prior work agrees ${cite}. More text.`).map((c) => c.authors[0]?.raw);
      expect(got).toEqual(firsts);
    });
  }
});
