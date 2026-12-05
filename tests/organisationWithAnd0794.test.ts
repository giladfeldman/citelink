/**
 * Organisations named with "and", 0.7.94 (d-15992a, d-42425a, d-07cef4).
 *
 * Mechanism: an organisation run with "and" was accepted only when an organisation noun and a
 * function word came before the "and", and the Harvard reader had no narrative organisation
 * pass at all. So the noun after "and" ("Substance Abuse and Mental Health Services
 * Administration") was keyed by its last word in the APA reader; two organisations ("… Test
 * Commission and Association of Test Publishers") were one author in the Harvard reader and
 * "(Publishers, 2022)" in the APA reader; a name ending in "Inc." was not read in a narrative;
 * and the Harvard reader read "Centers for Disease Control and Prevention (2020)" as the two
 * people Control and Prevention.
 * Members: noun after "and" (paren, narrative), two organisations (paren, narrative), a company
 * form (narrative, paren), a narrative "and" organisation, a sentence word before it; both
 * readers. Controls: two people, "Department of Health and Human Services" (one name).
 * The reference-list line from the 0.7.92 corpus diff ("… Reducing Avoidance Centers for
 * Disease Control and Prevention. (2011).") is read by neither reader.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const names = (detect: (t: string) => any[], t: string) => detect(t).map((c) => c.authors.map((a: any) => a.normalized).join('+'));

const SAMHSA = 'substance abuse and mental health services administration';
const CASES: Array<[string, string, string[]]> = [
  ['noun after "and", paren', 'a (Substance Abuse and Mental Health Services Administration, 2020) b', [SAMHSA]],
  ['noun after "and", narrative', 'a Substance Abuse and Mental Health Services Administration (2020) b', [SAMHSA]],
  ['two organisations, paren', 'a (International Test Commission and Association of Test Publishers, 2022) b', ['international test commission+association of test publishers']],
  ['two organisations, narrative', 'a International Test Commission and Association of Test Publishers (2022) b', ['international test commission+association of test publishers']],
  ['company form, narrative', 'a Society for Research and Development Inc. (2020) b', ['society for research and development inc']],
  ['company form after a sentence word', 'x. Then Society for Research and Development Inc. (2020) b', ['society for research and development inc']],
  ['"and" organisation, narrative', 'As shown, Centers for Disease Control and Prevention (2011) found x.', ['centers for disease control and prevention']],
  ['control: two people', 'a Smith and Jones (2001) b', ['smith+jones']],
  ['control: one name with "and"', 'a (Department of Health and Human Services, 2019) b', ['department of health and human services']],
  ['control: the reference-list line', 'web_6-4-09.pdf Reducing Avoidance Centers for Disease Control and Prevention. (2011). HIV surveillance report', []],
];

describe('organisations named with "and" read the same in both readers', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, text, want] of CASES) {
      it(`${d}: ${name}`, () => expect(names(detect, text)).toEqual(want));
    }
  }
});
