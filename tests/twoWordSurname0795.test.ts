/**
 * Two capitalised words before a parenthetical year, 0.7.95 (d-a9a9c5, d-6d2d13).
 *
 * Mechanism: whether two capitalised words before a year are one surname, an organisation, or a
 * lead word and a surname was decided per reader and per path. "(Recent Smith 2020)" gave smith
 * in the APA reader and the organisation "recent smith" in the Harvard reader; "(Levy Karin et al.
 * 2020)" was keyed on Karin in both; an APA ';' member "Levy Karin 2020" was lost; "(see Lee
 * 2001)" spanned the member in one reader and the parenthesis in the other; the Harvard reader
 * lost "(n = 40, Lee 2001)".
 * Class members: the two words alone, before "et al.", as a ';' member, after a lead-in; a lead
 * word as the first of the two, with and without a comma; the span of a one-citation parenthesis
 * after a lead-in; a statistic before the member. Controls: a particle surname, an organisation,
 * a narrative citation (left as it was: a capitalised word before a narrative name is as often a
 * sentence's first word).
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const read = (detect: (t: string) => any[], t: string) =>
  detect(t).map((c) => `${c.raw}|${c.authors.map((a: any) => a.normalized).join(',')}|${c.year}`);

const CASES: Array<[string, string, string[]]> = [
  ['two words before et al.', 'x (Levy Karin et al. 2020) y', ['(Levy Karin et al. 2020)|levy karin,et al|2020']],
  ['two words alone', 'x (Levy Karin 2020) y', ['(Levy Karin 2020)|levy karin|2020']],
  ['two words after a lead-in', 'x (see Levy Karin 2020) y', ['(see Levy Karin 2020)|levy karin|2020']],
  ['two words as a ; member', 'x (Lee 2001; Levy Karin 2020) y', ['Lee 2001|lee|2001', 'Levy Karin 2020|levy karin|2020']],
  ['two words before et al. as a ; member', 'x (Lee, 2001; Levy Karin et al., 2020) y', ['Lee, 2001|lee|2001', 'Levy Karin et al., 2020|levy karin,et al|2020']],
  ['a lead word first, no comma', 'x (Recent Smith 2020) y', ['(Recent Smith 2020)|smith|2020']],
  ['a lead word first, with a comma', 'x (Recent Smith, 2020) y', ['(Recent Smith, 2020)|smith|2020']],
  ['one citation after a lead-in spans the parenthesis', 'x (see Lee 2001) y', ['(see Lee 2001)|lee|2001']],
  ['after e.g.', 'x (e.g., Lee 2001) y', ['(e.g., Lee 2001)|lee|2001']],
  ['a statistic before the member', 'x (n = 40, Lee 2001) y', ['Lee 2001|lee|2001']],
  ['control: particle surname', 'x (Lee 2001; Van Dyke 2020) y', ['Lee 2001|lee|2001', 'Van Dyke 2020|van dyke|2020']],
  ['control: organisation', 'x (World Bank, 2020) y', ['(World Bank, 2020)|world bank|2020']],
  ['control: three-word organisation', 'x (Open Science Collaboration, 2015) y', ['(Open Science Collaboration, 2015)|open science collaboration|2015']],
  ['control: narrative left as it was', 'Levy Karin et al. (2020) found', ['Karin et al. (2020)|karin,et al|2020']],
];

describe('two capitalised words before a year read the same in both readers', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, text, want] of CASES) {
      it(`${d}: ${name}`, () => expect(read(detect, text)).toEqual(want));
    }
  }
});
