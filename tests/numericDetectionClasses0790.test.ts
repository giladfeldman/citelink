/**
 * Numeric detection classes fixed in 0.7.90, one test per class member.
 *
 * Found by the JATS citation-link accuracy test (docs/accuracy/2026-11-18-*) and the
 * 0.7.89 cross-model review. All text here is invented; none is quoted from a paper.
 *
 * Mechanisms:
 *  A. The glued-digit (plain-text superscript) branch rejected real citations: it only
 *     accepted a letter, '.', ')' or '"' before the digits, capped numbers at 300 whatever
 *     the reference list held, read ".73" after ")" as a decimal, applied the acronym
 *     guard after a period, and was switched off by three bracket groups in a superscript
 *     paper. "refs. 16,17" was never read at all.
 *  B. It accepted digits glued to gene, protein and software-version tokens (Tgfb1,
 *     Tgfbr1/Tgfbr2, hg19) as citations.
 *  C. The round-bracket branch's guards were end-anchored on single letters and words, so
 *     "dysfunction (4, 5)" (ends in n), "response (12)" (ends in se) and "IL-6 (32)"
 *     (ends in a digit) were rejected; and glued gene digits were linked in
 *     round-bracket papers.
 *  D. Enumeration markers "(1) Similar ..." were read as citations.
 *  E. A superscript square or cube after a variable or unit (R², kg/m²) was read as
 *     citation 2.
 *  F. The second member of a spaced Unicode superscript list (results¹, ²) and a Unicode
 *     superscript after ")" were dropped.
 *  G. Ranges over 100 numbers were truncated and reversed ranges dropped, silently.
 *  H. A member far above the reference count was dropped or emitted without a flag.
 */
import { describe, it, expect } from '@jest/globals';
import {
  detectNumericCitations,
  expandNumericRange,
  expandNumericRangeDetailed,
  estimateNumberedReferenceCount,
} from '../src/numericCitationDetector.js';

/** A numbered reference list of n invented entries. */
function refList(n: number): string {
  const lines: string[] = [];
  for (let i = 1; i <= n; i++) lines.push(`${i}. Author${'ABCDEFGHIJ'[i % 10]} B, Writer C. A study number ${i}. J Invented Res. 2019;${i}:1-9.`);
  return lines.join('\n\n');
}

/**
 * A superscript-style paper: filler sentences each ending in a glued citation, in
 * order of first citation (1, 2, 3, ...), then `extra`, then more filler, then the list.
 */
function superscriptPaper(extra: string, opts: { refs?: number; startAt?: number; count?: number } = {}): { text: string; refStart: number } {
  const refs = opts.refs ?? 80;
  const startAt = opts.startAt ?? 1;
  const count = opts.count ?? 12;
  const filler: string[] = [];
  for (let i = 0; i < count; i++) filler.push(`Earlier observations pointed the same way in related settings.${startAt + i}`);
  const body = `${filler.slice(0, count / 2).join(' ')} ${extra} ${filler.slice(count / 2).join(' ')}`;
  const text = `${body}\n\nReferences\n\n${refList(refs)}`;
  return { text, refStart: text.indexOf('\n\nReferences') };
}

/** Citations whose span starts inside `extra` (the probe), as number lists. */
function probe(extra: string, opts?: { refs?: number; startAt?: number; count?: number }): number[][] {
  const { text, refStart } = superscriptPaper(extra, opts);
  const from = text.indexOf(extra);
  const to = from + extra.length;
  return detectNumericCitations(text, refStart)
    .filter(c => c.position.start >= from && c.position.start < to)
    .map(c => c.citationNumbers as number[]);
}

