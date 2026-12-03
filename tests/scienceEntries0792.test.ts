/**
 * d-89278d: Science-format references ("J. P. A. Ioannidis, M. R. Munafo, Title. Journal 18,
 * 235–241 (2014).") in a paper detected as IEEE or Nature. Mechanism: (1) the next numbered entry
 * glued on after a DOI with no line break ("…0020124.10. C. G. Begley, …") was not split, so the
 * second entry was lost and the first took its year; (2) the IEEE reader, finding no quoted title,
 * kept one author and read the next author's initial as the title. All entries are invented.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';
import type { CitationStyleType } from '../src/types.js';

function refsOf(section: string, style: CitationStyleType) {
  return parseReferences(`Body text.\n\nReferences\n\n${section}\n`, style);
}

const GLUED = '9. J. P. A. Ionides, Why most findings are false. PLoS Med. 2 (2005), doi: 10.1371/journal.pmed.0020124.10. C. G. Begs, L. M. Elli, Raise standards for research. Nature 483, 531–533 (2012).';

describe('an entry glued on after a DOI is split at the next list number', () => {
  for (const style of ['ieee', 'nature'] as CitationStyleType[]) {
    it(style, () => {
      const refs = refsOf(GLUED, style);
      expect(refs.map(r => r.listNumber)).toEqual([9, 10]);
      expect(refs.map(r => r.year)).toEqual(['2005', '2012']);
      expect(refs[0].doi).toBe('10.1371/journal.pmed.0020124');
      expect(refs[1].allAuthorLastNames).toEqual(['Begs', 'Elli']);
    });
  }
  it('a number that is not the next one does not split', () => {
    const refs = refsOf('9. J. Smit, A title here. Journal 2 (2005), doi: 10.1/x.12. C. Jones, Other. Nature 4, 1–2 (2012).', 'ieee');
    expect(refs).toHaveLength(1);
  });
});

describe('a Science-format entry in an IEEE-detected paper', () => {
  it('keeps every author and the real title', () => {
    const refs = refsOf('1. J. P. A. Ionides, M. R. Muna, P. Fusar, Publication and other reporting biases. Trends Cogn. Sci. 18, 235–241 (2014).', 'ieee');
    expect(refs[0].allAuthorLastNames).toEqual(['Ionides', 'Muna', 'Fusar']);
    expect(refs[0].title).toBe('Publication and other reporting biases');
    expect([refs[0].year, refs[0].volume, refs[0].pages]).toEqual(['2014', '18', '235–241']);
  });
  it('"Surname, et al.," keys the first author', () => {
    const refs = refsOf('1. T. Errin, et al., An open investigation of cancer biology. eLife 3, e04333 (2014).', 'ieee');
    expect(refs[0].firstAuthorLastName).toBe('Errin');
  });
  it('a roman part number after a colon stays in the title', () => {
    const refs = refsOf('1. B. A. Nose, J. R. Spie, Scientific utopia: II. Restructuring incentives and practices. Perspect. Psychol. Sci. 7, 615–631 (2012).', 'nature');
    expect(refs[0].title).toBe('Scientific utopia: II. Restructuring incentives and practices');
  });
  it('a real IEEE entry with a quoted title is unchanged', () => {
    const refs = refsOf('[1] J. A. Smith, B. Jones, "A title of the work," IEEE Trans. Things, vol. 19, no. 6, pp. 716–723, 1974.', 'ieee');
    expect(refs[0].allAuthorLastNames).toEqual(['Smith', 'Jones']);
    expect(refs[0].title).toBe('A title of the work');
  });
});
