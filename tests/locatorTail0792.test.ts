/**
 * 0.7.92 QA corpus diff: the locator was cut off at a word of the TITLE. The cut-off that keeps a
 * locator from being read inside a DOI or an access note ("Retrieved from …") also fired on a
 * title word ("Algorithms Available for Use") or a DOI printed inside the title, so the journal,
 * volume and pages were lost. One test per style reader that uses the cut-off, plus controls
 * where the access note is real. All entries and DOIs are invented.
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

describe('an access-note word inside the title does not end the entry', () => {
  for (const word of ['Available', 'Retrieved', 'Accessed']) {
    it(`APA: "${word}" in a title-case title`, () => {
      expect(loc(`Doe, J. (2001). Methods ${word} for Use With Missing Data. Journal of Things, 8(1), 128–141.`, 'apa'))
        .toEqual(['8', '128']);
    });
  }
  it('Harvard', () => {
    expect(loc('Doe, J. (2001) Methods Available for Use With Missing Data. Journal of Things, 8(1), pp. 128–141.', 'harvard'))
      .toEqual(['8', '128']);
  });
  it('Vancouver', () => {
    expect(loc('1. Doe J. Methods Available for Use With Missing Data. J Things. 2001;8(1):128–41.', 'vancouver'))
      .toEqual(['8', '128']);
  });
  it('IEEE', () => {
    expect(loc('[1] J. Doe, "Methods Available for Use With Missing Data," J. Things, vol. 8, no. 1, pp. 128–141, 2001.', 'ieee'))
      .toEqual(['8', '128']);
  });
  it('Nature', () => {
    expect(loc('1. Doe, J. Methods Available for Use With Missing Data. J. Things 8, 128–141 (2001).', 'nature'))
      .toEqual(['8', '128']);
  });
  it('ASA', () => {
    expect(loc('Doe, John. 2001. "Methods Available for Use." Journal of Things 8(1):128–41.', 'asa'))
      .toEqual(['8', '128']);
  });
});

describe('a DOI printed inside the title does not end the entry', () => {
  it('APA', () => {
    const r = one('Doe, J. (2017). Rethinking methods [e-print: https://doi.org/10.5555/abc.2017.1]. Journal of Things, 15(2), 51–69. https://doi.org/10.5555/abc.2017.1', 'apa');
    expect([r.volume, r.issue, r.pages, r.source]).toEqual(['15', '2', '51–69', 'Journal of Things']);
  });
});

describe('CONTROL a real access note still ends the entry', () => {
  it('no locator is read from the access note or the address after it', () => {
    expect(one('Agency, N. (2020). Annual report. Retrieved from https://www.example.org/reports/12/2020', 'apa').volume).toBeUndefined();
    expect(one('Agency, N. (2020). Annual report. Available at: https://www.example.org/reports, 12, 45.', 'apa').volume).toBeUndefined();
    expect(one('1. Agency N. Annual report. 2020. Accessed 3 May 2021. https://www.example.org/a;12:45', 'vancouver').volume).toBeUndefined();
  });
  it('the journal locator before an access note is read', () => {
    expect(loc('Doe, J. (2001). A title of work. Journal of Things, 8(1), 128–141. Retrieved from https://www.example.org/x', 'apa'))
      .toEqual(['8', '128']);
  });
});

// Same corpus diff, the DOI field (present in v0.7.91 too): a DOI value that is not a DOI.
describe('the DOI value is the DOI alone', () => {
  const D = '10.5555/abc.2001.7';
  const base = 'Doe, J. (2001). A title of work. Journal of Things, 8(1), 128–141. ';
  it('"DOI: https://doi.org/…" drops the address', () => {
    expect(one(`${base}DOI: https://doi.org/${D}`, 'apa').doi).toBe(D);
    expect(one(`${base}doi: http://dx.doi.org/${D}`, 'apa').doi).toBe(D);
  });
  it('a space after "10." is rejoined', () => {
    expect(one(`${base}https://doi.org/10. 5555/abc.2001.7`, 'apa').doi).toBe(D);
  });
  it('a value that is not DOI-shaped is not reported', () => {
    expect(one(`${base}https://doi.org/10. see the journal`, 'apa').doi).toBeUndefined();
  });
  it('CONTROL ordinary DOI forms are unchanged', () => {
    expect(one(`${base}https://doi.org/${D}`, 'apa').doi).toBe(D);
    expect(one(`${base}doi:${D}`, 'apa').doi).toBe(D);
    expect(one(`${base}DOI: ${D}`, 'apa').doi).toBe(D);
    expect(one(`${base}https://doi.org/10.1000.10/abc`, 'apa').doi).toBe('10.1000.10/abc');
  });
});

describe('a DOI broken by a space or printed web-encoded is rejoined', () => {
  const base = 'Doe, J. (2001). A title of work. Journal of Things, 8(1), 128–141. ';
  const cases: [string, string][] = [
    ['https://doi.org/10.55 55/abc.2001.7', '10.5555/abc.2001.7'],
    ['https://doi.org/10.5555 /abc.2001.7', '10.5555/abc.2001.7'],
    ['https://doi.org/10.5555 %2Fabc.2001.7', '10.5555/abc.2001.7'],
    ['https://doi.org/10.5555%2Fabc.2001.7', '10.5555/abc.2001.7'],
    ['(doi:10.5555/ S0047-2727(01)00084-6)', '10.5555/S0047-2727(01)00084-6'],
    ['https://doi.org/10.5555/ S0042-6989(01)00097-9', '10.5555/S0042-6989(01)00097-9'],
    ['https://doi.org/10/gftcnc', '10/gftcnc'],
    ['DOI: https:// doi.org/10.5555/abc.2001.7', '10.5555/abc.2001.7'],
    ['DOI: https://doi. org/10.5555/abc.2001.7', '10.5555/abc.2001.7'],
    ['https://doi.org/10 .5555/abc.2001.7', '10.5555/abc.2001.7'],
    ['https://doi.org/1 0.5555/abc.2001.7', '10.5555/abc.2001.7'],
    ['https://doi.org/doi:10.5555/abc.2001.7', '10.5555/abc.2001.7'],
    ['(doi:.org/10.5555/abc.2001.7)', '10.5555/abc.2001.7'],
    ['https://doi.org/ 10.5555/abc.2001.7', '10.5555/abc.2001.7'],
    ['https://doi.org/10 .5555%2Fabc.2001.7', '10.5555/abc.2001.7'],
    ['http://doi:org/10.5555/ abc.2001.7', '10.5555/abc.2001.7'],
  ];
  for (const [tail, doi] of cases) {
    it(tail, () => expect(one(`${base}${tail}`, 'apa').doi).toBe(doi));
  }
  it('CONTROL a prefix followed by a word is not a DOI', () => {
    expect(one(`${base}https://doi.org/10.5555 see the journal`, 'apa').doi).toBeUndefined();
  });
});
