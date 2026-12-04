/**
 * d-5d9e39: two locator shapes gave no volume or pages: APA with a colon before the pages
 * ('Journal, 14: 1-59.') and Vancouver with no colon after the issue ('1971; 9 (1) 97-113.').
 * Each with and without an issue, plus controls. Synthetic references.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const first = (line: string, style: string) => (parseReferences(`References\n${line}\n`, style as any) as any[])[0];

describe('colon and colon-less locators', () => {
  it.each([
    ['APA comma then colon', 'apa', 'Okonkwo, A. B. (1971). Memory and choice. Journal of Test Methods, 14: 1-59.', '14', undefined, '1-59'],
    ['APA comma then colon, with issue', 'apa', 'Okonkwo, A. B. (1971). Memory and choice. Journal of Test Methods, 14(2): 1-59.', '14', '2', '1-59'],
    ['APA comma then colon, DOI after', 'apa', 'Okonkwo, A. B. (1971). Memory and choice. Journal of Test Methods, 14: 1-59. https://doi.org/10.5555/x1', '14', undefined, '1-59'],
    ['Vancouver issue then pages, no colon', 'vancouver', '1. Okonkwo AB. Memory and choice. J Test Methods. 1971; 9 (1) 97-113.', '9', '1', '97-113'],
    ['Vancouver issue then pages, no spaces before', 'vancouver', '1. Okonkwo AB. Memory and choice. J Test Methods. 1971;9(1) 97-113.', '9', '1', '97-113'],
  ])('%s', (_n, style, line, vol, iss, pages) => {
    const r = first(line, style);
    expect(r.volume).toBe(vol);
    expect(r.issue ?? undefined).toBe(iss);
    expect(r.pages).toBe(pages);
  });

  it('control: Vancouver with the colon still reads', () => {
    const r = first('1. Okonkwo AB. Memory and choice. J Test Methods. 1971;9(1):97-113.', 'vancouver');
    expect([r.volume, r.issue, r.pages]).toEqual(['9', '1', '97-113']);
  });

  it('control: a report year before a colon is not a volume', () => {
    const r = first('Okonkwo, A. B. (2020). Annual report, 2020: Memory and choice. Test Press.', 'apa');
    expect(r.volume).toBeUndefined();
  });
});
