/**
 * Readings a downstream comparison of 0.7.94 and 0.7.95 found wrong (106 papers), 0.7.96.
 * Each block names its mechanism and the class members tested; every block failed on the build
 * before its fix.
 *
 * 1. A lone digit after a full stop that ends a sentence ("by 2030.2 The", "in 2023.7 Our") was
 *    held to the rule for a digit glued to a name ("Cytoscape7": only the next new number or a
 *    repeat close by), so a citation after a year or a number was dropped. Members: after a year,
 *    after a number in brackets; a space, a line break, a CR LF after the stop. Control: the name
 *    rule itself.
 * 2. A statistic's value in square brackets after a number ("mean [SD] age, 42 [11] years") was
 *    read as citation 11; the real citations after it were then out of order and dropped.
 *    Members: SD, SE, IQR, range, CI, a single value and a range. Controls: a bracketed citation
 *    after a number with no statistic named, after a word.
 * 3. A place before a narrative citation ("in France, Pons and Liegey (2018)") was read as its first
 *    author when the preposition ended the line before. Members: in / across / from × a space, a
 *    line break, a CR LF × both readers. Control: a surname after the same preposition stays.
 * 4. A footnote's number glued to the first author at a line's start ("5Gornick, Munzi et al.
 *    (2009) noted that") was taken for a catalogue's index and the citation dropped or cut.
 *    Members: et al., two names, three names, one name; text start, LF, CR LF × both readers.
 *    Controls: catalogue entries at a line start keep being no citations.
 * 5. A reference list printed without its numbers split an entry after an unfinished author list
 *    ("… Raichle, M. E. & Van" / "Essen, D. C. …"), and the leading authors were dropped. Members:
 *    "&", "and", "& Van", "de", an initial's comma. Controls: whole entries still split; a
 *    title line ending in "and", "&", "de", "B," or "," still ends its entry.
 * 6. A paragraph in a list section ("Phenotype definitions Discovery is conducted in the UK
 *    Biobank, …") was read as an entry and took citations. Members: is, are, was, were, has, had,
 *    we. Controls: organisations with lower-case words in their names are kept.
 * 7. A meeting where a work was presented ("presented at the Population Association of America
 *    (2024), at the Divorce Conference (2024)") was read as a citation. Members: presented at,
 *    delivered to, meeting of, a meeting's last word alone. Controls: a citation after "by", the
 *    same organisation cited as an author ("As the Population Association of America (2024) reports").
 * 8. An organisation after "the" whose name ends in Board, Office or Service ("by the Conference
 *    Board (2020)") was read as its last word only. Members: Board, Office, Service, after "the" and
 *    "The", two and three words. Controls: the surname Board after "by" and after a first name.
 * 9. In a numbered list a journal read as "Surname, Firstname" before its year ("… counselling.
 *    Culture, Health & Sexuality. 2016;18(9)") cut the entry in two. Members: ". " and ")"
 *    numbers, a journal of three and of two names, with a series letter ("Series B, Biological"), abbreviated
 *    with an initial ("World J. Gastroenterol. 2014;"). Control: entries run together on one line.
 *    An entry numbered "N)" has its number read. An entry whose number was lost still opens at a
 *    name with initials (one author or several); numbers printed apart are a control.
 */
import { describe, it, expect } from '@jest/globals';
import {
  detectNumericCitations,
  findReferenceSectionStart,
  detectCitations,
  detectHarvardCitations,
  parseReferences,
} from '../src/index.js';

const REFS = '\n\nReferences\n\n' +
  Array.from({ length: 60 }, (_, i) => `${i + 1}. Author A. Title ${i + 1}. J Med. 2010;${i + 1}:1-9.`).join('\n') + '\n';
const numeric = (body: string) => {
  const t = body + REFS;
  return detectNumericCitations(t, findReferenceSectionStart(t) ?? undefined)
    .map((c) => `${c.raw}:${(c.citationNumbers as number[]).join(',')}`);
};
const FILLER = ' Further text on the methods follows here without any citation at all.'.repeat(25);