describe('A. glued superscript after sentence punctuation and other separators', () => {
  it.each([
    ['period', 'Tumour cells expanded quickly.7 However, they stopped.', [[7]]],
    ['comma', 'between inflammation and tumour,7 which matters', [[7]]],
    ['semicolon', 'the response to pathogens;7 with other effects', [[7]]],
    ['question mark', 'which complexes are enriched?7 This is open', [[7]]],
    ['closing curly quote', 'described as “pruning”7 in earlier work', [[7]]],
    ['period after a closing parenthesis', 'extracellular traps (NETs).7 These cells', [[7]]],
    ['period after an acronym', 'the progression of MPN.7 Thus the', [[7]]],
    ['list after a period', 'shown in two cohorts.7,8 Then', [[7, 8]]],
    ['range after a comma', 'reported in mice,6–8 while', [[6, 7, 8]]],
  ])('%s', (_label, extra, expected) => {
    expect(probe(extra)).toEqual(expected);
  });

  it('a plural acronym keeps its glued citation (TLRs7)', () => {
    expect(probe('cells carry several TLRs7 and other receptors')).toEqual([[7]]);
  });

  it('numbers above 300 count when the reference list is longer (cells.464,465)', () => {
    expect(probe('linked with cancer progression.464,465 In addition', { refs: 500, startAt: 455 })).toEqual([[464, 465]]);
  });

  // The reference-count estimate never lowers the cap below 300: on PDF text it ran low
  // in 33 of 312 corpus papers (0.7.90 corpus check), and a low cap silently drops real
  // citations. So "kcal1,200" with 80 references still reads as [1, 200] (debt d-4b4c2e).
  it('the reference-count estimate never lowers the cap below 300', () => {
    expect(probe('the cohort included screening176,177 results', { startAt: 170 })).toEqual([[176, 177]]);
  });

  it('three bracket groups do not switch the glued branch off in a superscript paper', () => {
    expect(probe('as in mice [12], rats [13] and dogs [14]. Then the cells grew.8 Next')).toEqual([[12], [13], [14], [8]]);
  });

  it('three skipped interval brackets do not switch the glued branch off', () => {
    const extra = 'with 95% CI [13, 37], 95% CI [12, 30] and 95% CI [10, 20]. The effect held.8 Then';
    expect(probe(extra)).toEqual([[8]]);
  });

  it('a bracket paper still keeps the glued branch off (beta1, beta2)', () => {
    const body = Array.from({ length: 10 }, (_, i) => `Prior work agreed [${i + 1}].`).join(' ') +
      ' The weights beta1 and beta2 were fitted.';
    const text = `${body}\n\nReferences\n\n${refList(20)}`;
    const cites = detectNumericCitations(text, text.indexOf('\n\nReferences'));
    expect(cites.every(c => c.raw.startsWith('['))).toBe(true);
  });

  it('"refs. 16,17" and "ref. 8" are citations', () => {
    expect(probe('as reviewed in refs. 6,7 and in ref. 8 before')).toEqual([[6, 7], [8]]);
  });
});

describe('B. digits glued to gene, protein and tool names', () => {
  it.each([
    ['capitalised short gene symbol', 'signalling is dominated by Tgfb1 ligand here'],
    ['slash-joined receptor pair', 'its receptor Tgfbr1/Tgfbr2 complex'],
    ['hyphen after the digit', 'the Bmp2-dependent pathway'],
    ['genome build', 'reads were aligned to hg19 with default settings'],
    ['histone mark', 'profiles for H3K4me1 were flat'],
    ['gene symbol far from the citation numbers nearby', 'the transcription factor Foxo3 was induced'],
  ])('%s is not a citation', (_label, extra) => {
    expect(probe(extra, { startAt: 40 })).toEqual([]);
  });

  it('a tool name whose number fits the nearby citations is a citation (Cytoscape43)', () => {
    expect(probe('networks were drawn in Cytoscape43 and checked', { startAt: 37 })).toEqual([[43]]);
  });

  it.each([
    ['algorithm', 'we used the Louvain algorithm43 to cluster'],
    ['protocol', 'the single-cell protocol43 was used'],
    ['model', 'in a mouse model43 of the disease'],
  ])('lowercase label noun glued to a citation: %s', (_label, extra) => {
    expect(probe(extra, { startAt: 37 })).toEqual([[43]]);
  });
});

describe('C. round-bracket numeric papers', () => {
  function parenPaper(extra: string): { text: string; refStart: number } {
    const filler = Array.from({ length: 12 }, (_, i) => `Earlier observations pointed the same way in related settings (${i + 1}).`);
    const body = `${filler.slice(0, 6).join(' ')} ${extra} ${filler.slice(6).join(' ')}`;
    const text = `${body}\n\nReferences\n\n${refList(80)}`;
    return { text, refStart: text.indexOf('\n\nReferences') };
  }
  const parenProbe = (extra: string) => {
    const { text, refStart } = parenPaper(extra);
    const from = text.indexOf(extra);
    return detectNumericCitations(text, refStart)
      .filter(c => c.position.start >= from && c.position.start < from + extra.length)
      .map(c => c.citationNumbers as number[]);
  };

  it.each([
    ['word ending in n', 'and metabolic dysfunction (4, 5). The', [[4, 5]]],
    ['word ending in t', 'with a strong effect (14). The', [[14]]],
    ['word ending in d', 'which was confirmed (14). The', [[14]]],
    ['word ending in se', 'drives the immune response (14). The', [[14]]],
    ['word ending in m', 'shapes the epithelium (14). The', [[14]]],
    ['gene name ending in a digit', 'activation by IL-6 (14), then', [[14]]],
    ['lowercase label noun', 'shown in a murine model (14). The', [[14]]],
    ['word ending in a label tail', 'a marker called TAP (14). The', [[14]]],
  ])('cites after a %s', (_label, extra, expected) => {
    expect(parenProbe(extra)).toEqual(expected);
  });

  it.each([
    ['a lone n', 'the sample size n (14) was'],
    ['an equals sign', 'the value = (14) was'],
    ['a number', 'between 10 (14) units'],
    ['a capitalised label', 'as shown in Table (2) here'],
    ['SD', 'the spread SD (14) was'],
  ])('still skips after %s', (_label, extra) => {
    expect(parenProbe(extra)).toEqual([]);
  });

  it('glued gene digits are not linked in a round-bracket paper', () => {
    expect(parenProbe('the factor Foxo3 is induced (14). Also Irf1 and Gab2 matter')).toEqual([[14]]);
  });
});

