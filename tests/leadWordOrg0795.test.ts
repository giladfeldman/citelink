/**
 * Lead words before a name list, and a title before a narrative organisation, 0.7.95
 * (d-2e0e70, d-42f706).
 *
 * Mechanism: a word that leads into a citation was read as part of its author: a function word
 * before a comma list ("In, Fox, Ahn, & Bailenson, 2015" gave the author "In"), and the end of a
 * title before a narrative organisation ("Reducing Avoidance Centers for Disease Control and
 * Prevention (2011)" gave the organisation "reducing avoidance centers ...").
 * Class members: a function word before a bare-year list, before a narrative list of two and of
 * three names; a gerund and a capitalised lead word before an organisation. Controls: an
 * organisation whose name holds a lowercase "and" or "of", a sentence connector before a list, a
 * lead word that is also a surname ("Prior") kept as an author.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const read = (detect: (t: string) => any[], t: string) =>
  detect(t).map((c) => `${c.authors.map((a: any) => a.normalized).join(',')}|${c.year}`);

const BOTH: Array<[string, string, string[]]> = [
  ['a function word before a narrative list of two', 'In, Smith and Lee (2001) found', ['smith,lee|2001']],
  ['a function word before a narrative list of three', 'In, Fox, Ahn, and Bailenson (2015) found', ['fox,ahn,bailenson|2015']],
  ['a gerund title before an organisation', 'Reducing Avoidance Centers for Disease Control and Prevention (2011) said', ['centers for disease control and prevention|2011']],
  ['control: and inside an organisation name', 'Substance Abuse and Mental Health Services Administration (2019) said', ['substance abuse and mental health services administration|2019']],
  ['control: of and and inside an organisation name', 'National Institute of Mental Health and Neurosciences (2019) said', ['national institute of mental health and neurosciences|2019']],
  ['control: a connector before a list', 'Also, Kickul, Griffiths, and Robb (2023) x', ['kickul,griffiths,robb|2023']],
  ['control: a lead word that is a surname', 'Prior, Smith, and Lee (2001) x', ['prior,smith,lee|2001']],
];

describe('a lead word is no author, in both readers', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, text, want] of BOTH) {
      it(`${d}: ${name}`, () => expect(read(detect, text)).toEqual(want));
    }
  }
});

describe('a function word before a bare-year list (APA reader; the Harvard reader reads no bare-year list)', () => {
  it('In, Fox, Ahn, & Bailenson, 2015', () => {
    expect(read(detectCitations, 'In, Fox, Ahn, & Bailenson, 2015 found')).toEqual(['fox,ahn,bailenson|2015']);
  });
});