describe('1. a lone digit after a sentence-ending stop is a citation', () => {
  const early = 'Work.1 Work.2 Work.3 Work.4 Work.5 Work.6 Work.8 Work.9.' + FILLER;
  for (const [label, shape] of [
    ['after a year, space', 'from 77% to 56% in 2023.7 Our results'],
    ['after a year, LF', 'from 77% to 56% in 2023.7\nOur results'],
    ['after a year, CRLF', 'from 77% to 56% in 2023.7\r\nOur results'],
    ['after a number in brackets', 'the sample grew (over 70).7 Our results'],
  ] as const) {
    it(label, () => expect(numeric(`${early} Near work.6 and${FILLER.slice(0, 200)} ${shape} were near.8`))
      .toContain(`.7:7`));
  }
  it('control: a digit glued to a name still needs to be next or a repeat close by', () =>
    expect(numeric('Work.8 Work.9 Work.10 More.11 Third.12 Networks were drawn in Cytoscape7 and analysed.13 Next.14'))
      .not.toContain('e7:7'));
});

describe('2. a statistic value in square brackets after a number is no citation', () => {
  for (const [label, stat] of [
    ['SD', '(mean [SD] age, 42 [11] years; 51% women)'],
    ['SE', '(mean [SE] score, 42 [11] points)'],
    ['IQR range', '(median [IQR] stay, 35 [28-44] days)'],
    ['range', '(median [range] follow-up, 12 [6-18] months)'],
    ['CI', '(rate [95% CI], 12 [9-15] per 1000)'],
  ] as const) {
    it(label, () => {
      const got = numeric(`Participants ${stat} took part. Cancer is a leading cause of death worldwide,1 and its burden will reach 21.4 million by 2030.2 The main reasons follow.3`);
      expect(got.filter((x) => !/^[.,]/.test(x))).toEqual([]);
      expect(got).toEqual([',1:1', '.2:2', '.3:3']);
    });
  }
  it('control: a bracketed citation after a number with no statistic named', () =>
    expect(numeric('Effects were seen between 2010 and 2015 [11] and later [12].')).toEqual(['[11]:11', '[12]:12']));
  it('control: a bracketed citation after a word', () =>
    expect(numeric('Mean age was reported before [11].')).toEqual(['[11]:11']));
});

describe('3. a place after a preposition that ends the line is no author', () => {
  const readers = [['APA', detectCitations], ['Harvard', detectHarvardCitations]] as const;
  for (const [name, read] of readers) {
    for (const prep of ['in', 'across', 'from']) {
      for (const br of [' ', '\n', '\r\n']) {
        it(`${name} ${prep}${JSON.stringify(br)}`, () =>
          expect(read(`a canvassing experiment ${prep}${br}France, Pons and Liegey (2018) found effects.`).map((c) => c.raw))
            .toEqual(['Pons and Liegey (2018)']));
      }
    }
    it(`${name} control: a surname after the preposition stays`, () =>
      expect(read('as reviewed in\nSmith, Pons and Liegey (2018), effects hold.').map((c) => c.raw))
        .toEqual(['Smith, Pons and Liegey (2018)']));
  }
});

describe('4. a footnote number glued to the first author at a line start', () => {
  const readers = [['APA', detectCitations], ['Harvard', detectHarvardCitations]] as const;
  const shapes = [
    'Gornick, Munzi et al. (2009)', 'Gornick and Munzi (2009)', 'Gornick, Munzi and Lee (2009)', 'Gornick et al. (2009)', 'Gornick (2009)',
  ];
  for (const [name, read] of readers) {
    for (const lead of ['', 'Prior note ends here.\n', 'Prior note ends here.\r\n']) {
      for (const shape of shapes) {
        it(`${name} ${JSON.stringify(lead.slice(-2))} ${shape}`, () =>
          expect(read(`${lead}5${shape} noted that taking the square root helps.`).map((c) => c.raw)).toEqual([shape]));
      }
    }
    it(`${name} control: catalogue entries at a line start`, () =>
      expect(read('Notes:\n3Aguinis and Vandenberg (2014), 7Aram and Salipante (2003).').map((c) => c.raw)).toEqual([]));
    it(`${name} control: a particle catalogue entry at a line start`, () =>
      expect(read('Table 1 notes.\n89van Aken (2004) Management research.').map((c) => c.raw)).toEqual([]));
  }
});