describe('D. enumeration markers are not citations', () => {
  const enumProbe = (extra: string) => {
    const filler = Array.from({ length: 12 }, (_, i) => `Earlier observations pointed the same way in related settings (${i + 1}).`);
    const text = `${filler.slice(0, 6).join(' ')} ${extra} ${filler.slice(6).join(' ')}\n\nReferences\n\n${refList(80)}`;
    const from = text.indexOf(extra);
    return detectNumericCitations(text, text.indexOf('\n\nReferences'))
      .filter(c => c.position.start >= from && c.position.start < from + extra.length)
      .map(c => c.citationNumbers as number[]);
  };
  it.each([
    ['after a colon, capitalised', 'two limitations: (1) Similar methods exist, and (2) data are few.'],
    ['after a period', 'by three mechanisms. (1) Blocking the receptor helps.'],
    ['after a comma', 'the best hit, (2) with the highest score, wins.'],
    ['after "; and"', 'drugs; and (5) peptide inhibitors were tried.'],
    ['after a semicolon, capitalised', 'binding of STAT; (3) STAT dimers move.'],
  ])('%s', (_label, extra) => {
    expect(enumProbe(extra)).toEqual([]);
  });
  it('a citation followed by a word is still a citation', () => {
    expect(enumProbe('as shown in macrophages (14) and in cells (15).')).toEqual([[14], [15]]);
  });
});

describe('E. superscript square or cube after a variable or unit', () => {
  it.each([
    ['R²', 'The fit was good (R² = 0.81) overall.'],
    ['kg/m²', 'BMI above 30 kg/m² was the cut-off.'],
    ['cm²', 'an area of 4 cm² was used.'],
    ['x³', 'the term x³ dominates.'],
  ])('%s is not citation 2 or 3', (_label, text) => {
    expect(detectNumericCitations(text)).toEqual([]);
  });
  it('a superscript after a word is still a citation', () => {
    expect(detectNumericCitations('as the results² show').map(c => c.citationNumbers)).toEqual([[2]]);
  });
});

describe('F. Unicode superscript lists and position', () => {
  it('keeps the second member of a spaced list (results¹, ²)', () => {
    expect(detectNumericCitations('as the results¹, ² show').map(c => c.citationNumbers)).toEqual([[1, 2]]);
  });
  it('reads a superscript after a closing parenthesis', () => {
    expect(detectNumericCitations('the receptor (TLR4)³ binds').map(c => c.citationNumbers)).toEqual([[3]]);
  });
});

describe('G. long and reversed ranges are reported, not silently cut', () => {
  it('a range over 100 numbers is expanded in full and flagged', () => {
    const d = expandNumericRangeDetailed('1-150');
    expect(d.numbers.length).toBe(150);
    expect(d.issues.map(i => i.kind)).toEqual(['long-range']);
    expect(expandNumericRange('1-150').length).toBe(150);
  });
  it('a reversed range keeps both numbers and is flagged', () => {
    const d = expandNumericRangeDetailed('5-3');
    expect(d.numbers).toEqual([5, 3]);
    expect(d.issues.map(i => i.kind)).toEqual(['reversed-range']);
  });
  it('the bracket citation carries the flag', () => {
    const c = detectNumericCitations('prior work [5–3] agreed');
    expect(c[0].citationNumbers).toEqual([5, 3]);
    expect(c[0].numericIssues?.map((i: { kind: string }) => i.kind)).toEqual(['reversed-range']);
  });
});

