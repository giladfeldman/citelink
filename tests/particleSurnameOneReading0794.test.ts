/**
 * One reading for a surname built with particles, in every citation shape and both author-year
 * detectors, equal to the reference list's own key, 0.7.94 (debts d-b25c80, d-c173ca, d-ea2175).
 *
 * Mechanism: the two in-text detectors and the reference parser each carry their own surname
 * grammar. The APA detector allowed one middle particle and no Portuguese "e"; the Harvard
 * detector allowed one lowercase middle particle; neither crossed a hyphen into a particle
 * ("Kordes-de Vaal"), which the Harvard member reader then took for an organisation. So one
 * input had up to three readings ("Costa e Silva": APA "Silva", Harvard "Costa e Silva").
 * Class members: two stacked middle particles ("Garcia de la Cruz"), a middle "e"
 * ("Costa e Silva"), a hyphen into a particle ("Kordes-de Vaal"), each as a parenthetical with
 * and without the comma, a narrative, a ';'-list member, an et-al lead and a two-author lead.
 * Controls: a leading particle ("de la Cruz"), one middle particle ("Smith van Berg") and a
 * sentence word before a particle ("As de Groot", "Recently de la Cruz") keep their readings.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';
import { parseReferences } from '../src/referenceParser.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const NAMES = ['Garcia de la Cruz', 'Costa e Silva', 'Kordes-de Vaal', 'de la Cruz', 'Smith van Berg', 'Santos Silva'];
const SHAPES: Array<[string, (n: string) => string]> = [
  ['paren, comma', (n) => `as shown (${n}, 2001) here`],
  ['paren, no comma', (n) => `as shown (${n} 2001) here`],
  ['narrative', (n) => `as shown by ${n} (2001) here`],
  ['list member, comma', (n) => `as shown (Lee, 2000; ${n}, 2001) here`],
  ['list member, no comma', (n) => `as shown (Lee 2000; ${n} 2001) here`],
  ['et al., narrative', (n) => `as shown by ${n} et al. (2001) here`],
  ['et al., paren', (n) => `as shown (${n} et al., 2001) here`],
  ['two authors, paren', (n) => `as shown (${n} & Lee, 2001) here`],
  ['two authors, narrative', (n) => `as shown by ${n} and Lee (2001) here`],
];

function refKey(name: string): string {
  const refs = parseReferences(`References\n${name}, J. (2001). A title of the work. Journal of Tests, 1, 1-2.\n`, 'apa');
  return refs[0]?.firstAuthorLastNameNormalized ?? '';
}

describe('a particle surname has one reading, the reference list key', () => {
  for (const name of NAMES) {
    const key = refKey(name);
    it(`reference key for ${name} is the whole surname`, () => {
      expect(key).toBe(name.toLowerCase().replace(/-/g, ''));
    });
    for (const [d, detect] of Object.entries(DETECTORS)) {
      for (const [shape, make] of SHAPES) {
        it(`${d}: ${name}, ${shape}`, () => {
          const got = detect(make(name)).filter((c) => c.year === '2001');
          expect(got.length).toBe(1);
          expect(got[0].authors[0].normalized).toBe(key);
          expect(got[0].authors[0].isOrganization).toBe(false);
        });
      }
    }
  }
});

describe('a sentence word before a particle is not part of the surname', () => {
  const CASES: Array<[string, string]> = [
    ['As de Groot (2001) showed', 'de groot'],
    ['Recently de la Cruz (2001) showed', 'de la cruz'],
    ['Similarly van der Berg (2001) showed', 'van der berg'],
    ['Furthermore de la Cruz (2001) showed', 'de la cruz'],
  ];
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [text, key] of CASES) {
      it(`${d}: ${text}`, () => {
        const got = detect(text).filter((c) => c.year === '2001');
        expect(got.map((c) => c.authors[0].normalized)).toEqual([key]);
      });
    }
  }
});