describe('5. an entry is not split after an unfinished author list', () => {
  // A list printed without its numbers, the numbers in a column of their own after a page footer.
  const list = (lead: string, rest: string) => [
    'Body text.1', '', 'References',
    'in the medial prefrontal cortex of the marmoset. Brain Struct. Funct.',
    '220, 3245–3258 (2015).',
    'Abbot, F., Carter, W. B. J. & Stone, S. M. Myelin associated',
    'inhibitors: a link between injury-induced and experience-dependent plasticity. Exp. Neurol. 235, 43–52 (2012).',
    'Boden, A. G., Teale, L. & Burns, J. A. The involvement of the',
    'and injury. Mol. Neurobiol. 55, 1831–1846 (2018).',
    lead,
    rest,
    'Nature Communications | (2024)15:7279',
    '44.',
    'Monroe, M. Myelin plasticity and nervous system function. Annu. Rev. 1, 1–2 (2001).',
  ].join('\n');
  for (const [label, lead, rest] of [
    ['& Van', 'Glass, M. F., Gale, M. S., Price, T. M., Rich, M. E. & Van', 'Essen, D. C. Trends and properties of human cerebral cortex: (2014).'],
    ['&', 'Garcia, M. A., Joyce, M. K. P., Zika, B. &', 'Barber, H. Mirror trends of plasticity in primate cortex (2017).'],
    ['and', 'Garcia, M. A., Joyce, M. K. P., Zika, B. and', 'Barber, H. Mirror trends of plasticity in primate cortex (2017).'],
    ['de', 'Way, A., Fried, P., Forkel, S. J. & Thiebaut de', 'Schotten, M. Anchoring the human olfactory system (2021).'],
    ['initial comma', 'Quinn, P. S., Pfau, J. L., Gold, A. Y. N.,', 'Wagner, C. K. Sex differences in receptor expression (2018).'],
  ] as const) {
    it(label, () => {
      const refs = parseReferences(list(lead, rest), 'nature', {}).map((r) => r.raw.replace(/\s+/g, ' '));
      expect(refs.some((r) => r.startsWith(lead.slice(0, 12)) && r.includes(rest.slice(0, 12)))).toBe(true);
      expect(refs.some((r) => r.startsWith(rest.slice(0, 12)))).toBe(false);
    });
  }
  it('control: whole entries still split', () => {
    const refs = parseReferences(list('Glass, M. F. & Price, T. M. Trends in the cortex. NeuroImage 93, 165–175 (2014).', 'Essen, D. C. Another work. NeuroImage 94, 1–5 (2015).'), 'nature', {});
    expect(refs.some((r) => r.raw.startsWith('Essen, D. C.'))).toBe(true);
  });
  // A title line that ends in "and", "&", a comma or a particle is no
  // author list: the next entry still opens there (0.7.96 corpus comparison: "Young and old
  // adults' concerns about morality and" took the next Ybarra entry with it).
  const apa = (lead: string) => [
    'Body (Ybarra et al., 2008).', '', 'References', '',
    'Wojciszke, B., Brycz, H., & Borkenau, P. (1993). Effects of information content and evaluative extremity on positivity and negativity biases. Journal of Personality and Social Psychology, 64, 327-336.',
    lead,
    'Ybarra, O., Chan, E., Park, H., Burnstein, E., Monin, B., & Stanik, C. (2008). Life’s recurring challenges and the fundamental dimensions. European Journal of Social Psychology, 38, 1083-1092.',
    'Zebrowitz, L. & Collins, M. (1997). Accurate social perception at zero acquaintance. Personality and Social Psychology Review, 1, 204-223.',
  ].join('\n');
  it('an author list after an entry, cut at "&", still goes on (particle name)', () => {
    const text = apa('de Hooge, I. E., Nelissen, R. M. A., Breugelmans, S. M., &').replace('\nYbarra, O., Chan, E., Park, H.', '\nZeelenberg, M. (2011). What is moral about guilt? Cognition and Emotion, 25, 462-478.\nYbarra, O., Chan, E., Park, H.');
    const refs = parseReferences(text, 'apa', {}).map((r) => r.raw.replace(/\s+/g, ' '));
    expect(refs.some((r) => r.startsWith('de Hooge, I. E.') && r.includes('Zeelenberg, M. (2011)'))).toBe(true);
  });
  for (const [label, lead] of [
    ['a title ending in "and"', 'Ybarra, O., Chan, E., & Park, D. (2001). Young and old adults’ concerns about morality and'],
    ['a journal ending in "&"', 'Ybarra, O., Chan, E., & Park, D. (2001). Young and old adults’ concerns. Journal of Research &'],
    ['a title ending in a capital and comma', 'Ybarra, O., Chan, E., & Park, D. (2001). Young and old adults in Study B,'],
    ['a title ending in a comma', 'Ybarra, O., Chan, E., & Park, D. (2001). Young and old adults in Study,'],
    ['a title ending in "de"', 'Ybarra, O., Chan, E., & Park, D. (2001). Les jeunes et les vieux. Revue de'],
  ] as const) {
    it(`control: ${label}`, () => {
      const refs = parseReferences(apa(lead), 'apa', {}).map((r) => r.raw.replace(/\s+/g, ' '));
      expect(refs.some((r) => r.startsWith('Ybarra, O., Chan, E., Park, H.'))).toBe(true);
      expect(refs.some((r) => r.startsWith('Ybarra, O., Chan, E., & Park, D.') && !r.includes('(2008)'))).toBe(true);
    });
  }
});

