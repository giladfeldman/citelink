/**
 * Two opening shapes in a list printed as one run of text (0.7.96).
 *
 * 1. A surname with a capitalised particle ("De Roni P,", "Van Dongen HP.", "De Roni, P.") opens an
 *    entry. The entry-start shape allowed one word before the initials, so "… bioRxiv 150391. De
 *    Roni P, Geraci A, … 2023 … (doi:10.17605/OSF.IO/WSHU8)" stayed inside the entry before it and
 *    a citation of that DOI linked to the wrong work. Grid: particle × style × end of the entry before.
 * 2. A place of publication ("London, England: Sagwan Press.") is not an opening. It read as
 *    "Surname, Firstname", cut the entry in two, and the organisation entry after it ("Statista.
 *    (2017a).") then had no whole entry before it and stayed merged. Grid: place × what follows.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

describe('a surname with a particle opens an entry', () => {
  const PARTICLES = ['De', 'Van', 'Di', 'Le', 'Van der'];
  const VANCOUVER_ENDS: [string, string][] = [
    ['article number', 'Sgado P, Versace E. 2017 Embryonic exposure to valproic acid disrupts social predispositions. bioRxiv 150391.'],
    ['page range', 'Sgado P, Versace E. 2017 Embryonic exposure to valproic acid disrupts social predispositions. Sci. Rep. 7, 361-370.'],
    ['bracketed DOI', 'Sgado P, Versace E. 2017 Embryonic exposure to valproic acid disrupts social predispositions. Sci. Rep. 7, 361. (doi:10.1038/srep00361)'],
  ];
  for (const particle of PARTICLES) {
    for (const [endName, ending] of VANCOUVER_ENDS) {
      it(`vancouver: ${particle}, after ${endName}`, () => {
        const text = `References\n${ending} ${particle} Roni P, Geraci A, Simion F, Regolin L. 2023 Sensitivity to the role of an animated agent in newborn chicks. Open Science Framework. (doi:10.17605/OSF.IO/WSHU8)\n`;
        const refs = parseReferences(text, 'vancouver');
        expect(refs.map((r) => r.year)).toEqual(['2017', '2023']);
        expect(refs[1].raw.startsWith(`${particle} Roni P`)).toBe(true);
      });
    }
    it(`apa: ${particle}, after a DOI`, () => {
      const text = `References\nSgado, P., & Versace, E. (2017). Embryonic exposure to valproic acid disrupts social predispositions. Scientific Reports, 7, 361. https://doi.org/10.1038/srep00361 ${particle} Roni, P., Geraci, A., & Regolin, L. (2023). Sensitivity to the role of an animated agent in newborn chicks. Open Science Framework.\n`;
      const refs = parseReferences(text, 'apa');
      expect(refs.map((r) => r.year)).toEqual(['2017', '2023']);
    });
  }
  it('a publisher with a particle is not an opening', () => {
    const text = `References\nSmith, J. (2010). A book about things that are long enough to make this a long entry of a real list. Berlin: De Gruyter, Berlin and New York, 2010 edition, reprinted many times since then for students.\nKass, R. (1995). Bayes. JASA, 90, 773-795.\n`;
    expect(parseReferences(text, 'apa').map((r) => r.firstAuthorLastName)).toEqual(['Smith', 'Kass']);
  });
});

describe('a place of publication is not an opening', () => {
  const PLACES = ['London, England', 'Berlin, Germany', 'Cambridge, Massachusetts', 'Amsterdam, The Netherlands', 'New York, New York'];
  for (const place of PLACES) {
    for (const [nextName, next] of [
      ['organisation', 'Statista. (2017a). Number of Olympic Games TV viewers worldwide from 2002 to 2014. Retrieved from http://www.statista.com/statistics/28'],
      ['person', 'Song, H., & Schwarz, N. (2008). If it is hard to read, it is hard to do. Psychological Science, 19, 986-988.'],
    ] as const) {
      it(`${place}, then ${nextName}`, () => {
        const text = `References\nSophocles. (2015). Trachiniae. In The dramas of Sophocles, rendered in English verse, dramatic and lyric (G. Young, Trans.). ${place}: Sagwan Press. (Original work published ~500 BC) ${next}\n`;
        const refs = parseReferences(text, 'apa');
        expect(refs).toHaveLength(2);
        expect(refs[0].raw.startsWith('Sophocles.')).toBe(true);
        expect(refs[0].raw).toContain(`${place}: Sagwan Press.`);
      });
    }
  }
});
