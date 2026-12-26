/**
 * 0.7.98 - faults a second model found in the first repair of author lists shortened with dots:
 * a text of 500 characters took seconds (each ", ..." doubled the ways to match), a list with a word
 * the splitter cannot read was joined to the entry before it, and dots that end a quotation or a
 * title hid the entry after them.
 */
import { describe, it, expect } from '@jest/globals';
import { analyze } from '../src/index.js';
import { parseReferences, splitConcatenatedAomReferences, splitConcatenatedApaReferences } from '../src/referenceParser.js';

const PRE = 'References\nBakker, M., & Wicherts, J. M. (2014). Outlier removal and tests. Behavior Research, 46, 1-9.';
const TURN = 'Turner, E. H., & Bell, R. (2008). Selective publication. The New England Journal, 358(3), 252-260.';
const heads = (text: string): string[] => parseReferences(text, 'apa').map((r) => r.raw.slice(0, 6));
const firsts = (text: string): (string | undefined)[] => parseReferences(text, 'apa').map((r) => r.authors?.[0]?.lastName);

describe('a list whose names the splitter cannot all read keeps its own entry', () => {
  for (const list of ['Smith, J. R., Jr., Geller, J., ...', "d'Aquili, E., Geller, J., ...", 'Leung, J.-p., Geller, J., ...', 'Geller, J. ...',
    'Jia, F. (Fanli), Geller, J., ...', 'Many Labs, Geller, J., . . .']) {
    for (const before of ['Statistical power analysis (2nd ed.). Washington, DC: APA.', 'Power. Journal, 4, 1-10.', 'Power tool. Version 2.']) {
      it(`${list} after "${before.slice(-12)}"`, () => {
        expect(heads(`References\nCohen, J. (2018). ${before} Brandt, M. J., ${list} Woods, A. E. (2014). The replication recipe: What makes for a convincing replication? Journal of Experimental Social Psychology, 50, 217-224. ${TURN}`))
          .toEqual(['Cohen,', 'Brandt', 'Turner']);
      });
    }
  }
  it('in the bare-year styles', () => {
    const parts = splitConcatenatedAomReferences('Bakker, M. 2014. Outlier removal. Journal, 46: 1-9. Brandt, M. J., Leung, J.-p., Geller, J., ... Woods, A. E. 2014. The recipe. Journal of Tests, 50: 217-224.');
    expect(parts.map((p) => p.slice(0, 6))).toEqual(['Bakker', 'Brandt']);
  });
});

describe('dots that end the entry before do not hide the next entry', () => {
  for (const end of ['We tried, ...', 'And then there were none . . . .', 'And then there were none, . . .', 'And then there were none. ...',
    'Post title here. Retrieved from https://example.com/blog/a-very-long-path, ...', 'Collected letters of the author. London: Press, vols. 1, . . .']) {
    it(end, () => expect(firsts(`${PRE} Lee, K. (2010). ${end} ${TURN}\n`)).toEqual(['Bakker', 'Lee', 'Turner']));
  }
});

describe('a phrase that ends in "team" is no entry', () => {
  for (const phrase of ['Commentary on The dream team (2012). Journal of Management, 3, 1-2.', 'Study conducted by the Stanford research team (2012). Unpublished.',
    'Reprinted from The design of a work team (1987). In J. Lorsch (Ed.), Handbook.']) {
    it(phrase, () => expect(parseReferences(`${PRE}\nLee, K. (2015). Lessons from the field. Journal of Management Studies, 12, 4-9. ${phrase}\n${TURN}`, 'apa')).toHaveLength(3));
  }
});

