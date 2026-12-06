/**
 * Narrative author lists in the Harvard reader, 0.7.95 (d-ac0fd7).
 *
 * Mechanism: the Harvard reader's narrative passes read one name or "Name and Name" before the
 * year, so a list of three or more names, or names before "et al.", was keyed on its last one or
 * two names ("Foster, Haltiwanger, and Krizan (2001)" gave Krizan); the APA reader keys the first.
 * Class members: three names with and without the serial comma, with "&", with a year list, with a
 * page; six names; names before "et al." with and without a comma; a connector or a place leading
 * the list (both readers drop it). Controls: two authors, a prose word before "Name et al.".
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const read = (detect: (t: string) => any[], t: string) =>
  detect(t).map((c) => `${c.authors.map((a: any) => a.normalized).join(',')}|${c.year}`);

const CASES: Array<[string, string, string[]]> = [
  ['three names, serial comma', 'As shown by Foster, Haltiwanger, and Krizan (2001) here', ['foster,haltiwanger,krizan|2001']],
  ['three names, no serial comma', 'Foster, Haltiwanger and Krizan (2001) found', ['foster,haltiwanger,krizan|2001']],
  ['three names with &, year list', 'Foster, Haltiwanger, & Krizan (2001, 2003) x', ['foster,haltiwanger,krizan|2001', 'foster,haltiwanger,krizan|2003']],
  ['six names with a page', 'Ferris, Liden, Munyon, Summers, Basik, and Buckley (2009, p. 1397) x', ['ferris,liden,munyon,summers,basik,buckley|2009']],
  ['names before , et al.', 'Bartoš, Maier, Wagenmakers, et al. (2022) showed', ['bartos,maier,wagenmakers,et al|2022']],
  ['two names before et al., no comma', 'Murray, Holmes et al. (2009) x', ['murray,holmes,et al|2009']],
  ['a connector leads the list', 'Also, Kickul, Griffiths, and Robb (2023) x', ['kickul,griffiths,robb|2023']],
  ['a place leads the list', 'In Germany, Smith, and Lee (2001) x', ['smith,lee|2001']],
  ['control: two authors', 'Smith and Lee (2001) x', ['smith,lee|2001']],
  ['control: a connector before Name et al.', 'Also, Werth et al. (2003) x', ['werth,et al|2003']],
];

describe('a narrative author list is keyed on its first name in both readers', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, text, want] of CASES) {
      it(`${d}: ${name}`, () => expect(read(detect, text)).toEqual(want));
    }
  }
});
