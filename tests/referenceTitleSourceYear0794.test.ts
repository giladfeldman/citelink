/**
 * Title, source and year of a reference, 0.7.94 (d-14aa92, d-ec1725, d-31811c).
 *
 * Mechanism: a field boundary was read from the first mark that can end it, whatever followed.
 *  - Quoted titles: the first single quote before a comma closed the title ("'Teachers', Parents'
 *    and Students' views'"); a lowercase-start source ("eLife", "bioRxiv", "npj Digital
 *    Medicine") read as the title going on; abbreviation periods ("J. Bus. Manag.") read as a new
 *    sentence; and a quote with no comma or period after it never closed the title.
 *  - Source: "In:" before a journal stayed in the source ("In: Biometrika").
 *  - Year: an author list cut from its "(year)." by a blank line was split off and lost, and the
 *    rest took the year range in its title ("(1985-2013)") as its year.
 * Controls: titles that go on after a quoted phrase, a lowercase continuation, a real "In"
 * chapter, an entry dated with a year range.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const FIRST = 'Aaron, B. (2001) A first entry here. Journal of Ed, 1(2), pp. 3-4.';
const second = (entry: string, style: 'harvard' | 'apa') => parseReferences(`References\n\n${FIRST}\n\n${entry}\n`, style)[1];

describe('a quoted title ends at its own closing quote', () => {
  const CASES: Array<[string, string, string, string | undefined]> = [
    ['lowercase-start source', "Smith, J. (2020) 'Title of paper', eLife, 5(2), pp. 1-9.", 'Title of paper', 'eLife'],
    ['camel-case preprint server', "Smith, J. (2020) 'Title of paper', bioRxiv, 5(2), pp. 1-9.", 'Title of paper', 'bioRxiv'],
    ['npj journal', "Smith, J. (2020) 'Title of paper', npj Digital Medicine, 5(2), pp. 1-9.", 'Title of paper', 'npj Digital Medicine'],
    ['curly quotes, eLife', 'Smith, J. (2020) “Title of paper,” eLife 5: 1-9.', 'Title of paper', 'eLife'],
    ['plural possessives inside', "Smith, J. (2020) 'Teachers', Parents' and Students' views', Journal of Ed, 5(2), pp. 1-9.", "Teachers', Parents' and Students' views", 'Journal of Ed'],
    ['abbreviated journal', "Smith, J. (2020) 'Title of paper', J. Bus. Manag. 9, pp. 1-9.", 'Title of paper', undefined],
    ['no comma after the quote', 'Smith, J. (2020) "Title of paper" Journal of Ed 9, pp. 1-9.', 'Title of paper', undefined],
    ['"?" inside, no comma', 'Smith, J. (2020) "Why now?" Journal of Ed 9, pp. 1-9.', 'Why now?', undefined],
    ['control: lowercase continuation', 'Smith, J. (2020) "Brief lives", chiefly of contemporaries. Oxford: Clarendon.', '"Brief lives", chiefly of contemporaries.', undefined],
    ['control: a quoted phrase opens the title', 'Smith, J. (2020) "Nudge" units in government. Journal of Ed 9, 1-9.', '"Nudge" units in government.', 'Journal of Ed'],
    ['control: a quoted phrase and a colon', "Smith, J. (2020) 'I'm out of the loop': Ostracism through information exclusion. Journal of Ed 9, 1-9.", "'I'm out of the loop': Ostracism through information exclusion.", 'Journal of Ed'],
  ];
  for (const style of ['harvard', 'apa'] as const) {
    for (const [name, entry, title, source] of CASES) {
      it(`${style}: ${name}`, () => {
        const r = second(entry, style);
        expect(r.title).toBe(title);
        if (source !== undefined) expect(r.source).toBe(source);
      });
    }
  }
});

describe('"In:" before a journal is not part of the source', () => {
  it('double-quoted title, APA', () => expect(parseReferences('References\n\nSmith, J. (1976). "A title here." In: Biometrika 63(3), 581-592.\n', 'apa')[0].source).toBe('Biometrika'));
  it('single-quoted title, Harvard', () => expect(parseReferences("References\n\nSmith, J. (1976) 'A title here', In: Biometrika, 63(3), pp. 581-592.\n", 'apa')[0].source).toBe('Biometrika'));
  it('control: an edited-book chapter keeps no "In" source', () => {
    const r = parseReferences('References\n\nSmith, J. (1976). A title here. In J. Doe (Ed.), Big book (pp. 1-9). Publisher.\n', 'apa')[0];
    expect(r.source ?? '').not.toMatch(/^In[:\s]/);
  });
});

describe('an author list cut from its year by a blank line', () => {
  const text = 'References\n\nNosek, B. A. (2015). A title of a paper here. Science, 1(2), 3-4.\n\nNuijten, M. B., Hartgerink, C. H. J., Van Assen, M. A. L. M., Epskamp, S., & Wicherts, J. M.\n\n(2016). The prevalence of statistical reporting errors in psychology (1985-2013). Behavior Research Methods, 48(4), 1205-1226.\n\nObels, P., Lakens, D. (2020). Analysis of open data. Advances in Methods, 3(2), 229-237.\n';
  it('is one entry with its own year and authors', () => {
    const r = parseReferences(text, 'apa').map((x) => `${x.firstAuthorLastNameNormalized}:${x.year}`);
    expect(r).toEqual(['nosek:2015', 'nuijten:2016', 'obels:2020']);
  });
  it('a fragment with no authors never takes a title range as its year', () => {
    const frag = 'References\n\nNosek, B. A. (2015). A title of a paper here. Science, 1(2), 3-4.\n\n. The prevalence of statistical reporting errors in psychology (1985-2013). Behavior Research Methods, 48(4), 1205-1226.\n';
    expect(parseReferences(frag, 'apa').map((x) => x.year)).not.toContain('1985');
  });
  it('control: an entry dated with a range keeps it', () => {
    expect(parseReferences('References\n\nSmith, J. (2019–2020). A title here. J Res, 1(2), 3-4.\n', 'apa')[0].year).toBe('2019');
  });
});
