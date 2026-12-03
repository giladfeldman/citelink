/**
 * 0.7.92 review (extractor rule R2: every reject path is counted). A DOI value that is not
 * DOI-shaped is not reported; each such drop is counted by reason. Entries and DOIs are invented.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences, type ReferenceRejectCounts } from '../src/referenceParser.js';

const base = 'Doe, J. (2001). A title of work. Journal of Things, 8(1), 128–141. ';
const counts = (tail: string) => {
  const r: ReferenceRejectCounts = {};
  const refs = parseReferences(`Body text.\n\nReferences\n\n${base}${tail}\n`, 'apa', r);
  expect(refs).toHaveLength(1);
  return { doi: refs[0].doi, r };
};

describe('a dropped DOI value is counted', () => {
  it('a value that is not DOI-shaped', () => {
    const { doi, r } = counts('https://doi.org/10. see the journal');
    expect(doi).toBeUndefined();
    expect(r['doi:not-doi-shaped']).toBe(1);
  });
  it('a labelled value that is not a DOI gives way, and is counted', () => {
    const { doi, r } = counts('doi:.org/ see the journal');
    expect(doi).toBeUndefined();
    expect(r['doi:labelled-not-doi']).toBe(1);
  });
  it('CONTROL a real DOI is not counted, and counting does not change the result', () => {
    const { doi, r } = counts('https://doi.org/10.5555/abc.2001.7');
    expect(doi).toBe('10.5555/abc.2001.7');
    expect(r).toEqual({});
    expect(parseReferences(`Body text.\n\nReferences\n\n${base}https://doi.org/10.5555/abc.2001.7\n`, 'apa')[0].doi).toBe(doi);
  });
});
