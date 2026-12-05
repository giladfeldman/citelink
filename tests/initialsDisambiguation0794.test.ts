/**
 * Initials written with a first author tell apart two references whose first authors share a
 * surname (APA 8.20), 0.7.94.
 *
 * Mechanism: the initial was dropped at every step. Neither in-text detector kept it ("Wang C.
 * et al." was not read at all before 0.7.94; "S. Lee" kept only "Lee", and the Harvard reader
 * dropped "(S. Lee & Feeley 2018)" entirely); the reference parser kept "Wang C." (the Frontiers
 * form) as the surname "wang c"; and the matcher never compared initials. So "Wang G. et al.
 * (2020)" linked, as matched, to "Wang C. (2020)", the first listed.
 * Class members: an initial after the surname before "et al.", in a parenthesis and in a
 * narrative; initials before the surname, in a parenthesis and as a ';'-list member; both
 * detectors; the reference forms "Wang C.", "Ho C. S." and "Wang, C."; the link.
 * Controls: no initial written (no field, list order as before); a reference with no initials.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';
import { parseReferences } from '../src/referenceParser.js';
import { analyze } from '../src/analyze.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const ini = (detect: (t: string) => any[], t: string) => detect(t).map((c) => `${c.authors[0].normalized}:${c.authors[0].initials ?? '-'}`);

describe('the initials written with the first author are kept', () => {
  const CASES: Array<[string, string, string[]]> = [
    ['after the surname, paren', 'x (Wang C. et al., 2020) y', ['wang:C.']],
    ['after the surname, narrative', 'x Wang G. et al. (2020) y', ['wang:G.']],
    ['before the surname, paren', 'x (S. Lee & Feeley, 2018) y', ['lee:S.']],
    ['before the surname, list member', 'x (M. D. Lee, 2013; Kim, 2001) y', ['lee:M.D.', 'kim:-']],
    ['control: none written', 'x (Wang et al., 2020) y', ['wang:-']],
  ];
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, text, want] of CASES) {
      const t = d === 'harvard' ? text.replace(/, (\d{4})/g, ' $1') : text;
      it(`${d}: ${name}`, () => expect(ini(detect, t)).toEqual(want));
    }
  }
});

describe('a reference written "Surname I." keys on the surname and keeps the initial', () => {
  it.each([
    ['Wang C., Pan R. (2020). A title here. J Res 1, 2-3.', 'wang', 'C.'],
    ['Ho C. S., Zhang Y. (2020). A title here. J Res 1, 2-3.', 'ho', 'C. S.'],
    ['Wang, C., & Pan, R. (2020). A title here. J Res 1, 2-3.', 'wang', 'C.'],
  ])('%s', (entry, key, initials) => {
    const r = parseReferences(`References\n\n${entry}\n`, 'apa')[0];
    expect(r.firstAuthorLastNameNormalized).toBe(key);
    expect(r.authors[0].initials).toBe(initials);
  });
});

describe('the cited initial picks the reference', () => {
  const refs = '\n\nReferences\n\nWang C., Pan R., Wan X. (2020). Immediate responses. Int J Env Res 17, 1729.\n\nWang G., Zhang Y., Zhao J. (2020). Mitigate the effects. Lancet 395, 945-947.\n';
  const linked = (t: string) => {
    const a: any = analyze(t + refs);
    return a.matches.map((m: any) => `${m.status}:${(m.reference?.raw ?? '').slice(0, 7)}`);
  };
  it('Wang C. links to Wang C.', () => expect(linked('A study (Wang C. et al., 2020) found x.')).toEqual(['matched:Wang C.']));
  it('Wang G. links to Wang G., not the first listed', () => expect(linked('As Wang G. et al. (2020) noted x.')).toEqual(['matched:Wang G.']));
  it('control: no initial keeps list order', () => expect(linked('A study (Wang et al., 2020) found x.')).toEqual(['matched:Wang C.']));
});
