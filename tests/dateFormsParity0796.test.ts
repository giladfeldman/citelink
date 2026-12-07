/**
 * One date, one reading, in every reader (0.7.96).
 *
 * Mechanism: each reader kept its own list of date forms. "(n.d.-a)", the APA 7 form for one
 * author's first undated work, opened an entry in the reference splitter but was no year to the
 * year reader, so the entry lost its year and its authors ("Smith;J. ("); the citation detector
 * did not read "(Smith, n.d.-a)" or "(Smith, n. d.)" at all. The forms now come from one module
 * (src/dateForms.ts), as does the lettered forthcoming form "in press-a"; this grid asks every reader for the same reading of each form: the
 * reference year and letter, the citation year and letter, and the link between them.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { parseReferences } from '../src/referenceParser.js';
import { matchCitationsToReferences } from '../src/citationMatcher.js';

// printed undated or forthcoming form, the year it reads as, the letter it carries
const UNDATED: [string, string, string | undefined][] = [
  ['n.d.', 'n.d.', undefined],
  ['n. d.', 'n.d.', undefined],
  ['n.d.a', 'n.d.', 'a'],
  ['n.d.-a', 'n.d.', 'a'],
  ['n.d.-b', 'n.d.', 'b'],
  ['in press', 'in press', undefined],
  ['in press-a', 'in press', 'a'],
  ['in press-b', 'in press', 'b'],
];

const FILLER = 'Brown, A. (2001). A filler entry. Journal of Things, 1, 1-2.';

describe('the reference list reads each undated form', () => {
  it.each(UNDATED)('(%s)', (form, year, letter) => {
    const refs = parseReferences(`References\n${FILLER}\nSmith, J., & Lee, K. (${form}). A web page. Site name.\n`, 'apa');
    expect(refs.map((r) => `${r.authors.map((a) => a.lastName).join(';')}|${r.year}|${r.yearSuffix ?? ''}`)).toEqual([
      'Brown|2001|',
      `Smith;Lee|${year}|${letter ?? ''}`,
    ]);
  });

  it('two lettered undated works by one author are two entries', () => {
    const refs = parseReferences(
      `References\n${FILLER}\nSmith, J. (n.d.-a). A web page. Site name.\nSmith, J. (n.d.-b). Another web page. Site name.\n`,
      'apa',
    );
    expect(refs.map((r) => `${r.authors[0]?.lastName}|${r.year}|${r.yearSuffix ?? ''}`)).toEqual([
      'Brown|2001|',
      'Smith|n.d.|a',
      'Smith|n.d.|b',
    ]);
  });
});

describe('the citation detector reads each undated form', () => {
  it.each(UNDATED)('parenthetical (Smith, %s)', (form, year, letter) => {
    const c = detectCitations(`The pattern holds (Smith, ${form}).`);
    expect(c.map((x) => `${x.year}|${x.yearSuffix ?? ''}`)).toEqual([`${year}|${letter ?? ''}`]);
  });

  it.each(UNDATED)('narrative Smith (%s)', (form, year, letter) => {
    const c = detectCitations(`As Smith (${form}) argued, the pattern holds.`);
    expect(c.map((x) => `${x.year}|${x.yearSuffix ?? ''}`)).toEqual([`${year}|${letter ?? ''}`]);
  });
});

describe('each undated citation links to its entry', () => {
  it.each(UNDATED)('(Smith, %s)', (form, year) => {
    const refs = parseReferences(`References\n${FILLER}\nSmith, J. (${form}). A web page. Site name.\n`, 'apa');
    const cites = detectCitations(`The pattern holds (Smith, ${form}). Earlier work (Brown, 2001).`);
    const m = matchCitationsToReferences(cites, refs, 'apa').find((x) => x.citation.year === year);
    expect(m?.status).toBe('matched');
    expect(m?.reference?.firstAuthorLastName).toBe('Smith');
  });
});

describe('the letter of an undated work decides between undated works by one author', () => {
  // "(Merriam-Webster, n.d.b)" was linked to the "n.d.a" entry: the year comparison ignored the
  // letter of an undated or forthcoming work (0.7.96 review).
  it.each([
    ['n.d.a', 'n.d.b', 'aom'],
    ['n.d.-a', 'n.d.-b', 'apa'],
    ['in press-a', 'in press-b', 'apa'],
  ])('%s / %s (%s)', (first, second, style) => {
    const list =
      style === 'aom'
        ? `REFERENCES
${FILLER}
Merriam-Webster. ${first}. System. Retrieved from https://www.example.org/system.
Merriam-Webster. ${second}. Transaction. Retrieved from https://www.example.org/transaction.
`
        : `References
${FILLER}
Smith, J. (${first}). System of things. Journal of Things.
Smith, J. (${second}). Transaction of things. Journal of Things.
`;
    const refs = parseReferences(list, style as 'apa');
    const author = style === 'aom' ? 'Merriam-Webster' : 'Smith';
    const cites = detectCitations(`A system (${author}, ${first}) and a transaction (${author}, ${second}), as before (Brown, 2001).`);
    const got = matchCitationsToReferences(cites, refs, style as 'apa')
      .filter((m) => m.citation.year !== '2001')
      .map((m) => `${m.status}|${(m.reference?.title ?? '').split(/[\s.]/)[0]}`);
    expect(got).toEqual(['matched|System', 'matched|Transaction']);
  });
});

// The tail of one entry and the opening of the next on one line: the tail stays with its entry
// (release corpus comparison, 0.7.96). An "(n.d.)" after a source, a place or a page range is no
// entry opening, and a phrase that only ends an entry ("Advance online publication.") goes back
// to the entry it ends.
describe('the tail of an entry before an undated or dated opening stays with its entry', () => {
  it.each([
    [
      'tail with a page range',
      `Crocker, J., & Major, B. (1998). Social stigma. In J. K. Swim, & C. Stangor (Eds.), Prejudice: The target's perspective\n(pp. 11-36). New York, NY: Academic Press. BBC. (n.d.). Spot the fake smile. Retrieved from http://www.example.org/smiles/\nDavis, K. (2003). Another entry. Journal of Things, 2, 3-4.`,
      ['Brown|2001', 'Crocker|1998', 'BBC.|n.d.', 'Davis|2003'],
    ],
    [
      'Advance online publication',
      `Davis, K., & Lee, M. (2021). Representations of things. A case of omissions.\n\nThe Social Science Journal. Advance online publication. Defense Logistics Agency. (2019). Law enforcement support office. https://www.example.org/leso\nEberhardt, J. L. (2004). Seeing things. Journal of Things, 87, 876-893.`,
      ['Brown|2001', 'Davis|2021', 'Defense Logistics Agency|2019', 'Eberhardt|2004'],
    ],
    [
      'a web address cut at the line end',
      `American Diabetes Association. (2012). Toolkit No. 1. Retrieved from https://professional.diabetes.org/ sites/files/media/All_about_\nRisk_for_Prediabetes_T2D_and_Heart_Disease.pdf American Diabetes Association. (2017a). Diabetes myths. Retrieved from http://www.example.org/myths/\nAmerican Diabetes Association. (2017b). Flu shots. Retrieved from http://www.example.org/flu.html`,
      ['Brown|2001', 'American Diabetes Association|2012', 'American Diabetes Association|2017', 'American Diabetes Association|2017'],
    ],
  ])('%s', (_name, entries, expected) => {
    const refs = parseReferences(`References\n${FILLER}\n${entries}\n`, 'apa');
    expect(refs.map((r) => `${r.firstAuthorLastName}|${r.year}`)).toEqual(expected);
  });
});

// An entry that ends without a stop still ends where the next one opens (release corpus
// comparison, 0.7.96): a web address cut at a line break and ending in "/" ("… -lei sten/
// Statista. (2019c, February 28).") and an original date of an ancient work ("(Original work
// published ~500 BC) Statista. (2017a).") kept the next entry inside, so its citation had no entry.
describe('an entry ending without a stop is still one entry', () => {
  const ORG_NEXT = 'Statista. (2019c, February 28). Countries with the highest alcohol use. https://www.example.org/alcohol/';
  const PERSON_NEXT = 'Davis, K. (2019). Another entry. Journal of Things, 2, 3-4.';
  it.each([
    ['a cut web address ending in "/"', 'Statista. (2019b, January 4). Share of shift workers. https://www.example.org/statistik/daten/ studie/360921/anteil-der-lei sten/', ORG_NEXT, 'Statista.|2019|b', 'Statista.|2019|c'],
    ['an original date "~500 BC"', 'Sophocles. (2015). Trachiniae (G. Young, Trans.). London, England: Sagwan Press. (Original work published ~500 BC)', ORG_NEXT, 'Sophocles.|2015|', 'Statista.|2019|c'],
    ['an original date "500 B.C."', 'Sophocles. (2015). Trachiniae (G. Young, Trans.). London, England: Sagwan Press. (Original work published 500 B.C.)', ORG_NEXT, 'Sophocles.|2015|', 'Statista.|2019|c'],
    ['an original date "~500 BCE", then a person', 'Sophocles. (2015). Trachiniae (G. Young, Trans.). London, England: Sagwan Press. (Original work published ~500 BCE)', PERSON_NEXT, 'Sophocles.|2015|', 'Davis|2019|'],
    ['a cut web address ending in "/", then a person', 'Statista. (2019b, January 4). Share of shift workers. https://www.example.org/statistik/daten/ studie/360921/anteil-der-lei sten/', PERSON_NEXT, 'Statista.|2019|b', 'Davis|2019|'],
  ])('%s', (_name, first, second, a, b) => {
    const refs = parseReferences(`References\n${FILLER}\n${first} ${second}\n`, 'apa');
    expect(refs.map((r) => `${r.firstAuthorLastName}|${r.year}|${r.yearSuffix ?? ''}`)).toEqual(['Brown|2001|', a, b]);
  });
});

// A page's running head (the authors' surnames) glued between two entries was read as the first
// author of the next ("Sun, Vazire Wilson, R. E., …", release corpus comparison, 0.7.96).
describe('a running head between two entries is no author', () => {
  const NEXT = 'Wilson, R. E., Thompson, R. J., & Vazire, S. (2016). Are fluctuations in personality states more than fluctuations in affect? Journal of Research in Personality, 69, 110-123.';
  const ENDINGS = [
    'European Journal of Personality, 29, 173-186. doi:10.1002/per.1996',
    'European Journal of Personality, 29, 173-186.',
    'Retrieved from https://www.example.org/personality',
  ];
  const HEADS = ['Sun, Vazire', 'Sun and Vazire', 'Sun & Vazire'];
  const cells = ENDINGS.flatMap((e) => HEADS.map((h) => [h, e] as [string, string]));
  it.each(cells)('%s after "%s"', (head, ending) => {
    const refs = parseReferences(`References\n${FILLER}\nWilson, R. E., Harris, K., & Vazire, S. (2015). Personality and friendship. ${ending} ${head}\n\n${NEXT}\n`, 'apa');
    expect(refs.map((r) => `${r.authors.map((a) => a.lastName).join(';')}|${r.year}`)).toEqual([
      'Brown|2001',
      'Wilson;Harris;Vazire|2015',
      'Wilson;Thompson;Vazire|2016',
    ]);
  });
  it('a Chicago author list is kept whole', () => {
    const refs = parseReferences(`References\n${FILLER}\nSun, Jessie, and Simine Vazire. 2019. Do people know what they are like in the moment? Psychological Science 30: 405-414.\n`, 'chicago-ad');
    expect(refs.map((r) => `${r.firstAuthorLastName}|${r.year}`)).toEqual(['Brown|2001', 'Sun|2019']);
  });
});

// A list number after an entry that ends in a web address is the next entry's number, not the
// rest of the address ("21. Oxford English Dictionary. https://www.oed.com/\n22. Bhattacharyya M,
// …" lost entry 22; release corpus comparison, 0.7.96).
describe('a list number after a web address opens the next entry', () => {
  it.each(['https://www.oed.com/', 'https://www.example.org/words_', 'www.example.org/a-'])('%s', (url) => {
    const refs = parseReferences(
      `References\n20. Michel JB, Shen YK. Quantitative analysis of culture. Science. 2011;331(6014):176-82.\n21. Oxford English Dictionary. ${url}\n22. Bhattacharyya M, Miller VM. High rates of fabricated references. Cureus. 2023;15(5):e39238.\n23. Gravel J, Osmanlliu E. Learning to fake it. Mayo Clin Proc. 2023;1(3):226-34.\n`,
      'vancouver',
    );
    expect(refs.map((r) => r.listNumber).filter((n) => n !== undefined)).toEqual(expect.arrayContaining([20, 22, 23]));
    expect(refs.find((r) => r.listNumber === 22)?.firstAuthorLastName).toBe('Bhattacharyya');
  });
});
