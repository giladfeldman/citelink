/**
 * d-cfe795: a DOI broken after the registrant AND after a word piece ('10.1002/ ejsp. 2420010202')
 * gave no DOI. Every split position of the same DOI must give the same DOI. Synthetic references.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const HEAD = 'Okonkwo, A. B. (1971). Memory and choice. European Journal of Test Methods, 1(2), 1-20.';
const doiOf = (tail: string) => (parseReferences(`References\n${HEAD} ${tail}\n`, 'apa' as any) as any[])[0].doi;

describe('one DOI, every split', () => {
  it.each([
    ['unsplit', 'https://doi.org/10.1002/ejsp.2420010202'],
    ['after the registrant and the word piece', 'https://doi.org/10.1002/ ejsp. 2420010202'],
    ['after the word piece only', 'https://doi.org/10.1002/ejsp. 2420010202'],
    ['after the registrant only', 'https://doi.org/10.1002/ ejsp.2420010202'],
    ['doi: label, split twice', 'doi:10.1002/ ejsp. 2420010202'],
    ['split twice, full stop after', 'https://doi.org/10.1002/ ejsp. 2420010202.'],
  ])('%s', (_n, tail) => {
    expect(doiOf(tail)).toBe('10.1002/ejsp.2420010202');
  });

  it('control: a capitalised word after "10.xxxx/" is not a DOI piece', () => {
    expect(doiOf('https://doi.org/10.1037/ Language. 2020 edition.')).toBeUndefined();
  });
});
