/**
 * Year ranges, year lists and the raw of a list member, 0.7.94 (d-6b7aa8, d-e5e56c).
 *
 * Mechanism: a citation's year slot read one shape per reader and path. A year range was read
 * only by the APA parenthesis with a comma (and its raw rebuilt as "(Okonkwo, 2019)"); a
 * narrative or no-comma range, and every Harvard range, gave nothing. A narrative year list
 * ("Ross (1999, 2001)") lost its second year in the Harvard reader (read as a page). And an
 * APA list member's raw was rebuilt text ("(Kim, 2003)") rather than the caller's.
 * Class members: range after a narrative name, in a parenthesis with and without a comma, with
 * a two-digit end year, inside a ';' list, after "et al."; a narrative year list after one name
 * and after two; the raw of a ';' member and of a year-list member; both readers.
 * Controls: a lifespan ("Mozart (1756–1791)"), a survey wave, an acronym before a range, a
 * page qualifier after a narrative year.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';
import { isParagraphBreak } from '../src/citationShapeMask.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const read = (detect: (t: string) => any[], t: string) =>
  detect(t).map((c) => `${c.raw}|${c.authors[0].normalized}|${c.year}`);

const CASES: Array<[string, string, string[]]> = [
  ['range after a narrative name', 'a Okonkwo (2019–2020) b', ['Okonkwo (2019–2020)|okonkwo|2019']],
  ['range in a paren, no comma', 'a (Okonkwo 2019–2020) b', ['(Okonkwo 2019–2020)|okonkwo|2019']],
  ['range in a paren, two-digit end', 'a (Okonkwo, 2019–20) b', ['(Okonkwo, 2019–20)|okonkwo|2019']],
  ['range in a list after et al.', 'a (Okonkwo et al., 2019-2020; Lee, 2001) b', ['Okonkwo et al., 2019-2020|okonkwo|2019', 'Lee, 2001|lee|2001']],
  ['list members keep their own text', 'x (Lee, 2001; Kim, 2003) y', ['Lee, 2001|lee|2001', 'Kim, 2003|kim|2003']],
  // A year-list member's raw is the whole list as written, never a bare year a caller would show
  // as the citation (0.7.94 downstream check: "Roberts and Supina (1996, 2000)" gave "2000").
  ['year list in a ; list', 'x (Kim, 2003; Lee, 2001, 2003) y', ['Kim, 2003|kim|2003', 'Lee, 2001, 2003|lee|2001', 'Lee, 2001, 2003|lee|2003']],
  ['year list after et al.', 'x (Lee et al., 2001, 2003, 2005) y', ['Lee et al., 2001, 2003, 2005|lee|2001', 'Lee et al., 2001, 2003, 2005|lee|2003', 'Lee et al., 2001, 2003, 2005|lee|2005']],
  ['narrative year list after et al.', 'h Lee et al. (2001, 2003) i', ['Lee et al. (2001, 2003)|lee|2001', 'Lee et al. (2001, 2003)|lee|2003']],
  ['control: one author twice in a ; list', 'x (Lee, 2001; Lee, 2003) y', ['Lee, 2001|lee|2001', 'Lee, 2003|lee|2003']],
  ['control: two narratives joined by a comma', 'h Lee (2001), Lee (2003) i', ['Lee (2001)|lee|2001', 'Lee (2003)|lee|2003']],
  ['year-list members carry the whole list', 'x (Lee, 2001, 2003) y', ['Lee, 2001, 2003|lee|2001', 'Lee, 2001, 2003|lee|2003']],
  ['narrative year list, one name', 'h Ross (1999, 2001) i', ['Ross (1999, 2001)|ross|1999', 'Ross (1999, 2001)|ross|2001']],
  ['narrative year list, two names', 'h Ross and Lee (1999, 2001b) i', ['Ross and Lee (1999, 2001b)|ross|1999', 'Ross and Lee (1999, 2001b)|ross|2001']],
  ['control: a lifespan', 'e Mozart (1756–1791) f', []],
  ['control: an acronym before a range', 'f NHANES (2017–2018) g', []],
  ['control: a wave', 'g Wave 2 (2019–2020) h', []],
  ['control: page after a narrative year', 'j Ross (1999, p. 12) k', ['Ross (1999, p. 12)|ross|1999']],
];

// Release review round 4 (Sonnet, 2026-12-05): a locator before the closing parenthesis. Only the
// Harvard reader takes a narrative year list with a locator; the APA reader reads none of it.
const HARVARD_ONLY: Array<[string, string, string[]]> = [
  ['narrative year list with a page', 'h Lee (2001, 2003, p. 5) i', ['Lee (2001, 2003, p. 5)|lee|2001', 'Lee (2001, 2003, p. 5)|lee|2003']],
];

// Release review round 5 (Sonnet, 2026-12-05): a blank line between members ends the list, so no
// member's raw spans a paragraph break.
// Round 6 (2026-12-05): every kind of paragraph break counts, not only "\n\n".
const BREAKS: Array<[string, string]> = [
  ['LF LF', '\n\n'], ['LF, spaces, LF', '\n \t\n'], ['LF, no-break space, LF', '\n\u00a0\n'],
  ['LF, form feed, LF', '\n\f\n'], ['CR CR', '\r\r'], ['CRLF CRLF', '\r\n\r\n'],
  ['paragraph separator', '\u2029'], ['two line separators', '\u2028\u2028'],
];
describe('a year list never joins members across a paragraph break', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, br] of BREAKS) {
      it(`${d}: Lee (2001, <${name}> 2003)`, () => {
        expect(detect(`as Lee (2001,${br}2003) was the year`).filter((c: any) => isParagraphBreak(c.raw))).toEqual([]);
      });
    }
    // Round 7 (2026-12-05): a line holding only a comma, and one CRLF, are not blank lines.
    it(`${d}: control, a comma alone on its line still joins`, () => {
      expect(read(detect, 'Lee (2001\n,\n2003) found')).toEqual(['Lee (2001\n,\n2003)|lee|2001', 'Lee (2001\n,\n2003)|lee|2003']);
    });
    it(`${d}: control, one CRLF wrap still joins`, () => {
      expect(read(detect, 'as Lee (2001,\r\n2003) was')).toEqual(['Lee (2001,\r\n2003)|lee|2001', 'Lee (2001,\r\n2003)|lee|2003']);
    });
    it(`${d}: control, one wrapped line still joins`, () => {
      expect(read(detect, 'as Lee (2001,\n2003) was the year')).toEqual(['Lee (2001,\n2003)|lee|2001', 'Lee (2001,\n2003)|lee|2003']);
    });
  }
});

describe('year ranges, year lists and member raw read the same in both readers', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, text, want] of CASES) {
      it(`${d}: ${name}`, () => expect(read(detect, text)).toEqual(want));
    }
  }
  for (const [name, text, want] of HARVARD_ONLY) {
    it(`harvard: ${name}`, () => expect(read(detectHarvardCitations, text)).toEqual(want));
  }
});

// `normalized` of a year-list member is the list too, in both readers (release review round 4).
describe("a year-list member's normalized is the whole list", () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    it(`${d}: Ross (1999, 2001)`, () => {
      expect(detect('h Ross (1999, 2001) i').map((c: any) => c.normalized.replace(/[()]/g, '').replace(/\s+/g, ' ').trim()))
        .toEqual(['Ross 1999, 2001', 'Ross 1999, 2001']);
    });
  }
});
