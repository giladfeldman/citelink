/**
 * Round 4 of the 0.7.92 cross-model review (Sonnet), each member reproduced before the fix:
 * - an access-note word inside the title ("Data Available on Request") cut the entry before its
 *   journal in every style reader that reads the locator before the title is known;
 * - Nature: a capitalised phrase and a number inside the title ("Results in Group B 3 months")
 *   was taken as the journal and its volume;
 * - a labelled DOI value that cannot become a DOI (".org/10.3389/….") hid the DOI printed in it;
 * - a DOI ending in "/" took the next word as its suffix ("10.1016/Retrieved").
 * All entries and DOIs are invented.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';
import type { CitationStyleType } from '../src/types.js';

function one(entry: string, style: CitationStyleType) {
  const refs = parseReferences(`Body text.\n\nReferences\n\n${entry}\n`, style);
  expect(refs).toHaveLength(1);
  return refs[0];
}
const loc = (entry: string, style: CitationStyleType) => {
  const r = one(entry, style);
  return [r.volume, (r.pages ?? '').split(/[-–]/)[0]];
};

// Before the fix AOM and IEEE failed; the other rows passed through the title-aware fill-in
// (fillSourceLocator) and stay as guards for each style reader.
describe('"Available on …" in the title: every style reader keeps the locator', () => {
  const rows: [CitationStyleType, string][] = [
    ['aom', 'Smith, J. 2019. Data Available on Request: A Study of Sharing. Journal of Things, 5(2): 10-20.'],
    ['apa', 'Smith, J. (2019). Data Available on Request: A study of sharing. Journal of Things, 5(2), 10-20.'],
    ['harvard', 'Smith, J. (2019) Data Available on Request: A study of sharing. Journal of Things, 5(2), pp. 10-20.'],
    ['vancouver', '1. Smith J. Data Available on Request: a study of sharing. J Things. 2019;5(2):10-20.'],
    ['ieee', '[1] J. Smith, "Data Available on Request: A study of sharing," J. Things, vol. 5, no. 2, pp. 10-20, 2019.'],
    ['nature', '1. Smith, J. Data Available on Request: a study of sharing. J. Things 5, 10-20 (2019).'],
    ['asa', 'Smith, John. 2019. "Data Available on Request: A Study of Sharing." Journal of Things 5(2):10-20.'],
    ['apa', 'Smith, J. (2019). Results Retrieved from Archives: A study. Journal of Things, 5(2), 10-20.'],
    ['apa', 'Smith, J. (2019). Records Accessed 3 Times: A study. Journal of Things, 5(2), 10-20.'],
  ];
  for (const [style, entry] of rows) {
    it(`${style}: ${entry.slice(0, 60)}`, () => expect(loc(entry, style)).toEqual(['5', '10']));
  }
  it('CONTROL a real access note still ends the entry', () => {
    expect(one('Agency, N. (2020). Annual report. Available on request from https://www.example.org/a, 12(3), 45.', 'apa').volume).toBeUndefined();
    expect(one('Agency, N. (2020). Annual report. Retrieved May 3, 2020, from https://www.example.org/12(3), 45', 'apa').volume).toBeUndefined();
  });
});

describe('Nature: a number inside the title is not the journal volume', () => {
  it('"Results in Group B 3 months"', () => {
    const r = one('1. Lee, A. et al. Effects of drug X. Results in Group B 3 months after dosing. Nature 580, 12–15 (2020).', 'nature');
    expect([r.title, r.source, r.volume]).toEqual(['Effects of drug X. Results in Group B 3 months after dosing', 'Nature', '580']);
  });
  it('"Phase 2 outcomes"', () => {
    const r = one('1. Lee, A. et al. A trial. Phase 2 outcomes in Cohort A 4 weeks on. Nature 580, 12–15 (2020).', 'nature');
    expect([r.title, r.source]).toEqual(['A trial. Phase 2 outcomes in Cohort A 4 weeks on', 'Nature']);
  });
  it('CONTROL an abbreviated multi-word journal still ends the title', () => {
    const r = one('1. Lee, A. A study of things. Proc. Natl Acad. Sci. USA 117, 12–15 (2020).', 'nature');
    expect([r.title, r.source, r.volume]).toEqual(['A study of things', 'Proc. Natl Acad. Sci. USA', '117']);
  });
});

describe('DOI value', () => {
  const base = 'Smith, J. (2020). A study of things. Journal of Things, 11, 12-20. ';
  it('a labelled value that cannot become a DOI gives way to the DOI inside it', () => {
    expect(one(`${base}doi:.org/10.5555/abc.2020.01234.`, 'apa').doi).toBe('10.5555/abc.2020.01234');
  });
  it('a DOI ending in "/" does not take the next word', () => {
    expect(one(`${base}doi:10.5555/ Retrieved from https://www.example.org/x`, 'apa').doi).toBeUndefined();
    expect(one(`${base}doi:10.5555/ Journal homepage`, 'apa').doi).toBeUndefined();
  });
  // Found by the corpus diff of the fix above: the rejoin must still take a real suffix piece.
  const split: [string, string][] = [
    ['https://doi.org/10.5555/osf.io/ amsrp', '10.5555/osf.io/amsrp'],
    ['https://doi.org/10.5555/ dans-zdh-ebhk', '10.5555/dans-zdh-ebhk'],
    ['https://doi.org/10.5555/ CRAN.package.abc', '10.5555/CRAN.package.abc'],
    ['https://doi.org/10/ gndfkf', '10/gndfkf'],
    ['(doi:10.5555/j.1365-2664.2007.01377. x)', '10.5555/j.1365-2664.2007.01377.x'],
    ['(doi:2013056510.5555/rstb. 2013.0565)', '10.5555/rstb.2013.0565'],
    ['https://doi.org/10.5555/j. jarmac.2019.01.001', '10.5555/j.jarmac.2019.01.001'],
  ];
  for (const [tail, doi] of split) it(`rejoined: ${tail}`, () => expect(one(`${base}${tail}`, 'apa').doi).toBe(doi));
  it('not joined: a closed bracket, a publisher page word, a trailing "/"', () => {
    expect(one(`${base}(doi:10.5555/9781400840908). See https://www.example.org/x`, 'apa').doi).toBe('10.5555/9781400840908');
    expect(one(`${base}https://doi.org/10.5555/abc.2012.00079/ full`, 'apa').doi).toBe('10.5555/abc.2012.00079');
    expect(one(`${base}https://doi.org/10.5555/abc.2012.00079/`, 'apa').doi).toBe('10.5555/abc.2012.00079');
    expect(one(`${base}https://doi.org/10.5555/abc.12. Journal homepage`, 'apa').doi).toBe('10.5555/abc.12');
  });
  it('a complete DOI ending a sentence does not take the next DOI, address or text', () => {
    const D = '10.5555/abc.2020.1';
    for (const next of ['https://doi.org/10.5555/xyz.1', 'doi.org/10.5555/xyz.1', 'org/10.5555/xyz.1', '5555/xyz.2020.1', 'vonNeumann,J.&Morgenstern,O.(1947).', 'SI:SocialNorms2015.']) {
      expect(one(`${base}https://doi.org/${D}. ${next}`, 'apa').doi).toBe(D);
    }
    expect(one(`${base}https://doi.org/10.5555/abc.1989. tb02601.x/abstract`, 'apa').doi).toBe('10.5555/abc.1989.tb02601.x');
    expect(one(`${base}https://doi.org/10.5555/abc.2011.02. 011[`, 'apa').doi).toBe('10.5555/abc.2011.02.011');
    expect(one(`${base}https://doi.org/10.5555/(sici)1099-0992(199807/08)28:4<647::aid-ejsp887>3.0. co;2-0`, 'apa').doi)
      .toBe('10.5555/(sici)1099-0992(199807/08)28:4<647::aid-ejsp887>3.0.co;2-0');
  });
  it('CONTROL the piece after "10.xxxx/" may hold a colon or a number and "/"', () => {
    expect(one(`${base}https://doi.org/10.5555/ acprof:oso/9780199928057.003.0014`, 'apa').doi).toBe('10.5555/acprof:oso/9780199928057.003.0014');
    expect(one(`${base}https://doi.org/10.5555/ b:joyo.0000048062.81471.5b`, 'apa').doi).toBe('10.5555/b:joyo.0000048062.81471.5b');
    expect(one(`${base}https://doi.org/10.5555/ 2011/156869`, 'apa').doi).toBe('10.5555/2011/156869');
    expect(one(`${base}https://doi.org/10.5555/ 0956797610397055http://example.org`, 'apa').doi).toBe('10.5555/0956797610397055');
  });
  it('CONTROL a suffix split at a line wrap is still rejoined', () => {
    expect(one(`${base}doi:10.5555/ 0146167213508791`, 'apa').doi).toBe('10.5555/0146167213508791');
    expect(one(`${base}(doi:10.5555/j.abcd. 2017.05.009)`, 'apa').doi).toBe('10.5555/j.abcd.2017.05.009');
  });
});