describe('6. a paragraph with a sentence verb in its "author" is no entry', () => {
  const list = (para: string) => [
    'Body (Akimova et al., 2020).', '', 'References', '',
    'Akimova, E. T., Breen, R., & Mills, M. C. (2020). Gene-environment dependencies. Sociology, 4(2), 1-9.',
    '',
    para,
    '',
    'Institute for Economics & Peace. (2020). Global peace index. Sydney.',
    '',
    'BBC climate change poll. (2010). Poll results. London.',
    '',
    'Begall, K., & Mills, M. C. (2013). The influence of education. Demography, 50, 1-20.',
  ].join('\n');
  for (const verb of ['is', 'are', 'was', 'were', 'has', 'had', 'we']) {
    it(verb, () => {
      const refs = parseReferences(list(`Phenotype definitions Discovery ${verb} conducted in the UK Biobank, which follows 500,000 volunteers, using data from Lambert and Prandy (2018). The definition used is outlined below.`), 'apa', {});
      expect(refs.map((r) => r.raw.slice(0, 9))).toEqual(['Akimova, ', 'Institute', 'BBC clima', 'Begall, K']);
    });
  }
});

describe('7. a meeting where a work was presented is no citation', () => {
  const readers = [['APA', detectCitations], ['Harvard', detectHarvardCitations]] as const;
  for (const [name, read] of readers) {
    for (const [label, s] of [
      ['presented at the', 'A previous version was presented at the\nPopulation Association of America (2024), and to colleagues.'],
      ['a meeting name cut to its last word', 'It was also shown at the Divorce\nConference (2024), and to colleagues.'],
      ['delivered to the', 'The talk was delivered to the Royal Statistical Society (2019), and then revised.'],
      ['meeting of the', 'It was shown at the annual meeting of the Society for Judgment and Decision Making (2019), and revised.'],
    ] as const) {
      it(`${name} ${label}`, () => expect(read(s).map((c) => c.raw)).toEqual([]));
    }
    it(`${name} control: the same organisation cited as an author`, () =>
      expect(read('As the Population Association of America (2024) reports, rates fell.').map((c) => c.raw))
        .toEqual(['Population Association of America (2024)']));
    it(`${name} control: a citation after "by"`, () =>
      expect(read('This was shown by Smith (2020) in detail.').map((c) => c.raw)).toEqual(['Smith (2020)']));
  }
});

describe('8. an organisation after "the" ending in Board, Office or Service is read whole', () => {
  const readers = [['APA', detectCitations], ['Harvard', detectHarvardCitations]] as const;
  for (const [name, read] of readers) {
    for (const [s, want] of [
      ['Wages rose, as shown by the Conference Board (2020) in detail.', 'Conference Board (2020)'],
      ['The Foreign Office (2019) reported the change.', 'Foreign Office (2019)'],
      ['Rates moved, as noted by the Federal Reserve Board (2021) in detail.', 'Federal Reserve Board (2021)'],
      ['A survey by the National Health Service (2018) found this.', 'National Health Service (2018)'],
    ] as const) {
      it(`${name} ${want}`, () => expect(read(s).map((c) => c.raw)).toContain(want));
    }
    it(`${name} control: a surname Board after "by"`, () =>
      expect(read('This was shown by Board (2020) in detail.').map((c) => c.raw)).toEqual(['Board (2020)']));
    it(`${name} control: a first name before the surname Board`, () =>
      expect(read('As John Board (2019) noted, rates fell.').map((c) => c.raw)).toEqual(['Board (2019)']));
  }
});

