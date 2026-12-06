/**
 * The paper's own DOI in its page footers, 0.7.95 (corpus diff 2026-12-06; present in 0.7.94).
 *
 * A footer that prints the paper's own DOI on every page ("PLOS ONE | https://doi.org/10.1371/x
 * July 11, 2024 3 / 15", a bare "10.3389/fpsyg.2023.1221005" under each page, "Please cite this
 * article as: ... http://dx.doi.org/10.1016/x") was read as a citation given by DOI. Where a copy of
 * the footer sat inside the reference list, the reference it interrupted took the DOI, and every
 * footer in the body was then linked to that reference (a book with no DOI). Members of the class:
 * the footer as a citation, the footer's DOI on a reference, the footer read as a reference of its
 * own, and the footer joined into the middle of a reference line.
 * Controls: a DOI cited once in the body is still a citation; no footer means no own DOI; a DOI
 * repeated in different sentences is no footer; a footer only at the end is no footer.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';
import { detectDoiCitations, ownDoiOfPaper, maskOwnDoiFooters } from '../src/doiCitationDetector.js';

const PLOS = (n: number) => `PLOS ONE | https://doi.org/10.1371/journal.pone.0298503 July 11, 2024 ${n} / 15`;
const page = (n: number, footer: string) =>
  `Paragraph ${n} of the study reports what was found and how (Lee, 2001).\n${footer}\n\f`;

function read(text: string) {
  const refs = parseReferences(text, 'apa');
  return { refs, cites: detectDoiCitations(text, refs, text.indexOf('References')) };
}

const plosPaper =
  [1, 2, 3].map((n) => page(n, PLOS(n))).join('') +
  'References\n\n' +
  'Lee, A. (2001). First study. Journal of X, 3, 1-9. https://doi.org/10.1111/aaa.01\n\n' +
  'Brown, C. (2010). A book about decisions. New York: Academic Press.\n' +
  `${PLOS(14)}\n\f` +
  'Kim, B. (2002). Second study. Journal of Y, 4, 1-9.\n';

const frontiersPaper =
  [1, 2, 3].map((n) => page(n, '10.3389/fpsyg.2023.1221005')).join('') +
  'References\n\n' +
  'Lee, A. (2001). First study. Journal of X, 3, 1-9. https://doi.org/10.1111/aaa.01\n\n' +
  'Brown, C. (2010). A book about decisions. New York: Academic Press.\n' +
  '10.3389/fpsyg.2023.1221005\n\f' +
  'Kim, B. (2002). Second study. Journal of Y, 4, 1-9.\n';

const ELS =
  'Please cite this article as: Rom, S.C., et al., Judging those who judge, Journal of Experimental Social Psychology (2016), http://dx.doi.org/10.1016/j.jesp.2016.09.007';
const elsevierPaper =
  [1, 2, 3].map((n) => page(n, ELS)).join('') +
  'References\n\n' +
  'Lee, A. (2001). First study. Journal of X, 3, 1-9. https://doi.org/10.1111/aaa.01\n\n' +
  `Judd, C. M. (2005). Fundamental dimensions of social judgment: Understanding judgments of ${ELS} S.C. Rom et al. / Journal\n\f` +
  'competence and warmth. Journal of Z, 89, 899-914.\n\n' +
  'Kim, B. (2002). Second study. Journal of Y, 4, 1-9.\n';

describe('the own DOI is read from the footer', () => {
  it('PLOS footer with page numbers', () => expect(ownDoiOfPaper(plosPaper)).toBe('10.1371/journal.pone.0298503'));
  it('Frontiers bare DOI line', () => expect(ownDoiOfPaper(frontiersPaper)).toBe('10.3389/fpsyg.2023.1221005'));
  it('Elsevier "Please cite" footer', () => expect(ownDoiOfPaper(elsevierPaper)).toBe('10.1016/j.jesp.2016.09.007'));
});

describe('the footer is no citation and gives no reference its DOI', () => {
  for (const [label, text, own] of [
    ['PLOS', plosPaper, '10.1371/journal.pone.0298503'],
    ['Frontiers', frontiersPaper, '10.3389/fpsyg.2023.1221005'],
    ['Elsevier', elsevierPaper, '10.1016/j.jesp.2016.09.007'],
  ] as const) {
    it(`${label}: no DOI citation of the own DOI`, () => {
      expect(read(text).cites.filter((c) => c.doi?.toLowerCase() === own)).toEqual([]);
    });
    it(`${label}: no reference carries the own DOI`, () => {
      expect(read(text).refs.filter((r) => r.doi?.toLowerCase() === own).map((r) => r.raw)).toEqual([]);
    });
    it(`${label}: no reference is the footer`, () => {
      expect(read(text).refs.filter((r) => /PLOS ONE \||Please cite|^\s*10\.3389/.test(r.raw ?? '')).map((r) => r.raw)).toEqual([]);
    });
  }
  it('Elsevier: the copy joined into a reference line is masked', () => {
    const judd = read(elsevierPaper).refs.find((r) => /^Judd/.test(r.raw ?? ''));
    expect(judd?.raw).not.toMatch(/Please cite/);
  });
});

describe('controls', () => {
  it('a DOI cited once in the body is still a citation, footers or not', () => {
    const body = 'As shown in https://doi.org/10.1111/aaa.01 the effect holds.\n';
    for (const text of [body + plosPaper, body + frontiersPaper]) {
      expect(read(text).cites.map((c) => c.doi)).toEqual(['10.1111/aaa.01']);
    }
  });
  it('no repeated footer: no own DOI, text unchanged', () => {
    const text = 'See https://doi.org/10.1111/aaa.01 here.\n\nReferences\n\nLee, A. (2001). T. J, 3, 1-9.\n';
    expect(ownDoiOfPaper(text)).toBeUndefined();
    expect(maskOwnDoiFooters(text)).toBe(text);
  });
  it('a DOI repeated in different sentences is no footer', () => {
    const text = [
      'The data are at https://doi.org/10.5281/zenodo.1234 for the first study.',
      'We reanalysed https://doi.org/10.5281/zenodo.1234 with new code.',
      'Materials: https://doi.org/10.5281/zenodo.1234 (all of them).',
    ].join('\n');
    expect(ownDoiOfPaper(text)).toBeUndefined();
  });
  it('a footer only after the first 8,000 characters is no footer', () => {
    const text = 'x'.repeat(9000) + '\n' + [1, 2, 3].map((n) => PLOS(n)).join('\n');
    expect(ownDoiOfPaper(text)).toBeUndefined();
  });
  it('a bare DOI footer never masks another DOI that shares its digits pattern', () => {
    const text = frontiersPaper + 'Other, D. (2020). T. Frontiers, 1. 10.3389/fpsyg.2020.0000001\n';
    expect(maskOwnDoiFooters(text)).toContain('10.3389/fpsyg.2020.0000001');
  });
});

describe('the own DOI joined into an entry (second-model review, 2026-12-06)', () => {
  const glued =
    [1, 2, 3].map((n) => page(n, '10.3389/fpsyg.2023.1221005')).join('') +
    'References\n\n' +
    'Compas, B. E. (2017). Coping, emotion regulation, and psychopathology: 10.3389/fpsyg.2023.1221005 a meta-analytic review. Psychol. Bull. 143, 939-991. doi: 10.1037/bul0000110\n\n' +
    'Other, D. (2020). A study. Front. Psychol. 11, 1. doi: 10.3389/fpsyg.2023.12210051\n\n' +
    'Lee, A. (2001). First study. Journal of X, 3, 1-9.\n';
  it('the entry keeps its own DOI and its title loses the footer DOI', () => {
    const compas = parseReferences(glued, 'apa').find((r) => /^Compas/.test(r.raw ?? ''));
    expect(compas?.doi).toBe('10.1037/bul0000110');
    expect(compas?.raw).not.toContain('10.3389/fpsyg.2023.1221005');
  });
  it('a longer DOI that starts with the own DOI is not touched', () => {
    expect(maskOwnDoiFooters(glued)).toContain('10.3389/fpsyg.2023.12210051');
    expect(maskOwnDoiFooters(elsevierPaper + 'X, Y. (2017). T. doi: 10.1016/j.jesp.2016.09.0071\n')).toContain('10.1016/j.jesp.2016.09.0071');
  });
});

describe('known limit (README): an identical DOI line under three tables reads as the own DOI', () => {
  it('a data DOI note repeated three times early in the text is taken as the own DOI', () => {
    const text = [1, 2, 3].map((n) => `Table ${n}. Results.\nData: https://doi.org/10.5061/dryad.abc12\n`).join('\n');
    expect(ownDoiOfPaper(text)).toBe('10.5061/dryad.abc12');
  });
});
