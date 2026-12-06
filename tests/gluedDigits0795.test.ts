/**
 * Digits glued before a capitalised word, 0.7.95 (d-aa0e94).
 *
 * Mechanism: a number written right against the next word hides or kills a citation. A footnote
 * marker glued to a name ("shown previously.12Smith et al. (2020)") left no word boundary before
 * the name, so neither reader read it; the guard against catalogue entries with a glued index
 * ("Sources: 3Aguinis and Vandenberg (2014)") walked left from a parenthetical citation or over a
 * two-letter prose word to an unrelated digit and dropped the citation in the APA reader
 * ("levels of 2Emissions (Lee, 2020)", "the 2Smith of Lee (2020)"); the Harvard reader had no such
 * guard and read a catalogue entry's last author as a citation.
 * Class members: a footnote number after a full stop, a word, a closing quote; before a single
 * name, a name list, "et al."; a glued digit before a parenthetical citation; a two-letter prose
 * word between a glued digit and a narrative citation. Controls: catalogue entries (capitalised,
 * particle, after "see", comma-joined) read in neither reader; a glued digit earlier in the
 * sentence ("2AFC"); a digit after a comma, which a catalogue also writes, is left as it was.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const read = (detect: (t: string) => any[], t: string) =>
  detect(t).map((c) => `${c.raw}|${c.authors.map((a: any) => a.normalized).join(',')}|${c.year}`);

const CASES: Array<[string, string, string[]]> = [
  ['a footnote after a full stop, et al.', 'as shown previously.12Smith et al. (2020) found', ['Smith et al. (2020)|smith,et al|2020']],
  ['a footnote after a word', 'as cited12Smith (2020) here', ['Smith (2020)|smith|2020']],
  ['a footnote after a closing quote', 'the "effect"3Lee and Kim (2001) x', ['Lee and Kim (2001)|lee,kim|2001']],
  ['a footnote before a list', 'shown before.4Lee, Kim, and Park (2001) x', ['Lee, Kim, and Park (2001)|lee,kim,park|2001']],
  ['a glued digit before a parenthetical citation', 'levels of CO2Emissions (Lee, 2020) x', ['(Lee, 2020)|lee|2020']],
  ['a glued number word before a parenthetical citation', 'levels of 2Emissions (Lee, 2020) x', ['(Lee, 2020)|lee|2020']],
  ['a two-letter word after a glued digit', 'the 2Smith of Lee (2020) x', ['Lee (2020)|lee|2020']],
  ['control: a glued digit earlier in the sentence', 'We used 2AFC items taken from Koriat and Adiv (2011). Next', ['Koriat and Adiv (2011)|koriat,adiv|2011']],
  ['control: catalogue entries', 'Notes: Sources: 3Aguinis and Vandenberg (2014), 7Aram and Salipante (2003).', []],
  ['control: comma-joined catalogue entries', 'Sources: 3Aguinis and Vandenberg (2014),7Aram and Salipante (2003).', []],
  ['control: a particle catalogue entry', 'Table 1 notes. 89van Aken (2004) Management research.', []],
  ['control: a catalogue entry after see', 'see 3Aguinis and Vandenberg (2014) x', []],
  ['control: a digit after a comma is left as it was', 'as shown,3Smith et al. (2020) x', []],
];

describe('a digit glued before a capitalised word reads the same in both readers', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, text, want] of CASES) {
      it(`${d}: ${name}`, () => expect(read(detect, text)).toEqual(want));
    }
  }
});