describe('9. in a numbered list an entry opens only at its number', () => {
  const list = (n: string, e2: string) => ['Body text cites [1-3].', '', 'References', '',
    `1${n} Smith J, Jones K. A first work on things. J Med. 2010;1(2):3–4. 10.1000/abc`, '',
    `2${n} ${e2}`, '',
    `3${n} McLellan E, MacQueen KM. Beyond the qualitative interview. Field Methods. 2003;15(1):63–84.`].join('\n');
  for (const n of ['.', ')']) {
    for (const [label, e2] of [
      ['a journal read as "Surname, Firstname"', 'Namey E, Agot K, Ahmed K, et al. When and why women might suspend PrEP use: implications for PrEP-specific risk-reduction counselling. Culture, Health & Sexuality. 2016;18(9):1081–91. 10.1080/13691058.2016.1164899'],
      ['a journal of two names', 'Lee A, Park B. Sleep and memory in older adults. Brain, Behavior & Immunity. 2019;80:1–9.'],
      ['a journal with a series letter', 'Holland, P. W., Marletaz, F., Maeso, I., Dunwell, T. L. & Paps, J. New genes from old: asymmetric divergence of gene duplicates and the evolution of development. Philosophical Transactions of the Royal Society of London. Series B, Biological sciences372 (2017).10.1098/rstb.2015.0480'],
      ['a journal abbreviated with an initial', 'Wang ZK, et al. Intestinal microbiota pathogenesis and fecal microbiota transplantation for inflammatory bowel disease. World J. Gastroenterol. 2014;20:14805–14820. doi: 10.3748/wjg.v20.i40.14805.'],
    ] as const) {
      it(`"${n}" ${label}`, () => {
        const refs = parseReferences(list(n, e2), 'vancouver', {});
        expect(refs.map((r) => r.listNumber)).toEqual([1, 2, 3]);
        expect(refs[1].raw).toContain(e2.slice(-20));
      });
    }
  }
  it('an entry whose number was lost still opens, one author or several', () => {
    const refs = parseReferences(['References', '', '1. Smith J, Jones K, Lee M. 2010 A first work on the evolution of primate cognition. J. Med. 1, 3-4. (doi:10.1000/abc.1) Kivell TL, Deane AS, Tocheri MW, Orr CM, Schmid P. 2015 The hand of Homo naledi. Nat. Commun. 6, 8431. (doi:10.1038/ncomms9431) Rose KD. 2005 The earliest primates. Evol. Anthropol.: Issues News Rev. 3, 159-173. (doi:10.1002/evan.1360030505) Rosenberger AL. 2010 Adaptive profile versus adaptive specialization. In The evolution of exudativory in primates (eds AM Burrows, LT Nash), pp. 273-295. New York: Springer.', '', '2. Lee A, Park B. 2011 A second work on the hand. J. Psy. 2, 5-6.'].join('\n'), 'vancouver', {});
    expect(refs.map((r) => r.raw.slice(0, 9))).toEqual(['Smith J, ', 'Kivell TL', 'Rose KD. ', 'Rosenberg', 'Lee A, Pa']);
  });
  it('control: numbers printed apart from their entries leave the entries to the name rules', () => {
    const refs = parseReferences(['References', '', '10.', '', '11.', '', 'Wuthrich C, MacLatchy LM, Nengo IO. 2019 Wrist morphology reveals substantial locomotor diversity among early catarrhines. Sci. Rep. 9, 3728. (doi:10.1038/s41598019-39800-3) Ni X, Wang Y, Hu Y, Li C. 2004 A euprimate skull from the early Eocene of China. Nature 427, 65-68. (doi:10.1038/nature02126) Rose KD, Chester SGB, Dunn RH. 2011 New fossils of the oldest North American euprimate. Am. J. Phys. Anthropol. 146, 281-305.'].join('\n'), 'vancouver', {});
    expect(refs.map((r) => r.raw.slice(0, 9))).toEqual(['Wuthrich ', 'Ni X, Wan', 'Rose KD, ']);
  });
  it('control: entries run together on one line still split at their numbers', () => {
    const refs = parseReferences(['References', '', '1. Smith J, Jones K. A first work. J Med. 2010;1:3–4. 2. Lee A, Park B. A second work. J Psy. 2011;2:5–6. 3. Kim C. A third work. J Soc. 2012;3:7–8.'].join('\n'), 'vancouver', {});
    expect(refs.map((r) => r.listNumber)).toEqual([1, 2, 3]);
  });
});
