/**
 * An entry that opens with a lower-case name particle stays an entry of its own (0.7.98).
 *
 * Mechanism: a line that starts in lower case is joined onto the line before it (a wrapped title or
 * journal name) unless it opens with a known particle and a surname. That list was a copy of its own
 * and lacked the particles with an apostrophe and several others the splitter knows, so
 * "van 't Veer, A. E., … (2016)." was lost into the entry before it and its citation matched nothing.
 * The grid covers each particle in both apostrophe forms; the controls keep wrapped lines joined.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences, splitConcatenatedAomReferences } from '../src/referenceParser.js';

const BEFORE = 'Smith, J. (2011). A title of a paper. Journal of Examples, 1(2), 3-9.';
const AFTER = 'Wilkinson, R. G., & Pickett, K. E. (2009). Income inequality. Annual Review of Sociology, 35, 493-511.';
const NAMES = [
  "van 't Veer", 'van ’t Veer', "van't Veer", 'van’t Veer', "'t Hart", '’t Hart', "in 't Veld", 'in ’t Veld',
  'della Porta', 'das Neves', 'el Hassan', 'al Ghazali', 'bin Laden', 'ibn Khaldun', 'ben Ari',
  '‘t Hart', 'van ‘t Veer', 'op de Beeck', "op 't Eynde", 'auf der Heide', 'vom Hofe', 'zur Hausen',
  'zu Guttenberg', 'von zur Mühlen', 'van den Berg', 'de la Cruz', 'von Hippel',
];

describe('a lower-case particle opens an entry', () => {
  for (const name of NAMES) {
    it(name, () => {
      const refs = parseReferences(`References\n${BEFORE}\n${name}, A. E., & Giner, R. (2016). A discussion. Journal of Tests, 67, 2-12.\n${AFTER}\n`, 'apa');
      expect(refs.map((r) => r.year)).toEqual(['2011', '2016', '2009']);
      expect((refs[1].authors?.[0]?.lastName ?? '').replace(/’/g, "'").toLowerCase()).toContain(name.split(' ').pop()!.replace(/’/g, "'").toLowerCase());
    });
  }
});

describe('a wrapped line in lower case is still joined', () => {
  for (const wrap of [
    'in the Netherlands: Results of a survey in 2010. Journal of Examples, 1, 3-9.',
    'al Study of Memory, A. Journal of Examples, 1, 3-9.',
    'van Gogh and the painters of 1888. Journal of Examples, 1, 3-9.',
    'zur DIN EN 9001 von 2015. Journal of Examples, 1, 3-9.',
  ]) {
    it(wrap.slice(0, 24), () => {
      const refs = parseReferences(`References\nSmith, J. (2011). A long title about people\n${wrap}\n${AFTER}\n`, 'apa');
      expect(refs.map((r) => r.year)).toEqual(['2011', '2009']);
    });
  }
});

describe('a lower-case particle inside the author list', () => {
  for (const name of ['zu Knyphausen', 'zur Hausen', 'vom Hofe', "in 't Veld", "van 't Veer", 'op de Beeck', "op 't Eynde", 'auf der Heide', '‘t Hart']) {
    it(`${name} is the second of three; the first author is kept`, () => {
      const refs = parseReferences(`References\n${BEFORE}\nJansen, A., ${name}, D., & Bakker, C. (2016). A title. Journal of Tests, 1, 1-2.\n${AFTER}\n`, 'apa');
      expect(refs[1].authors?.map((a) => a.lastName.replace(/[‘’]/g, "'"))).toEqual(['Jansen', name.replace(/[‘’]/g, "'"), 'Bakker']);
    });
  }
});

describe('an author list shortened with dots before the last author', () => {
  for (const dots of ['...', '. . .', '…']) {
    for (const last of ["van 't Veer, A. E.", 'Woods, A. E.', 'de Vries, A. E.', 'zur Hausen, H.', '& Woods, A. E.']) {
      for (const gap of [' ', '\n']) {
        it(`${dots}${gap === ' ' ? ' ' : ' (line end) '}${last}: one entry, first author kept`, () => {
          const refs = parseReferences(`References\n${BEFORE}\nBrandt, M. J., Geller, J., ${dots}${gap}${last} (2014). The recipe: What makes a test. Journal of Tests, 50, 217-224.\n${AFTER}\n`, 'apa');
          expect(refs.map((r) => r.authors?.[0]?.lastName)[1]).toBe('Brandt');
          expect(refs).toHaveLength(3);
        });
      }
    }
  }
  it('in the bare-year styles too', () => {
    const parts = splitConcatenatedAomReferences('Bakker, M. 2014. Outlier removal. Journal, 46: 1-9. Brandt, M. J., Geller, J., ... Woods, A. E. 2014. The recipe. Journal of Tests, 50: 217-224. Turner, E. H. 2008. Selective publication here. Journal, 358: 252-260.');
    expect(parts.map((p) => p.slice(0, 6))).toEqual(['Bakker', 'Brandt', 'Turner']);
  });
  it('where the whole list was printed as one run of text', () => {
    const refs = parseReferences(`References\n${BEFORE} Brandt, M. J., Geller, J., ... Woods, A. E. (2014). The recipe: What makes a test. Journal of Tests, 50, 217-224. ${AFTER}\n`, 'apa');
    expect(refs.map((r) => r.authors?.[0]?.lastName)).toEqual(['Smith', 'Brandt', 'Wilkinson']);
  });
  it('an OSF id cut off its link stays with the link', () => {
    const refs = parseReferences(`References\n${BEFORE}\nPECANS. (2024). Preferred evaluation. https://doi.org/10.17605/OSF.IO/ JVZE5 Posit team. (2023). RStudio: Environment for R. Posit Software. http:// www.posit.co/\n${AFTER}\n`, 'apa');
    expect(refs[1].raw).toMatch(/JVZE5$/);
    expect(refs[2].raw).toMatch(/^Posit team/);
  });
});
