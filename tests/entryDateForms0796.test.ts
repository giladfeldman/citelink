/**
 * Every date form an APA entry prints, in every place a reference list is split (0.7.96).
 *
 * Mechanism: each step that recognises an entry's date kept its own list of date forms. The year
 * reader knew "(2008, March 5)" but no season, so an entry dated "(2008, Spring)" had no year and
 * was dropped from the list. The check for two dated entries in one short block, and the
 * organisation opening, knew only "(2008)" and "(n.d.)", so an organisation entry dated
 * "(2020, March 11)", or one glued after an entry with such a date, stayed inside its neighbour.
 *
 * The grid renders each date form (bare year, suffix, season, month, full date, n.d., in press) as
 * a person entry on its own line, as a person entry with an organisation entry glued after it, and
 * as an organisation entry glued after a person entry, and asks for every entry.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const DATES: [string, string][] = [
  // printed date, the year it is listed under
  ['2008', '2008'],
  ['2008b', '2008'],
  ['2008, Spring', '2008'],
  ['2008, Fall', '2008'],
  ['2008, Winter', '2008'],
  ['2008, March', '2008'],
  ['2008, March 5', '2008'],
  ['2008, May 5-7', '2008'],
  ['n.d.', 'n.d.'],
  ['n. d.', 'n.d.'],
  ['n.d.a', 'n.d.'],
  ['n.d.-a', 'n.d.'],
  ['in press', 'in press'],
];

const BEFORE = 'Putnam, R. D. (2000). Bowling alone: The collapse. New York, NY: Simon & Schuster.';
const AFTER = 'Wilkinson, R. G., & Pickett, K. E. (2009). Income inequality. Annual Review of Sociology, 35, 493-511.';
const read = (body: string) =>
  parseReferences(`References\n${body}\n`, 'apa').map(
    // an organisation name is stored with its stop ("United Nations Development Programme.")
    (r) => `${r.authors.map((a) => a.lastName.replace(/\.$/, '')).join(';')}|${r.year}`,
  );
const yearOf = (y: string) => (/^\d/.test(y) ? y : y.replace(/\s+/g, ' '));

describe('a person entry with each date form', () => {
  it.each(DATES)('on its own line: (%s)', (date, year) => {
    const entry = `Stevenson, B., & Wolfers, J. (${date}). Economic growth. Brookings Papers on Economic Activity, pp. 1-102.`;
    expect(read([BEFORE, entry, AFTER].join('\n'))).toEqual([
      'Putnam|2000',
      `Stevenson;Wolfers|${yearOf(year)}`,
      'Wilkinson;Pickett|2009',
    ]);
  });

  it.each(DATES)('with an organisation entry glued after it: (%s)', (date, year) => {
    const entry =
      `Stevenson, B., & Wolfers, J. (${date}). Economic growth. Brookings Papers, 1-102. ` +
      'United Nations Development Programme. (2009). Human development report.';
    expect(read([BEFORE, entry, AFTER].join('\n'))).toEqual([
      'Putnam|2000',
      `Stevenson;Wolfers|${yearOf(year)}`,
      'United Nations Development Programme|2009',
      'Wilkinson;Pickett|2009',
    ]);
  });
});

describe('a new line opens an entry with each date form, after an entry that ends without a stop', () => {
  it.each(DATES)('APA: (%s)', (date, year) => {
    const body = [
      'Putnam, R. D. (2000). Bowling alone: The collapse of American community and other things. New York, NY: Simon',
      `Stevenson, B., & Wolfers, J. (${date}). Economic growth. Brookings Papers, 1-102.`,
    ].join('\n');
    expect(read(body)).toEqual(['Putnam|2000', `Stevenson;Wolfers|${yearOf(year)}`]);
  });

  it.each(DATES.filter(([d]) => /^\d/.test(d)))('Harvard: (%s)', (date, year) => {
    const got = parseReferences(
      `References\nPutnam, R. (2000) Bowling alone. http://x.org/abc\nStevenson, B. and Wolfers, J. (${date}) Economic growth. Brookings Papers, 1-102.\nKass, R. (1995) Bayes. JASA, 90, 773-795.\n`,
      'harvard',
    ).map((r) => `${r.authors.map((a) => a.lastName).join(';')}|${r.year}`);
    expect(got).toEqual(['Putnam|2000', `Stevenson;Wolfers|${year}`, 'Kass|1995']);
  });
});

describe('an organisation entry with each date form, glued after a person entry', () => {
  it.each(DATES)('(%s)', (date, year) => {
    const entry =
      'Stevenson, B., & Wolfers, J. (2008). Economic growth. Brookings Papers, 1-102. ' +
      `World Health Organization. (${date}). Coronavirus disease situation report. Geneva: WHO.`;
    expect(read([BEFORE, entry, AFTER].join('\n'))).toEqual([
      'Putnam|2000',
      'Stevenson;Wolfers|2008',
      `World Health Organization|${yearOf(year)}`,
      'Wilkinson;Pickett|2009',
    ]);
  });
});

describe('"&" between names with no initials: people unless the name is an organisation', () => {
  it.each([
    ['Re Yoshimura & Hardin (2009). Cognitive salience. Social Justice Research, 22, 298-311.', ['Re Yoshimura', 'Hardin'], false],
    ['De Dreu & Nijstad (2008). Mental set. Journal of Foo, 95, 648-661.', ['De Dreu', 'Nijstad'], false],
    ['Lee & Van Lange (2001). A title here. Journal of Foo, 3, 1-12.', ['Lee', 'Van Lange'], false],
    ['Ernst & Young Global. (2019). Annual report on things. London: EY.', ['Ernst & Young Global'], true],
    ['Marsh & McLennan Companies. (2018). Annual report. New York.', ['Marsh & McLennan Companies'], true],
    ['Royal Society & Royal Academy of Engineering. (2004). Nanoscience. London.', ['Royal Society', 'Royal Academy of Engineering'], true],
  ])('%s', (entry, names, org) => {
    const [ref] = parseReferences(`References\n${entry}\n`, 'apa');
    expect(ref.authors.map((a) => a.lastName.replace(/\.$/, ''))).toEqual(names);
    expect(ref.authors.every((a) => !!a.isOrganization === org)).toBe(true);
  });
});

describe('an entry glued after one that ends in its DOI, URL or PubMed number, with no stop', () => {
  const GRANT =
    'Grant, R. M., Lama, J. R., & Anderson, P. L. (2010). Preexposure chemoprophylaxis for HIV prevention. N. Engl. J. Med. 363, 2587-2599.';
  const KASS = 'Kass, R. E. (1995). Bayes factors. Journal of the American Statistical Association, 90, 773-795.';
  const ENDS = ['doi: 10.1056/NEJMoa1011205', 'https://doi.org/10.1056/NEJMoa1011205', 'Retrieved from http://hdrstats.undp.org/en/161.html', 'PMID: 6265753'];
  const NEXT: [string, string][] = [
    ['CDC (1981b). Kaposi sarcoma among men. MMWR 30, 305-308.', 'CDC|1981'],
    ['U.S. Census Bureau. (2009). Income inequality. Washington, DC: Author.', 'U.S. Census Bureau|2009'],
    ['World Health Organization. (2020, March 11). Situation report. Geneva: WHO.', 'World Health Organization|2020'],
    ['Smith, J., & Lee, K. (2012). Another title here. Journal of Foo, 3, 1-12.', 'Smith;Lee|2012'],
  ];
  const cells: [string, string, string][] = [];
  for (const e of ENDS) for (const [n, want] of NEXT) cells.push([e, n, want]);
  it.each(cells)('%s, then %s', (end, next, want) => {
    expect(read(`${GRANT} ${end} ${next}\n${KASS}`)).toEqual(['Grant;Lama;Anderson|2010', want, 'Kass|1995']);
  });

  it.each([
    'Retrieved from http://x.org/report Accessed March 5, 2020.',
    'Available at https://x.org/abc Last updated 2019.',
    'doi: 10.1056/NEJMoa1011205 Erratum in N. Engl. J. Med. 364, 1.',
  ])('a locator then more of the same entry stays one entry: %s', (tail) => {
    expect(read(`${GRANT} ${tail}\n${KASS}`)).toEqual(['Grant;Lama;Anderson|2010', 'Kass|1995']);
  });
});

describe('an organisation named with a dotted abbreviation opens an entry', () => {
  it.each([
    ['U.S. Census Bureau. (2009). Income inequality. Washington, DC: Author.', 'U.S. Census Bureau|2009'],
    ['U.K. Office for National Statistics. (2015). Births in England. London: ONS.', 'U.K. Office for National Statistics|2015'],
  ])('after a page range: %s', (org, want) => {
    expect(
      read(
        `Grant, R. M. (2010). Preexposure chemoprophylaxis. N. Engl. J. Med. 363, 2587-2599. ${org}\nKass, R. E. (1995). Bayes factors. Journal of the American Statistical Association, 90, 773-795.`,
      ),
    ).toEqual(['Grant|2010', want, 'Kass|1995']);
  });
});

describe('an entry glued after one that ends in a parenthetical note', () => {
  const BOOK = 'Pegolotti, F. B. (2017). La pratica della mercatura: Book of descriptions of countries';
  const NOTES = ['(A. Evans, Ed.).', '(A. Evans, Eds.).', '(A. Evans, Trans.).', '(Vol. 2).', '(Original work published 1340).'];
  const NEXT: [string, string][] = [
    ['Pew Research Center. (2014). Growing ideological consistency. Washington, DC: Author.', 'Pew Research Center|2014'],
    ['Smith, J., & Lee, K. (2012). Another title here. Journal of Foo, 3, 1-12.', 'Smith;Lee|2012'],
  ];
  const cells: [string, string, string][] = [];
  for (const n of NOTES) for (const [e, want] of NEXT) cells.push([n, e, want]);
  it.each(cells)('%s then %s', (note, next, want) => {
    expect(read(`${BOOK} ${note} ${next}\n${AFTER}`)).toEqual(['Pegolotti|2017', want, 'Wilkinson;Pickett|2009']);
  });

  it.each([
    ['Smith, J. (Ed.).', 'Smith'],
    ['Smith, J., & Lee, K. (Eds.).', 'Smith;Lee'],
    ['Smith, J. (Trans.).', 'Smith'],
    ['Smith, J., & Lee, K. (Editors).', 'Smith;Lee'],
  ])('an edited book "%s (2010)." is one entry by its editors', (authors, names) => {
    expect(read(`${authors} (2010). Handbook of things. New York, NY: Guilford.\n${AFTER}`)).toEqual([
      `${names}|2010`,
      'Wilkinson;Pickett|2009',
    ]);
  });
});

describe('a capitalised abbreviation in brackets inside a numbered entry is no entry end', () => {
  it('"(HHEM). Part E." stays in its entry', () => {
    const got = parseReferences(
      'References\n70. United States Environmental Protection Agency. Exposure factors handbook (Environ. Prot. Agency, 2011).\n71. United States Environmental Protection Agency. Risk assessment guidance. Volume I. Human health evaluation manual (HHEM). Part E. Supplemental guidance for dermal risk assessment, 1-156 (Environ. Prot. Agency, 2004).\n72. Office of Environmental Health Hazard Assessment. Chemical-specific summaries. Appendix B (2011).\n',
      'vancouver',
    );
    expect(got.map((r) => `${r.listNumber}|${r.year}`)).toEqual(['70|2011', '71|2004', '72|2011']);
  });
});

describe('a part of a work inside an entry is no entry opening', () => {
  const PARTS = ['Volume I.', 'Volume 2.', 'Part E.', 'Chapter 3.', 'Section 2.', 'Appendix B.', 'Supplement 1.'];
  it.each(PARTS)('APA: "%s"', (part) => {
    expect(
      read(`Smith, J. (2004). Risk assessment guidance. ${part} Human health evaluation manual, 1-156. Washington, DC: Agency (2004).\n${AFTER}`),
    ).toEqual(['Smith|2004', 'Wilkinson;Pickett|2009']);
  });
  it.each(PARTS)('Vancouver: "%s"', (part) => {
    const got = parseReferences(
      `References\n1. Smith J. Risk assessment guidance. ${part} Human health evaluation manual, 1-156 (Agency, 2004).\n2. Kass RE. Bayes factors. J Am Stat Assoc. 1995;90:773-95.\n`,
      'vancouver',
    );
    expect(got.map((r) => `${r.listNumber}|${r.year}`)).toEqual(['1|2004', '2|1995']);
  });
});
