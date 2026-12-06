/**
 * Sentence connectors that are also surnames, 0.7.95 (d-2dcc18).
 *
 * Mechanism: whether a capitalised connector ("Then", "Yet", "Later", "Here", "Overall", "Still")
 * is an author was decided per call site. The APA reader allowed a connector surname only in its
 * et-al and two-author narrative loops and only for Overall and Still; the multi-year, "and Name"
 * and bracketed loops refused it; the Harvard reader had no connector rule at all, so a lone
 * "Then (2001)" was a citation there and not in the APA reader.
 * Class members: the connector right before "et al." (one year, a year list), before "and Name",
 * after "and"; controls: a lone connector before a year, a connector followed by a comma, both
 * readers.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const read = (detect: (t: string) => any[], t: string) =>
  detect(t).map((c) => `${c.authors.map((a: any) => a.normalized).join(',')}|${c.year}`);

const CASES: Array<[string, string, string[]]> = [
  ['connector before et al.', 'Later et al. (2001) argued', ['later,et al|2001']],
  ['connector before et al., year list', 'Later et al. (2001, 2003) argued', ['later,et al|2001', 'later,et al|2003']],
  ['connector before and Name', 'Yet and Smith (2001) argued', ['yet,smith|2001']],
  ['connector after and', 'Smith and Then (2001) argued', ['smith,then|2001']],
  ['Here before et al.', 'as Here et al. (2010) argued', ['here,et al|2010']],
  ['control: lone connector before a year', 'Then (2001) argued', []],
  ['control: lone Later', 'as Later (2019) showed', []],
  ['control: lone Here', 'Here (2010) argued', []],
  ['control: connector with a comma', 'Then, Smith (2001) argued', ['smith|2001']],
  ['control: connector with a comma before two names', 'Yet, Smith and Lee (2001) found', ['smith,lee|2001']],
  ['control: Also before two names', 'Also, Werth and Strack (2003)', ['werth,strack|2003']],
];

describe('a connector that is also a surname reads the same in both readers', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, text, want] of CASES) {
      it(`${d}: ${name}`, () => expect(read(detect, text)).toEqual(want));
    }
  }
});
