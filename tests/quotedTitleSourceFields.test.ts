/**
 * A title printed inside quotation marks ends at its closing quote (Q1 matrix B, Harvard cell).
 *
 * Harvard prints "(2014) 'Title', Journal, 27(3), pp. 412-430." The title used to run to the first
 * period, which here is "pp.", so it absorbed the journal, volume and issue and the pages were lost
 * too. Every quoting shape and both apostrophe guards are covered. All references are synthetic.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const parse = (line: string) => parseReferences(`References\n${line}\n`, 'harvard' as any)[0] as any;

const CASES: Array<[string, string, string, string | undefined]> = [
  ['single quotes, pp.', `Okonkwo, A.B. (2014) 'Memory and choice in older adults', Journal of Test Methods, 27(3), pp. 412-430.`, 'Memory and choice in older adults', '3'],
  ['double quotes, pp.', `Okonkwo, A.B. (2014) "Memory and choice in older adults", Journal of Test Methods, 27(3), pp. 412-430.`, 'Memory and choice in older adults', '3'],
  ['curly quotes, pp.', `Okonkwo, A.B. (2014) ‘Memory and choice in older adults’, Journal of Test Methods, 27(3), pp. 412-430.`, 'Memory and choice in older adults', '3'],
  ['comma inside the quote', `Okonkwo, A.B. (2014) 'Memory and choice,' Journal of Test Methods, 27(3), 412-430.`, 'Memory and choice', '3'],
  ['plural apostrophe inside the title', `Okonkwo, A.B. (2014) 'What parents' views say about choice', Journal of Test Methods, 27(3), pp. 412-430.`, "What parents' views say about choice", '3'],
  ['question mark before the closing quote', `Okonkwo, A.B. (2014) 'Is memory a choice?', Journal of Test Methods, 27, pp. 412-430.`, 'Is memory a choice?', undefined],
];

describe('quoted title ends at its closing quote; source fields survive', () => {
  for (const [name, line, title, issue] of CASES)
    it(name, () => {
      const r = parse(line);
      expect(r.title).toBe(title);
      expect(r.volume).toBe('27');
      expect(r.issue).toBe(issue);
      expect(r.pages).toBe('412-430');
    });

  it('an unquoted APA title with pp. keeps its volume, issue and pages', () => {
    const r = parse(`Okonkwo, A. B. (2014). Memory and choice in older adults. Journal of Test Methods, 27(3), pp. 412-430.`);
    expect([r.volume, r.issue, r.pages]).toEqual(['27', '3', '412-430']);
  });

  it("a title that opens with an elided apostrophe ('Tis) is not read as quoted", () => {
    const r = parse(`Okonkwo, A. B. (2014). 'Tis the season: memory. Journal of Test Methods, 27(3), 412-430.`);
    expect(r.title).toBe("'Tis the season: memory.");
  });
});
