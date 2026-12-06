/**
 * A narrative citation's note wrapped over one Windows line break, 0.7.95.
 *
 * Mechanism: the note after a narrative year ("McAdams (2013b, Chapter 7)") may not run over a
 * blank line. The blank-line test began with "\s*", which took the "\r" of one CRLF, so the "\n"
 * after it read as a second line end: one wrapped line counted as a blank line and the citation
 * was lost ("McAdams (2013b, Chapter\r\n7)"). Found by the 0.7.95 corpus diff.
 * Class members: each line end a wrapped note can hold (CRLF, LF, CR), each note kind (a
 * chapter, a page, "chap."), with spaces before the line end, in both readers. Controls: a blank
 * line in each line-end form ends the note, so the citation is not read across it.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const ENDS: Array<[string, string]> = [['CRLF', '\r\n'], ['LF', '\n'], ['CR', '\r']];
const NOTES = [['Chapter', '7'], ['p.', '7'], ['chap.', '7']];

describe('a note wrapped over one line end is read, in both readers', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [endName, end] of ENDS) {
      for (const [word, num] of NOTES) {
        for (const pad of ['', '  ']) {
          const cite = `McAdams (2013b, ${word}${pad}${end}${num})`;
          it(`${d}: ${endName} after "${word}"${pad ? ' with spaces' : ''}`, () =>
            expect(detect(`Text. As ${cite} has argued.`).map((c) => [c.raw, c.year])).toEqual([[cite, '2013']]));
        }
      }
    }
  }
});

describe('controls: a blank line ends the note', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [endName, end] of ENDS) {
      it(`${d}: ${endName}${endName}`, () =>
        expect(detect(`Text. As McAdams (2013b, Chapter${end}${end}7) has argued.`).map((c) => c.raw)).toEqual([]));
    }
  }
});