describe('time grows with the length of the text, not with the number of dots', () => {
  const names = (k: number): string[] => Array.from({ length: k }, (_, i) => `Au${'abcdefghij'[Math.floor(i / 10) % 10]}${'abcdefghij'[i % 10]}, A. B.`);
  const chain = (dots: string, year: string): string =>
    `Bakker, M. ${year} Outlier removal and tests. Behavior Research, 46, 1-9. Contributors to the report were, in order, ${names(40).join(dots)} and others. Woods, A. E. ${year} A title here. Journal, 1, 2-3.`;
  for (const dots of [', ... ', ', . . . ', ', … ', ' … ']) {
    it(JSON.stringify(dots), () => {
      const start = Date.now();
      splitConcatenatedApaReferences(chain(dots, '(2014).'));
      splitConcatenatedAomReferences(chain(dots, '2014.'));
      expect(Date.now() - start).toBeLessThan(1000);
    });
  }
  it('a whole entry with 24 names, initials and spaced dots (10.1177/09567976241243367 never finished)', () => {
    const people = Array.from({ length: 24 }, (_, i) => `Au${'abcdefghij'[i % 10]}rman, M. J.`).join(', ');
    const start = Date.now();
    const refs = parseReferences(`${PRE}\n${people}, . . . Norman, K. A. (2021). BrainIAK: The brain imaging analysis kit. Aperture Neuro, 1(4), 3-9.\n${TURN}`, 'apa');
    expect(Date.now() - start).toBeLessThan(2000);
    expect(refs).toHaveLength(3);
  });
  it('a long run of spaces after the dots', () => {
    const start = Date.now();
    splitConcatenatedApaReferences(`${'x'.repeat(130)}, ... ${' '.repeat(2000)}y Smith, J. (2010). Title here.`);
    expect(Date.now() - start).toBeLessThan(1000);
  });
});

describe('Posit team', () => {
  const list = `\n\n${PRE}\nPosit team. (2023). RStudio: Integrated development environment for R. Posit Software, PBC. http://www.posit.co/\n${TURN}\n`;
  for (const cite of ['We used RStudio (Posit team, 2023) here.', 'We used Posit team (2023) here.']) {
    it(cite, () => expect(analyze(cite + list).matches.map((m) => [m.status, m.reference?.year])).toEqual([['matched', '2023']]));
  }
  it('a team that opens no entry stays prose', () => expect(analyze(`They won (Dutch team, 2010) again.${list}`).citations).toHaveLength(0));
});

describe('a list whose start cannot be read, or lies after a place name, is never joined to the entry before', () => {
  const HT = 'Turner EH and Bell R (2008) Selective publication. New England Journal 358(3): 252-260.';
  for (const end of ['Unpublished thesis, Harvard University, Cambridge, MA.', 'Cambridge University Press, Cambridge, UK.', 'Journal of the Royal Statistical Society, Series B.']) {
    it(`Harvard, after "${end.slice(-14)}"`, () => {
      const refs = parseReferences(`References\nCohen J (2012) Power analysis. ${end} Brandt MJ, Geller J, ... Woods AE (2014) The replication recipe. Journal of Tests 50: 217-224. ${HT}\n`, 'harvard');
      expect(refs.map((r) => r.raw.slice(0, 6))).toEqual(['Cohen ', 'Brandt', 'Turner']);
    });
  }
  it('AOM, after "Series B."', () => {
    const parts = splitConcatenatedAomReferences('Cohen, J. 2012. Power analysis. Journal of the Royal Statistical Society, Series B. Brandt, M. J., Geller, J., ... Woods, A. E. 2014. The recipe. Journal of Tests, 50: 217-224.');
    expect(parts.map((p) => p.slice(0, 6))).toEqual(['Cohen,', 'Brandt']);
  });
  for (const first of ["d'Aquili, E.", 'd’Amato, T.', 'Mu\u0308ller, K.', 'Go\u0301mez, A.', '†Brandt, M. J.']) {
    for (const sep of ['\n', ' ']) {
      it(`${first} ${sep === ' ' ? 'on a run-on line' : 'on its own line'}`, () => {
        const refs = parseReferences(`References\nCohen, J. (2018). Statistical power. Journal of Things, 4(2), 1-10.${sep}${first}, Geller, J., ... Woods, A. E. (2014). The replication recipe. Journal of Tests, 50, 217-224.${sep}${TURN}\n`, 'apa');
        expect(refs.map((r) => r.year)).toEqual(['2018', '2014', '2008']);
        expect(refs[1].raw.normalize('NFC').replace(/^†/, '').slice(0, 4)).toBe(first.normalize('NFC').replace(/^†/, '').replace('’', "'").slice(0, 4)); // the parser prints ’ as '
      });
    }
  }
  for (const end of ['Blood groups, Vitamin C, ...', 'Beginnings. We tried Plan B, ...', 'Results for Study I, Study II, ...']) {
    it(`a title that ends "${end}"`, () => expect(heads(`${PRE} Lee, K. (2010). ${end} ${TURN}\n`)).toEqual(['Bakker', 'Lee, K', 'Turner']));
  }
});

