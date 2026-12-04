/**
 * d-8d5963: an edited-book chapter or a multi-volume book prints its volume and pages in parentheses
 * after the book title. No journal locator shape read them, and a whole book's title was cut at
 * "(Vol." because that period was taken as the end of the title. Synthetic references.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const parse = (line: string) => parseReferences(`References\n${line}\n`, 'apa' as any)[0] as any;
const CHAPTER = 'Okonkwo, A. B. (2014). Memory and choice. In C. Lindqvist (Ed.), Advances in test methods';

const CASES: Array<[string, string, string | undefined, string | undefined]> = [
  ['volume and pages', `${CHAPTER} (Vol. 19, pp. 1-40). Academic Press.`, '19', '1-40'],
  ['pages only', `${CHAPTER} (pp. 1-40). Academic Press.`, undefined, '1-40'],
  ['volume only', `${CHAPTER} (Vol. 19). Academic Press.`, '19', undefined],
  ['edition, volume and pages, DOI after', 'Okonkwo, A. B. (2014). Memory and choice. In C. Lindqvist & D. Park (Eds.), Advances in test methods (2nd ed., Vol. 3, pp. 112-140). Academic Press. https://doi.org/10.5555/x1', '3', '112-140'],
  ['en dash pages', `${CHAPTER} (Vol. 4, pp. 101–118). Academic Press.`, '4', '101–118'],
];

describe('book and chapter locators in parentheses', () => {
  for (const [name, line, vol, pages] of CASES)
    it(name, () => {
      const r = parse(line);
      expect(r.volume).toBe(vol);
      expect(r.pages).toBe(pages);
      expect(r.title).toBe('Memory and choice.');
    });

  it('a whole multi-volume book keeps its full title and reads the volume', () => {
    const r = parse('Okonkwo, A. B. (2014). Advances in test methods (Vol. 2). Academic Press.');
    expect(r.title).toBe('Advances in test methods (Vol. 2).');
    expect(r.volume).toBe('2');
  });

  it('a journal article is unchanged', () => {
    const r = parse('Okonkwo, A. B. (2014). Memory and choice. Journal of Test Methods, 27(3), 412-430.');
    expect([r.volume, r.issue, r.pages]).toEqual(['27', '3', '412-430']);
  });

  it('an edition alone is not a locator', () => {
    const r = parse('Okonkwo, A. B. (2014). Advances in test methods (2nd ed.). Academic Press.');
    expect(r.volume).toBeUndefined();
    expect(r.pages).toBeUndefined();
  });
});
