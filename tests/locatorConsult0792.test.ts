/**
 * Round 3 of the 0.7.92 cross-model review: a value bound to a field it does not belong to.
 * Members reproduced before the fix: a book's or proceedings' year read as the volume, an edition
 * ("2nd ed.") read as the issue, a "10.xxxx/" path inside a web address read as the DOI (and the
 * address dropped), the IEEE label ", vol" left on the source, an Elsevier PII DOI broken by a
 * space after "(20)", "J. Smith, Jr." read as two authors, and Nature's "A. Smith and B. Jones"
 * read as one author. All entries and DOIs are invented.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';
import type { CitationStyleType } from '../src/types.js';

function one(entry: string, style: CitationStyleType) {
  const refs = parseReferences(`Body text.\n\nReferences\n\n${entry}\n`, style);
  expect(refs).toHaveLength(1);
  return refs[0];
}

describe('a year is not a volume', () => {
  it('a book publisher followed by the year (Harvard)', () => {
    const r = one('Smith, J. 2020. Methods of inquiry. Oxford: Oxford University Press, 2020.', 'harvard');
    expect(r.volume).toBeUndefined();
    expect(r.type).not.toBe('journal');
  });
  it('a book publisher followed by the year (APA)', () => {
    const r = one('Smith, J. (2020). Methods of inquiry. Oxford University Press, 2020.', 'apa');
    expect(r.volume).toBeUndefined();
  });
  it('a proceedings year before "pp."', () => {
    const r = one('1. Smith J, Lee K. Deep nets for X. In: Proceedings of the Machine Learning Conf., 2019, pp. 123–130.', 'vancouver');
    expect(r.volume).toBeUndefined();
  });
  it('a journal that numbers its volumes by year keeps the year as the volume', () => {
    const v = one('1. Abdu MA, DeFr RA. A title of work. J. Things. 2010;2010:476279.', 'vancouver');
    expect([v.volume, v.pages]).toEqual(['2010', '476279']);
    const n = one('1. Abdu MA, DeFr RA. A title of work. J. Things. 2015;2015. doi:10.5555/abc.2015.1', 'vancouver');
    expect(n.volume).toBe('2015');
    const a = one('Abdu, M. A. (2010). A title of work. Journal of Things, 2010, Article 476279.', 'apa');
    expect([a.volume, a.pages]).toEqual(['2010', '476279']);
  });
  it('a real volume is still read', () => {
    const r = one('Smith, J. (2020). A title of work. Journal of Things, 45, 123–130.', 'apa');
    expect(r.volume).toBe('45');
    expect(r.pages).toBe('123–130');
  });
});

describe('an edition is not an issue', () => {
  it('"(2nd ed.)" after the publisher', () => {
    const r = one('Smith, J. 2020. Methods. London: Routledge, 2020 (2nd ed.).', 'harvard');
    expect(r.issue).toBeUndefined();
    expect(r.volume).toBeUndefined();
  });
  it('a real issue is still read', () => {
    const r = one('Smith, J. (2020). A title of work. Journal of Things, 45(2), 123–130.', 'apa');
    expect(r.issue).toBe('2');
  });
});

describe('DOI and URL', () => {
  it('a "10.xxxx/" path inside a web address is not a DOI, and the address is kept', () => {
    const r = one('Agency, N. (2020). Annual report. https://www.example.org/files/10.5555/annual-2020.pdf', 'apa');
    expect(r.doi).toBeUndefined();
    expect(r.url).toBe('https://www.example.org/files/10.5555/annual-2020.pdf');
  });
  it('a DOI behind a library proxy or a publisher "/doi/" address is still a DOI', () => {
    expect(one('1. Doe J. A title of work. J Things. 2020;45:1–9. https://doi-org.proxy.example.edu/10.5555/abc.2020.1.', 'vancouver').doi).toBe('10.5555/abc.2020.1');
    expect(one('Doe, J. (2020). A title of work. Journal of Things, 45, 1–9. https://www.example.com/doi/full/10.5555/abc.2020.2', 'apa').doi).toBe('10.5555/abc.2020.2');
  });
  it('a bare DOI is still read', () => {
    const r = one('Doe, J. (2020). A title of work. Journal of Things, 45, 1–9. 10.5555/abc.2020.1', 'apa');
    expect(r.doi).toBe('10.5555/abc.2020.1');
  });
  it('an Elsevier PII DOI broken by a space after "(20)" is rejoined', () => {
    const r = one('Doe, J. (2020). A title. Lancet, 395, 497–506. doi:10.5555/S0000-0000(20) 30183-5', 'apa');
    expect(r.doi).toBe('10.5555/S0000-0000(20)30183-5');
  });
});

describe('IEEE', () => {
  it('the source does not end in the label ", vol"', () => {
    const r = one('[1] A. Smith and B. Jones, "Title of paper," IEEE Trans. X, vol. 3, pp. 1–9, 2019.', 'ieee');
    expect(r.source).toBe('IEEE Trans. X');
  });
  it('"J. Smith, Jr." is one author', () => {
    const r = one('[1] J. Smith, Jr., "Title of paper," IEEE Trans. X, vol. 3, pp. 1–9, 2019.', 'ieee');
    expect(r.authors.map(a => a.lastName)).toEqual(['Smith']);
    expect(r.authors[0].suffix).toBe('Jr.');
  });
});

describe('Nature initials-first authors', () => {
  it('"A. Smith and B. Jones" is two authors', () => {
    const r = one('1. A. Smith and B. Jones, Title of paper. J. Things 3, 1–9 (2019).', 'nature');
    expect(r.authors.map(a => a.lastName)).toEqual(['Smith', 'Jones']);
  });
  it('"A. Smith, Jr., B. Jones" is two authors', () => {
    const r = one('1. A. Smith, Jr., B. Jones, Title of paper. J. Things 3, 1–9 (2019).', 'nature');
    expect(r.authors.map(a => a.lastName)).toEqual(['Smith', 'Jones']);
  });
});

// Q1 parity matrix (0.7.92 QA): one invented article rendered in every style the parser
// dispatches; each must give the same volume, issue, first page, DOI, source and author count.
// Before the fix, Chicago/ASA ('"Title." Journal 12 (3): 45-67') lost the whole locator and Nature
// ('Title. J. Things 12, 45-67') gave the source "Things".
describe('locator parity matrix across styles', () => {
  const D = '10.5555/abc.2019.7';
  const rows: [CitationStyleType, string, string, boolean][] = [
    ['apa', `Smith, J. A., & Lee, K. (2019). A study of things. Journal of Things, 12(3), 45–67. https://doi.org/${D}`, 'Journal of Things', true],
    ['harvard', `Smith, J.A. and Lee, K. (2019) A study of things. Journal of Things, 12(3), pp. 45–67. doi:${D}`, 'Journal of Things', true],
    ['aom', `Smith, J. A., & Lee, K. 2019. A study of things. Journal of Things, 12(3): 45–67. https://doi.org/${D}`, 'Journal of Things', true],
    ['asa', `Smith, John A., and Kim Lee. 2019. "A Study of Things." Journal of Things 12(3):45–67. doi:${D}`, 'Journal of Things', true],
    ['chicago-ad', `Smith, John A., and Kim Lee. 2019. "A Study of Things." Journal of Things 12 (3): 45–67. https://doi.org/${D}`, 'Journal of Things', true],
    ['vancouver', `1. Smith JA, Lee K. A study of things. J Things. 2019;12(3):45–67. doi:${D}`, 'J Things', true],
    ['ama', `1. Smith JA, Lee K. A study of things. J Things. 2019;12(3):45-67. doi:${D}`, 'J Things', true],
    ['ieee', `[1] J. A. Smith and K. Lee, "A study of things," J. Things, vol. 12, no. 3, pp. 45–67, 2019, doi: ${D}.`, 'J. Things', true],
    ['nature', '1. Smith, J. A. & Lee, K. A study of things. J. Things 12, 45–67 (2019).', 'J. Things', false],
    ['nature', '1. J. A. Smith, K. Lee, A study of things. J. Things 12, 45–67 (2019).', 'J. Things', false],
  ];
  for (const [style, entry, source, hasIssueAndDoi] of rows) {
    it(`${style}: ${entry.slice(0, 40)}`, () => {
      const r = one(entry, style);
      expect([r.volume, (r.pages ?? '').split(/[-–]/)[0], r.source, r.authors.length]).toEqual(['12', '45', source, 2]);
      expect(r.title?.replace(/[."]+$/, '')).toMatch(/^A [Ss]tudy of [Tt]hings$/);
      if (hasIssueAndDoi) expect([r.issue, r.doi]).toEqual(['3', D]);
    });
  }
});
