/**
 * A short reference entry keeps its neighbours apart (0.7.96).
 *
 * Mechanism: whether an entry was finished was judged by its length. A line under 41 characters
 * never ended an entry, so the next one was glued to it ("JASP Team. (2023). JASP (Version
 * 0.16)." took "Jeffreys, H. (1939). Theory of probability ..." in, and citations of Jeffreys
 * read as unmatched); a run of entries on one line under 200 characters was never split; and an
 * organisation opening an entry ("JASP Team. 2023.") was not seen as an opening at all.
 *
 * Each cell renders one short organisation entry among two person entries, in one style's own
 * entry shape (APA "(2023).", Harvard "(2023)", AOM and ASA ". 2023."), one layout (a line
 * break, a blank line, two entries run together on one line) and one position, and asks for
 * three entries with their authors and years.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const SHAPES = {
  apa: {
    a: 'JASP Team. (2023). JASP (Version 0.16).',
    b: 'Jeffreys, H. (1939). Theory of probability (1st ed.). Oxford University Press.',
    c: 'Kass, R. E. (1995). Bayes factors. Journal of the American Statistical Association, 90, 773-795.',
  },
  harvard: {
    a: 'JASP Team (2023) JASP (Version 0.16).',
    b: 'Jeffreys, H. (1939) Theory of probability. 1st edn. Oxford: Oxford University Press.',
    c: 'Kass, R.E. (1995) Bayes factors. Journal of the American Statistical Association, 90, pp. 773-795.',
  },
  aom: {
    a: 'JASP Team. 2023. JASP (Version 0.16).',
    b: 'Jeffreys, H. 1939. Theory of probability (1st ed.). Oxford: Oxford University Press.',
    c: 'Kass, R. E. 1995. Bayes factors. Journal of the American Statistical Association, 90: 773-795.',
  },
  asa: {
    a: 'JASP Team. 2023. JASP (Version 0.16).',
    b: 'Jeffreys, Harold. 1939. Theory of Probability. Oxford: Oxford University Press.',
    c: 'Kass, Robert E. 1995. "Bayes Factors." Journal of the American Statistical Association 90:773-95.',
  },
} as const;
const WANT: Record<string, string> = { a: 'JASP Team|2023', b: 'Jeffreys|1939', c: 'Kass|1995' };

const cells: [string, string, string][] = [];
for (const style of Object.keys(SHAPES)) {
  for (const layout of ['newline', 'blank', 'inline']) for (const order of ['abc', 'bac', 'bca']) cells.push([style, layout, order]);
}

describe('a short organisation entry among person entries', () => {
  it.each(cells)('%s, %s, order %s', (style, layout, order) => {
    const e = SHAPES[style as keyof typeof SHAPES];
    const ents = order.split('').map((k) => e[k as 'a' | 'b' | 'c']);
    const body =
      layout === 'inline' ? `${ents[0]} ${ents[1]}\n${ents[2]}` : ents.join(layout === 'blank' ? '\n\n' : '\n');
    const got = parseReferences(`References\n${body}\n`, style as 'apa').map((r) => `${r.firstAuthorLastName}|${r.year}`);
    expect(got).toEqual(order.split('').map((k) => WANT[k]));
  });
});

describe('controls: a wrapped entry stays one entry', () => {
  it('an author list wrapped after its date keeps its title', () => {
    const refs = parseReferences(
      'References\nSmith, J., & Lee, K. (2020).\nA long title about many things. Journal of Things, 3, 1-10.\nKass, R. E. (1995). Bayes factors. Journal of the American Statistical Association, 90, 773-795.\n',
      'apa',
    );
    expect(refs.map((r) => `${r.firstAuthorLastName}|${r.year}`)).toEqual(['Smith|2020', 'Kass|1995']);
  });

  it('an organisation named in a title is no new entry', () => {
    const refs = parseReferences(
      'References\nSmith, J. (2020). Reading the reports. Report for the World Health Organization (2019) review. Geneva.\nKass, R. E. (1995). Bayes factors. Journal of the American Statistical Association, 90, 773-795.\n',
      'apa',
    );
    expect(refs.map((r) => `${r.firstAuthorLastName}|${r.year}`)).toEqual(['Smith|2020', 'Kass|1995']);
  });

  // Found by a second-model review (Sonnet, 2026-12-07), each reproduced first: an organisation
  // opening counts only where the text before it is already a whole entry.
  it.each([
    ['a title naming a dated work', 'apa',
      'Smith, J., Brown, K., & Lee, M. (2019). Comment on Jones (2018). Journal of Psychology, 3, 4-9.\nKass, R. E. (1995). Bayes factors. Journal of the American Statistical Association, 90, 773-795.',
      ['Smith|2019', 'Kass|1995']],
    ['a capitalised title before a bare year', 'asa',
      'Smith, John, and Mary Jones. 2019. Memories of the Cold War. 1950. Oxford University Press. Brown, Kate. 2018. Another Book Title Here. Chicago: University of Chicago Press.',
      ['Smith|2019', 'Brown|2018']],
    ['a journal before its year, entries run together', 'vancouver',
      'Smith J. Title of the first paper. J Foo. 2019. Brown KL. Another title here. J Bar. 2018. Lee M. Third title. J Baz. 2017.',
      ['Smith|2019', 'Brown|2018', 'Lee|2017']],
    ['a reply whose title names a dated work', 'apa',
      'Smith, J. (2019). Reply. Comment on Jones (2018). Journal of X, 3, 1-2.\nKass, R. E. (1995). Bayes factors. Journal of the American Statistical Association, 90, 773-795.',
      ['Smith|2019', 'Kass|1995']],
    ['entries numbered "(1)"', 'vancouver',
      '(1) Lee K, Kim J. Foo. Nat. 2019;4:5.\n(2) Kim J, Lee K. Bar. Cell. 2018;1:2.',
      ['Lee|2019', 'Kim|2018']],
    ['a title line wrapped at "(2) ..." keeps its journal', 'apa',
      'Smith, A. (2018). Effects of dose in trials\n(2) Revisited: a randomized study. Journal of Foo, 3, 45-67.\nKass, R. E. (1995). Bayes factors. Journal of the American Statistical Association, 90, 773-795.',
      ['Smith|2018', 'Kass|1995']],
    ['"In Proceedings ... (2019)" inside an entry is no organisation', 'harvard',
      'Smith, J. (2018) Title of the work. Subtitle sentence here. In Proceedings of the Annual Meeting (2019) Foo bar baz qux, pp. 1-10. London: Publisher Press Limited. Kass, R.E. (1995) Bayes factors. Journal of the American Statistical Association, 90, pp. 773-795.',
      ['Smith|2018', 'Kass|1995']],
    ['short unnumbered entries in a numbered style', 'vancouver',
      'Lee K. Foo. Nat. 2019;4:5.\nKim J. Bar. Cell. 2018;1:2.',
      ['Lee|2019', 'Kim|2018']],
    // Found by the 0.7.96 corpus diff, each reproduced first.
    ['a short entry wrapped inside its editor list stays one entry', 'apa',
      '\nBauer, P. J. (2007). Event memory. In W. Damon, R. M.\nLerner, D. Kuhn, & R. Siegler (Eds.), Handbook (pp. 373-425). Wiley.\n\nKass, R. E. (1995). Bayes factors. Journal of the American Statistical Association, 90, 773-795.',
      ['Bauer|2007', 'Kass|1995']],
    ['a person after an entry whose year has no stop, run together', 'vancouver',
      'Curio E, Onnebrink H. 1995 Brood defense and brood size in the great tit. Behav. Ecol. 6, 235-241. (doi:10.5555/abc.0001) Walankiewicz W. 2002. Breeding losses in the collared flycatcher. Acta Ornithol. 37, 21-26. (doi:10.5555/abc.0002)\nKass RE. 1995 Bayes factors. J. Am. Stat. Assoc. 90, 773-795.',
      ['Curio|1995', 'Walankiewicz|2002', 'Kass|1995']],
  ])('%s', (_name, style, body, want) => {
    const refs = parseReferences(`References\n${body}\n`, style as 'apa');
    expect(refs.map((r) => `${r.firstAuthorLastName}|${r.year}`)).toEqual(want);
  });

  it('an organisation and its date inside a title is no new entry', () => {
    const refs = parseReferences(
      'References\nSmith, J. (2016). Comment on the reproducibility project. Open Science Collaboration (2015) Science, 349, 1-3.\nKass, R. E. (1995). Bayes factors. Journal of the American Statistical Association, 90, 773-795.\n',
      'apa',
    );
    expect(refs.map((r) => `${r.firstAuthorLastName}|${r.year}`)).toEqual(['Smith|2016', 'Kass|1995']);
  });
});

// Found by the 0.7.96 corpus diff: a prose note printed inside a reference list ("Avakian and
// Roberts (2012a). Further emphasized that ...") became an entry of its own and took the citations
// of the real "Avakian, S., & Roberts, J. (2012b)". Two surnames joined by "and" or "&" before a
// date is a narrative citation, not an organisation, where entries run together (both splitters)
// and at a line start in the bare-year styles. On its own line in APA or Harvard it stays an entry
// as before: a list printed without initials ("Smith & Lee (2018).") takes that shape too.
const PAIR: Record<string, [string, string, string]> = {
  apa: ['Auerswald, M., & Moshagen, M. (2019). How to determine the number of factors. Psychological Methods, 3, 1-9.', 'Avakian{C}Roberts (2012a). Further emphasized that morality serves as a trigger for whistleblowing.', 'Kass, R. E. (1995). Bayes factors. Journal of the American Statistical Association, 90, 773-795.'],
  harvard: ['Auerswald, M. and Moshagen, M. (2019) How to determine the number of factors. Psychological Methods, 3, pp. 1-9.', 'Avakian{C}Roberts (2012a) Further emphasized that morality serves as a trigger for whistleblowing.', 'Kass, R.E. (1995) Bayes factors. Journal of the American Statistical Association, 90, pp. 773-795.'],
  aom: ['Auerswald, M., & Moshagen, M. 2019. How to determine the number of factors. Psychological Methods, 3: 1-9.', 'Avakian{C}Roberts. 2012a. Further emphasized that morality serves as a trigger for whistleblowing.', 'Kass, R. E. 1995. Bayes factors. Journal of the American Statistical Association, 90: 773-795.'],
  asa: ['Auerswald, Mark, and Morten Moshagen. 2019. "How to Determine the Number of Factors." Psychological Methods 3:1-9.', 'Avakian{C}Roberts. 2012a. Further emphasized that morality serves as a trigger for whistleblowing.', 'Kass, Robert E. 1995. "Bayes Factors." Journal of the American Statistical Association 90:773-95.'],
};
const pairCells: [string, string, string][] = [];
for (const st of Object.keys(PAIR)) for (const c of [' and ', ' & ']) for (const lay of ['inline', 'newline']) {
  if (lay === 'newline' && (st === 'apa' || st === 'harvard')) continue;
  pairCells.push([st, c, lay]);
}

describe('a narrative citation inside a reference list is no entry', () => {
  it.each(pairCells)('%s, "%s", %s', (st, c, lay) => {
    const e = PAIR[st].map((x) => x.replace('{C}', c));
    const body = lay === 'inline' ? `${e[0]} ${e[1]}\n${e[2]}` : e.join('\n');
    const refs = parseReferences(`References\n${body}\n`, st as 'apa');
    expect(refs.map((r) => r.firstAuthorLastName)).toEqual(['Auerswald', 'Kass']);
  });

  // After pages of several digits or of one ("101-119.", "5-6."), an organisation opens an entry.
  it.each([
    ['Office of Management and Budget. (2018). Standard occupational classification manual. Washington, DC.', 'Office of Management and Budget', '101-119'],
    ['Ernst & Young Global. (2019). Annual report on things. London: EY.', 'Ernst & Young Global', '101-119'],
    ['World Health Organization. (2018). Global report on things. Geneva: WHO.', 'World Health Organization', '101-119'],
    ['Office of Management and Budget. (2018). Standard occupational classification manual. Washington, DC.', 'Office of Management and Budget', '5-6'],
    ['World Health Organization. (2018). Global report on things. Geneva: WHO.', 'World Health Organization', '5-6'],
  ])('an organisation with "and" or "&" still opens an entry: %s (pages %s)', (org, name, pages) => {
    const refs = parseReferences(
      `References\nAuerswald, M., & Moshagen, M. (2019). How to determine the number of factors. Psychological Methods, 3, ${pages}. ${org}\nKass, R. E. (1995). Bayes factors. Journal of the American Statistical Association, 90, 773-795.\n`,
      'apa',
    );
    expect(refs.map((r) => r.firstAuthorLastName)).toEqual(['Auerswald', name, 'Kass']);
  });

  it('a list printed without initials keeps its own-line entries', () => {
    const refs = parseReferences(
      'References\nSmith & Lee (2018). A title there. Journal of Foo, 3, 101-112.\nKass, R. E. (1995). Bayes factors. Journal of the American Statistical Association, 90, 773-795.\n',
      'apa',
    );
    expect(refs.map((r) => `${r.firstAuthorLastName}|${r.year}`)).toEqual(['Smith|2018', 'Kass|1995']);
  });

  it.each([
    ['Ernst & Young Global. (2019). Annual report on things. London: EY.', ['Ernst & Young Global'], true],
    ['Procter & Gamble Company. (2017). Annual report. Cincinnati.', ['Procter & Gamble Company'], true],
    ['Smith J & Lee K (2019) A title here. Journal of Foo 3, 1-12.', ['Smith', 'Lee'], false],
    ['Smith, J., & Lee, K. (2016). Title. Journal, 3, 1-12.', ['Smith', 'Lee'], false],
  ])('an "&" organisation is one author, people are two: %s', (entry, names, org) => {
    const [r] = parseReferences(`References\n${entry}\n`, 'apa');
    expect(r.authors.map((a) => a.lastName)).toEqual(names);
    expect(r.authors[0].isOrganization).toBe(org);
  });
});
