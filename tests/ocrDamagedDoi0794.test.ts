/**
 * OCR- and extraction-damaged DOIs after a resolver or label (0.7.94, d-7b0436).
 * Mechanism: a DOI whose prefix lost a character or had a letter for a digit was not
 * DOI-shaped, so the entry reported no DOI. Members: the leading "1" lost (label, resolver,
 * label with a space); the letter O for zero in the prefix (alone, and with Os in the suffix).
 * Decided with doi.org: all 23 repaired corpus DOIs resolve; the unrepaired suffix does not.
 * Controls: an O in a suffix whose prefix is intact stays; a lost "." and "/" stays unreported.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const doiOf = (tail: string) =>
  parseReferences(`References\n\nSmith, J. (2010). A title here. Journal of Res, 1(2), 3-4. ${tail}\n`, 'apa')[0].doi;

describe('repaired', () => {
  it.each([
    ['leading 1 lost, label', 'doi:0.1037/a0030719', '10.1037/a0030719'],
    ['leading 1 lost, label and space', 'doi: 0.1080/09515089.2014.904197', '10.1080/09515089.2014.904197'],
    ['leading 1 lost, resolver', 'https://doi.org/0.1037/pspi0000200', '10.1037/pspi0000200'],
    ['O for zero in the prefix', 'doi:10.1O37/a0012345', '10.1037/a0012345'],
    ['O for zero in prefix and suffix', 'doi:1O.1O37//OO22-3514.8O.2.253', '10.1037//0022-3514.80.2.253'],
  ])('%s', (_n, tail, want) => expect(doiOf(tail)).toBe(want));
});

describe('controls', () => {
  it('an O in a suffix with an intact prefix stays', () => expect(doiOf('doi:10.1037/OBESITY.2010')).toBe('10.1037/OBESITY.2010'));
  it('a lost "." and "/" stays unreported', () => expect(doiOf('doi:101111.j.1365-2923.2007.02946.x')).toBeUndefined());
  it('an intact DOI is unchanged', () => expect(doiOf('https://doi.org/10.1111/1467-9280.00272')).toBe('10.1111/1467-9280.00272'));
});