describe('"Posit team" as an entry, after every kind of entry before it', () => {
  for (const before of ['Smith, J. (2012). Thing. Journal, 1, 2.', 'Smith, J. (2012). Thing. London: Press.', 'Smith, J. (2012). Thing. Journal, 25(3), 201-9.']) {
    for (const name of ['Posit team', 'Posit Team', 'JASP team', 'R Core team']) {
      it(`${name} after "${before.slice(-10)}"`, () => {
        const r = analyze(`We used it (${name}, 2023) in all analyses reported here.\n\nReferences\n${before}\n${name}. (2023). A program: Environment for R. A Publisher.\nTurner, E. H. (2008). Selective publication. Journal, 358, 252-260.\n`);
        expect(r.references.map((x) => x.year)).toEqual(['2012', '2023', '2008']);
        expect(r.matches.map((m) => m.status)).toEqual(['matched']);
      });
    }
  }
});

describe('a line of the running text is no entry', () => {
  for (const body of ['The host side won (Home team, 2019). The match report said the\nHome team (2019), though tired, played on.',
    'The side won (Dutch team, 2010). Soon the\nDutch team 2010, 2012 and 2014 rosters changed.',
    'Results (Control team, 2020).\nControl team (2020): 45 members, 12 dropped.',
    'The side won (Dutch Olympic team, 2010). Soon the\nDutch Olympic team 2010, 2012 and 2014 rosters changed.']) {
    it(body.slice(0, 40), () => expect(analyze(`${body}\n\n${PRE}\n${TURN}\n`).citations).toHaveLength(0));
  }
});

describe('names as papers print them', () => {
  it('a loose accent ("Vec´kalov", 10.1177/09567976251335585)', () => {
    const refs = parseReferences(`${PRE} Vec´kalov, B., Geiger, S. J., Bartoš, F., ... van der Linden, S. (2024). A 27-country test. Nature Human Behaviour, 8, 1892-1905. ${TURN}\n`, 'apa');
    expect(refs.map((r) => [r.raw.slice(0, 3), r.year])).toEqual([['Bak', '2014'], ['Vec', '2024'], ['Tur', '2008']]);
  });
  it('a first author no rule can read does not cost the entry', () => {
    const refs = parseReferences(`${PRE} Vec#kalov, B., Geiger, S. J., Bartoš, F., ... van der Linden, S. (2024). A 27-country test. Nature Human Behaviour, 8, 1892-1905. ${TURN}\n`, 'apa');
    expect(refs.map((r) => r.year)).toEqual(['2014', '2024', '2008']);
  });
  it('a misprinted name inside the list (10.1177/0956797619895286)', () => {
    expect(firsts(`${PRE}\nJackson, J. C., von Egmond, M., Choi, V., Ember, C., Halberstadt., Balanovic, J., . . . Gelfand, M. (2019). Ecological and cultural factors. PLOS ONE, 14(9), Article e0221953.\n${TURN}\n`))
      .toEqual(['Bakker', 'Jackson', 'Turner']);
  });
  it('the same in the bare-year styles', () => {
    expect(splitConcatenatedAomReferences('Jackson, J. C., Choi, V., Halberstadt., Balanovic, J., ... Gelfand, M. 2019. Ecological factors. Journal of Tests, 50: 217-224.')).toHaveLength(1);
    expect(parseReferences('References\nCohen J (2012) Power analysis. Journal of Tests 4: 1-9.\nJackson JC, Choi V, Halberstadt., Balanovic J, ... Gelfand M (2019) Ecological factors. Journal of Tests 50: 217-224.\n', 'harvard')).toHaveLength(2);
  });
});
