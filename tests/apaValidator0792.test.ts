/**
 * d-f5339c: APA 7 reference checks that stated the rule backwards or knew only one date shape.
 * Mechanism: a check reads the reference with a pattern narrower (or the reverse of) what APA 7
 * allows. Members: the page-range dash (APA 7 uses an en dash: "pp. 34–36"; a hyphen is the error),
 * the date in parentheses ((2020a), (n.d.), (in press), (2020, March 3)), the period after that
 * date, and the reference year read for the citation-year comparison. All entries are invented.
 */
import { describe, it, expect } from '@jest/globals';
import {
  validatePageFormat,
  validateReferenceYear,
  validateReferenceCitationMatch,
} from '../src/styleValidation/apaStyleValidator.js';
import type { ReferenceInput as Reference, CitationInput as Citation } from '../src/styleValidation/inputTypes.js';

const ref = (raw_text: string) => ({ id: 'r', raw_text } as unknown as Reference);
const codes = (vs: { code: string }[]) => vs.map(v => v.code);

describe('page-range dash (APA 7: en dash)', () => {
  it('an en dash in a journal page range is not flagged', () => {
    expect(codes(validatePageFormat(ref('Smith, J. (2020). Title. Journal, 10(2), 123–145.')))).not.toContain('PAGE_DASH');
  });
  it('an en dash after "pp." is not flagged', () => {
    expect(codes(validatePageFormat(ref('Smith, J. (2020). Chapter. In A. Ed (Ed.), Book (pp. 34–36). Press.')))).not.toContain('PAGE_DASH');
  });
  it('a hyphen in a journal page range is flagged', () => {
    expect(codes(validatePageFormat(ref('Smith, J. (2020). Title. Journal, 10(2), 123-145.')))).toContain('PAGE_DASH');
  });
  it('a hyphen after "pp." is flagged', () => {
    expect(codes(validatePageFormat(ref('Smith, J. (2020). Chapter. In A. Ed (Ed.), Book (pp. 34-36). Press.')))).toContain('PAGE_DASH');
  });
  // Consult 2026-12-03 (Sonnet), reproduced: a page or article range with letter prefixes was not
  // read as a range at all.
  it('a hyphen in an article-number range ("e1234-e1240", "S12-S20") is flagged', () => {
    expect(codes(validatePageFormat(ref('Smith, J. (2020). Title. Journal, 12(3), e1234-e1240.')))).toContain('PAGE_DASH');
    expect(codes(validatePageFormat(ref('Smith, J. (2020). Title. Journal, 12(Suppl.), S12-S20.')))).toContain('PAGE_DASH');
  });
  it('an en dash in an article-number range is not flagged', () => {
    expect(codes(validatePageFormat(ref('Smith, J. (2020). Title. Journal, 12(3), e1234–e1240.')))).not.toContain('PAGE_DASH');
  });
  it('a hyphen inside a DOI is not a page range', () => {
    expect(codes(validatePageFormat(ref('Smith, J. (2020). Title. Journal, 10(2), 123–145. https://doi.org/10.5555/0000-1111.67.3')))).not.toContain('PAGE_DASH');
  });
});

describe('the date in parentheses', () => {
  // The last four: consult 2026-12-03 (Sonnet), the ranges reproduced as flagged before the fix.
  for (const date of ['(2020a)', '(n.d.)', '(n.d.-b)', '(in press)', '(in press-a)', '(2020, March 3)',
    '(2020, Spring)', '(2020, March 3–5)', '(2020, May–June)', '(2020, December 30–January 2)']) {
    it(`${date} is a date in parentheses`, () => {
      expect(validateReferenceYear(ref(`Smith, J. ${date}. Title of article. Journal, 1, 1–2.`))).toEqual([]);
    });
  }
  it('a word that is not a month or season is not a date (consult 2026-12-03)', () => {
    expect(codes(validateReferenceYear(ref('Smith, J. (2020, Foo). Title of article. Journal, 1, 1–2.')))).toContain('MISSING_YEAR_PARENS');
  });
  it('a bare year is still flagged', () => {
    expect(codes(validateReferenceYear(ref('Smith, J. 2020. Title of article.')))).toContain('MISSING_YEAR_PARENS');
  });
  it('"(2020a)" with no period after it is flagged as missing the period', () => {
    expect(codes(validateReferenceYear(ref('Smith, J. (2020a) Title of article.')))).toEqual(['YEAR_MISSING_PERIOD']);
  });
});

describe('the reference year compared with the citation year', () => {
  it('"(2019a)" against a citation of 2020 is a mismatch', () => {
    const v = validateReferenceCitationMatch({ citation_text: '(Smith, 2020)' } as unknown as Citation, ref('Smith, J. (2019a). Title. Journal, 1, 1–2.'));
    expect(codes(v)).toEqual(['YEAR_MISMATCH']);
  });
  it('"(2020, March 3)" against a citation of 2020 is not a mismatch', () => {
    const v = validateReferenceCitationMatch({ citation_text: '(Smith, 2020)' } as unknown as Citation, ref('Smith, J. (2020, March 3). Title. News, 1.'));
    expect(v).toEqual([]);
  });
  it('"(2019, March 3)" against a citation of 2020 is a mismatch', () => {
    const v = validateReferenceCitationMatch({ citation_text: '(Smith, 2020)' } as unknown as Citation, ref('Smith, J. (2019, March 3). Title. News, 1.'));
    expect(codes(v)).toEqual(['YEAR_MISMATCH']);
  });
});