describe('H. members above the reference count are flagged', () => {
  it('estimates the size of a numbered reference list', () => {
    const text = `Body.\n\nReferences\n\n${refList(42)}`;
    expect(estimateNumberedReferenceCount(text, text.indexOf('\n\nReferences'))).toBe(42);
    expect(estimateNumberedReferenceCount('No list here.', undefined)).toBeUndefined();
  });
  it('an extraction-glued member is dropped and reported; the rest stay', () => {
    const body = Array.from({ length: 6 }, (_, i) => `Prior work agreed [${i + 1}].`).join(' ') + ' Also [124133,140-147] here.';
    const text = `${body}\n\nReferences\n\n${refList(150)}`;
    const c = detectNumericCitations(text, text.indexOf('\n\nReferences')).find(x => x.raw.startsWith('[124133'));
    expect(c?.citationNumbers).toEqual([140, 141, 142, 143, 144, 145, 146, 147]);
    expect(c?.numericIssues?.map((i: { kind: string }) => i.kind)).toEqual(['member-implausible']);
  });
  it('a bracket member above the reference count is kept and flagged', () => {
    const body = Array.from({ length: 6 }, (_, i) => `Prior work agreed [${i + 1}].`).join(' ') + ' Also [160] here.';
    const text = `${body}\n\nReferences\n\n${refList(150)}`;
    const c = detectNumericCitations(text, text.indexOf('\n\nReferences')).find(x => x.raw === '[160]');
    expect(c?.citationNumbers).toEqual([160]);
    expect(c?.numericIssues?.map((i: { kind: string }) => i.kind)).toEqual(['member-above-reference-count']);
  });
});

describe('I. a quote before glued digits counts only as a closing quote after a word', () => {
  it('markup attribute values are not citations', () => {
    const text = '<table><tr><th colspan="2" style="x">Mean</th><td colspan="14" style="y">' +
      '</td></tr></table> and as reported earlier,12 the effect held.';
    const got = detectNumericCitations(text).flatMap(c => c.citationNumbers ?? []);
    expect(got).not.toContain(2);
    expect(got).not.toContain(14);
  });
  it('a closing quote after a word still carries a citation', () => {
    const text = 'what they called "loss framing"23 and "gain framing."24 Later work agreed.';
    const got = detectNumericCitations(text).flatMap(c => c.citationNumbers ?? []);
    expect(got).toEqual(expect.arrayContaining([23, 24]));
  });
});

describe('J. corpus-check regressions found before release (0.7.90)', () => {
  const nums = (text: string) => detectNumericCitations(text).flatMap(c => c.citationNumbers ?? []);
  it('"et al. (67)" is a citation, not an enumeration marker after a sentence end', () => {
    expect(nums('Landy et al. (67) tested five designs, and Huber et al. (68) examined three.'))
      .toEqual(expect.arrayContaining([67, 68]));
  });
  it('a backwards range in a code is not a citation: ISO-639-3, COSREC-2014-05, MEES-0512-1', () => {
    const got = detectNumericCitations(
      'We used ISO-639-3 codes, approval COSREC-2014-05 and a Yawasa MEES-0512-1 meter.',
    );
    expect(got.map(c => c.citationNumbers)).toEqual([]);
  });
  it('a backwards range in round brackets is not a citation', () => {
    expect(nums('the scores (5-3) and (9–2) differed')).toEqual([]);
  });
  it('a short lowercase word glued to an ascending list is a citation: "race44,45"', () => {
    expect(nums('faces of another race44,45. As perceived by observers.')).toEqual([44, 45]);
  });
  it('a name after "and" or "&" with a capitalised name before it: "Ramirez & Beilock23"', () => {
    const got = nums('The authors of Ramirez & Beilock23 argue that it held. Lee and Schwarz25 agreed.');
    expect(got).toEqual(expect.arrayContaining([23, 25]));
  });
});

