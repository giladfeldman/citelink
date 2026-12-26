/**
 * A group author whose last word is printed in lower case is still the group (0.7.98).
 *
 * Mechanism: an organisation run had to END on a capitalised word, so "(R Core team, 2023)" gave no citation
 * at all and the "R Core Team" entry read as never cited. The grid covers each noun in each position a
 * citation can take; the controls are prose and author pairs that must stay as they were.
 */
import { describe, it, expect } from '@jest/globals';
import { analyze } from '../src/index.js';

const REFS = `

References

JASP Team (2024). JASP (Version 0.18) [Computer software].

Open Science Collaboration (2015). Estimating the reproducibility of psychological science. Science, 349, 943-951.

R Core Team (2023). R: A language and environment for statistical computing. R Foundation for Statistical Computing.

Human Genome Consortium (2011). A title of a paper. Journal of Tests, 6, 10-19.

Smith, J. (2010). An odd title. Journal of Things, 3(2), 1-9.
`;
const GROUPS: [string, string][] = [
  ['R Core team', '2023'], ['R Core Team', '2023'], ['JASP Team', '2024'], ['Open Science Collaboration', '2015'],
  ['JASP team', '2024'], ['Open Science collaboration', '2015'], ['Human Genome consortium', '2011'],
];
const FORMS: [string, (g: string, y: string) => string][] = [
  ['alone', (g, y) => `We used it (${g}, ${y}) here.`],
  ['first of two', (g, y) => `We used it (${g}, ${y}; Smith, 2010) here.`],
  ['last of two', (g, y) => `We used it (Smith, 2010; ${g}, ${y}) here.`],
  ['after a version', (g, y) => `We used it (Version 4.3.2; ${g}, ${y}) here.`],
  ['after see', (g, y) => `We used it (see ${g}, ${y}) here.`],
  ['in the sentence', (g, y) => `This follows ${g} (${y}) here.`],
];

describe('a lower-case last word of a group author', () => {
  for (const [g, y] of GROUPS) {
    for (const [name, form] of FORMS) {
      it(`${g}, ${name}`, () => {
        const hit = analyze(form(g, y) + REFS).matches.filter((m) => m.citation.year === y);
        expect(hit.map((m) => m.status)).toEqual(['matched']);
        expect(hit[0].reference?.raw.toLowerCase()).toContain(g.toLowerCase());
      });
    }
  }
});

describe('controls', () => {
  for (const t of ['We met the research team (2010) there.', 'It was tested (the original team, 2003) again.', 'Our team, 2015 onwards, did this.',
    'The control group (2010) did this.', 'In close collaboration (2012) with others.', 'The Dutch team (n = 2010) won.', 'The Dutch team (2010) found it.', 'The Dutch Olympic team (2010) found it.', 'An Olympic team (Dutch team, 2010) won.',
    // the form of "JASP team (2024)", but no entry opens with the name
    'The US team (2012) won the race.', 'It won (US team, 2012).', 'The EU collaboration (2012) ended.', 'During Phase II team (2020) meetings.',
    'The Harvard Core team (2010) met.', 'App Development team (2015) did it.']) {
    it(t, () => {
      expect(analyze(t + REFS).citations.map((c) => c.raw)).toEqual([]);
    });
  }
});

describe('an entry whose group name ends in lower case', () => {
  for (const g of ['JASP team', 'R Core team', 'Open Science collaboration', 'Human Genome consortium']) {
    for (const stop of ['. ', ' ']) {
      it(`${g}${stop}(2015)`, () => {
        const r = analyze(`We used it (${g}, 2015) here.\n\nReferences\n\nSmith, J. (2011). A title of a paper. Journal of Examples, 1(2), 3-9.\n${g}${stop}(2015). A title here. Publisher.\nWilkinson, R. G., & Pickett, K. E. (2009). Income inequality. Annual Review of Sociology, 35, 493-511.\n`);
        expect(r.references.map((x) => x.year)).toEqual(['2011', '2015', '2009']);
        expect(r.matches.map((m) => m.status)).toEqual(['matched']);
      });
    }
  }
});
