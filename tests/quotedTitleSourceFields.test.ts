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

// A title that OPENS with a quoted phrase and goes on is one title, not the quote alone (found by the
// 0.7.93 release corpus diff: "'I'm out of the loop': Ostracism through information exclusion" was cut
// to "I'm out of the loop"). Each case: the reference and the full title that must survive. Synthetic.
describe('a quoted phrase that opens a longer title is kept with the rest', () => {
  const APA = (t: string) => parseReferences(`References\nOkonkwo, A. B. (2009). ${t} Journal of Test Methods, 12, 157-174.\n`, 'apa' as any)[0] as any;
  const KEEP: Array<[string, string]> = [
    ['single quotes then a colon', `'Out of the loop': Memory through exclusion.`],
    ['double quotes then a colon', `"Out of the loop": Memory through exclusion.`],
    ['curly quotes then a colon', `‘Out of the loop’: Memory through exclusion.`],
    ['double quotes then more words', `"Nudge" units in government: A review.`],
    ['single quotes then a semicolon', `'Out of the loop'; memory through exclusion.`],
    ['exclamation inside double quotes then more title', `"We the people!" Bay area activism in the 1960s.`],
    ['question inside double quotes then more title', `"Is it fun?" Narcissism and rejection.`],
    ['exclamation inside single quotes then more title', `'I need help!' Social class and help-seeking.`],
    ['comma inside the quote then lowercase words', `"Some," and possibly all, memory traces are slow: Evidence from tests.`],
    ['period inside the quote then a new sentence', `"I'm just being honest." When and why honesty helps.`],
    ['ellipsis inside the quote then a colon', `"Some of my friends are kind…": Friendship and attitudes.`],
    ['a dash after the quote', `"I have some doubts..." - Beliefs predict acceptance.`],
    ['several quoted phrases then a colon', `"Alkie," "frat brother," and "jock": Perceived types of students.`],
    ['quoted names in a list, a number in the title', `'Lyin' Ted', 'Crooked Hillary', and 'Deceptive Donald': Lies in the 2016 debates.`],
    ['a comma after the quote then lowercase words', `"Brief lives", chiefly of contemporaries, set down between 1669 & 1696.`],
    // 0.7.94 release check: a number in the title after the quote is not the volume.
    ['a quote then a title holding a year', `"Lyin Ted" Lies in 2016 presidential debates.`],
    ['a quote then a title holding a decade', `'I need help!' Social class in the 1990s.`],
    ['a comma inside the quote, then a title holding a decade', `"Power to the people," Bay area 1960s activism.`],
  ];
  for (const [name, title] of KEEP)
    it(name, () => {
      const r = APA(title);
      // the parser writes curly quotes as straight ones (unchanged behaviour)
      expect(r.title).toBe(title.replace(/[‘’]/g, "'"));
      expect(r.volume).toBe('12');
      expect(r.pages).toBe('157-174');
    });
});

// A chapter title in quotes followed by "in" and the book (Frontiers style) is the quote alone.
describe('a quoted chapter title followed by "in" is the title', () => {
  it('"Revision processes," in The test handbook…', () => {
    const r = parseReferences(`References
Okonkwo, A. B., and Lee, C. (2009). "Revision processes," in The test handbook of writing, eds R. Beard and D. Myhill (Thousand Oaks, CA: SAGE), 80-97.
`, 'apa' as any)[0] as any;
    expect(r.title).toBe('Revision processes');
  });
});