describe('K. cross-model review findings (Sonnet, 2026-11-30), reproduced before fixing', () => {
  const nums = (text: string, refStart?: number) =>
    detectNumericCitations(text, refStart).flatMap(c => c.citationNumbers ?? []);
  const refs = '\n\nReferences\n' +
    Array.from({ length: 40 }, (_, i) => `${i + 1}. Author A. Title ${i + 1}. J Sci. 2001;1:1.`).join('\n');
  it('an abbreviated year range in brackets is not citation 20: "[2019–20]"', () => {
    expect(nums('during the season [2019–20] cases rose [3].')).toEqual([3]);
  });
  it('a long range running past 500 is a range of values even without a reference list: "[400–700] nm"', () => {
    expect(nums('light in the band [400–700] nm was used [5].')).toEqual([5]);
  });
  it('a range of more than 500 numbers is no citation at all: "[1–1000]" is not citation 1', () => {
    expect(nums('values in [1–1000] were scaled [5].')).toEqual([5]);
    expect(expandNumericRangeDetailed('1-1000').issues.map(i => i.kind)).toEqual(['range-too-long']);
  });
  it('digits followed by a decimal are a value: "weight72.5", "cluster5.2"', () => {
    expect(nums('the mean weight72.5 kg and in the cluster5.2 group.')).toEqual([]);
  });
  it('a plural acronym with a lowercase prefix is a word: "miRNAs12", "siRNAs33"', () => {
    expect(nums('regulated by miRNAs12 and lncRNAs14 and siRNAs33.')).toEqual(expect.arrayContaining([12, 14, 33]));
  });
  it('a survey year compound is not a citation list: "NHANES-2015-16"', () => {
    expect(nums('data from NHANES-2015-16 and NHIS-2018-19 surveys.')).toEqual([]);
  });
  it('abbreviated labels glued with a period are labels: "Figs.2–4", "Tab.2", "Sec.3"', () => {
    expect(nums('as shown in Figs.2–4 and Tab.2 and Sec.3 here.')).toEqual([]);
  });
  it('"refs." takes no backwards range and no part of a longer number', () => {
    expect(nums('as in refs. 5–3 and ref. 1999 shown.')).toEqual([]);
  });
  it('still reads a real "refs. 16,17"', () => {
    expect(nums('as in refs. 16,17 shown.')).toEqual([16, 17]);
  });
});

describe('L. round brackets touching digits are table cells or volume numbers (corpus check, 2026-11-30)', () => {
  const nums = (text: string) => detectNumericCitations(text).flatMap(c => c.citationNumbers ?? []);
  it('a table row of counts and percentages gives no citation', () => {
    expect(nums('Career stage Attending26 (52)13 (52)13 (52) Resident24 (48)12 (48)12 (48) Years median (IQR)3 (2-8)3 (2-7)3 (2-9) done'))
      .toEqual([]);
  });
  it('a running footer "Open.2024;7(10):e2440969" gives no citation', () => {
    expect(nums('Prior work (4) and more (5) and others (6). JAMA Network Open.2024;7(10):e2440969. doi')).not.toContain(10);
  });
  it('a real round-bracket citation still counts', () => {
    expect(nums('as shown before (4, 5). The model (12) and the response (13) held.')).toEqual(expect.arrayContaining([4, 5, 12, 13]));
  });
});

describe('M. the reference-count estimate survives labels lost in PDF extraction', () => {
  it('a list whose line-start labels thin out after 10 still estimates its length', () => {
    const present = [...Array.from({ length: 10 }, (_, i) => i + 1), 12, 14, 17, 20, 21, 25, 28, 30];
    const text = 'Body.\n\nReferences\n' + present.map(n => `${n}. Author A. Title. J Sci. 2001;1:1.`).join(' x\n') +
      '\n2016 A year at a line start.';
    expect(estimateNumberedReferenceCount(text, text.indexOf('\n\nReferences'))).toBe(30);
  });
});

describe('N. the decimal rule applies only to digits glued straight onto a word', () => {
  it('"cells.8.9 Decitabine" keeps citation 8, as v0.7.89 did', () => {
    const got = detectNumericCitations('differentiation of hematopoietic cells.8.9 Decitabine was used.')
      .flatMap(c => c.citationNumbers ?? []);
    expect(got).toContain(8);
  });
});

describe('O. a statistic or function name glued to its digit is not a citation (corpus check, 2026-11-30)', () => {
  // Invented superscript paper: real glued citations around each statistic token, so the
  // token's number fits the citations near it and only its name can exclude it.
  const body = (stat: string) =>
    'Exercise improves memory1. Breaks help children2. Effects vary by age3. ' +
    `The effect was large (F [1,30] = 8.33, ${stat} = 0.22) in adults4.`;
  for (const stat of ['eta2', 'chi2', 'log2', 'ln2', 'omega2', 'epsilon2', 'df2']) {
    it(`"${stat}" gives no citation 2`, () => {
      const cs = detectNumericCitations(body(stat));
      const hit = cs.filter(c => body(stat).slice(c.position.start - stat.length + 1, c.position.end) === stat);
      expect(hit).toEqual([]);
    });
  }
  it('real glued citations in the same text still count', () => {
    expect(detectNumericCitations(body('eta2')).flatMap(c => c.citationNumbers ?? [])).toEqual(expect.arrayContaining([1, 2, 3, 4]));
  });
});
