/**
 * A numbered entry printed after the one before on the same line opens at its number (0.7.96
 * corpus comparison).
 *
 * Mechanism: the splitter for entries run together cut at the next entry's first author, so the
 * printed number ("24.") stayed as the tail of the entry before. Once an accented initial counted
 * as an initial ("Özdemir Ç"), a list in a Royal Society paper lost the numbers of both entries and
 * its citations [23-25] went from linked to unverifiable. The number was left behind for every
 * name shape the splitter reads (plain letters too); only the accented case had hidden it.
 * Class: every opening shape the splitter takes (comma or bare initials, accented, particle
 * surname) × the number forms "24." and "24)". Controls: a volume before the opening that is not
 * the next number stays in the entry before; a list without numbers is unchanged.
 * Entries modelled on reference-list entries (bibliographic data only, titles shortened).
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const before = [
  '20. Berenstain J, Berenstain M. 2011 Saying please and thank you. 1st edn. New York, NY: Harper.',
  '21. Schieffelin BB, Ochs E. 1986 Language socialization across cultures. Cambridge, UK: Cambridge University Press.',
  '22. Jing-Schmidt Z. 2012 Maternal affective input in mother-child interaction. Chin. Lang. Discourse 3, 57-89. (doi:10.1075/cld.3.1.04jin)',
];
const after = '25. Cui X. 2012 A cross-linguistic study on expressions of gratitude. J. Lang. Teach. Res. 3, 753-760.';
const list = (glued: string) => `References\n\n${[...before, glued, after].join('\n')}\n`;
const glued = (ending: string, num: string, name: string) =>
  `23. Eisenstein M, Bodman JW. 1986 Expressions of gratitude by native and non-native speakers of English. Appl. Linguist. 7, 167-185.${ending} ${num} ${name}, Rezvani SA. 2010 Interlanguage pragmatics in action. Procedia Soc. Behav. Sci. 3, 194-202. (doi:10.1016/j.sbspro.2010.07.032)`;

const NAMES = ['Özdemir Ç', 'Ozdemir C', 'Ozdemir CA', 'Ozdemir, C.', 'Ozdemir C et al', 'de Vries C'];
const NUMS = ['24.', '24)'];
const ENDINGS = [' (doi:10.1093/applin/7.2.167)', ''];

describe('a numbered entry after the one before on the same line opens at its number', () => {
  const cells = NAMES.flatMap((n) => NUMS.flatMap((num) => ENDINGS.map((e) => [n, num, e] as const)));
  it.each(cells)('%s after %s (ending %j)', (name, num, ending) => {
    const refs = parseReferences(list(glued(ending, num, name)), 'vancouver');
    const i = refs.findIndex((r) => r.raw.startsWith('Eisenstein'));
    expect(i).toBeGreaterThanOrEqual(0);
    expect(refs[i].raw).not.toMatch(/\s24[.)]$/);
    expect(refs[i + 1].raw).toMatch(/^(?:24[.)]\s*)?(?:Özdemir|Ozdemir|de Vries)/);
    expect(refs[i].listNumberLost).toBeFalsy();
    expect(refs[i + 1].listNumberLost).toBeFalsy();
    expect(refs.map((r) => r.listNumber)).toEqual([20, 21, 22, 23, 24, 25]);
  });
});

describe('controls', () => {
  it('a volume that is not the next number stays in the entry before', () => {
    const t = list('23. Slovic P, Fischhoff B. 1982 Why study risk perception? A review of the psychometric paradigm across hazards and publics. Risk Anal. 236. Ozdemir C, Rezvani SA. 2010 Interlanguage pragmatics in action. Procedia Soc. Behav. Sci. 3, 194-202.');
    const refs = parseReferences(t, 'vancouver');
    const s = refs.find((r) => r.raw.startsWith('Slovic'));
    expect(s?.raw).toMatch(/Risk Anal\. 236\.$/);
    expect(refs.some((r) => r.raw.startsWith('Ozdemir C, Rezvani'))).toBe(true);
  });
  it('a list without numbers splits at the author as before', () => {
    const t = 'References\n\nEisenstein M, Bodman JW. 1986 Expressions of gratitude by native and non-native speakers of English. Appl. Linguist. 7, 167-185. (doi:10.1093/applin/7.2.167) Ozdemir C, Rezvani SA. 2010 Interlanguage pragmatics in action. Procedia Soc. Behav. Sci. 3, 194-202.\nCui X. 2012 A cross-linguistic study on expressions of gratitude. J. Lang. Teach. Res. 3, 753-760.\n';
    const refs = parseReferences(t, 'vancouver');
    expect(refs.map((r) => r.raw.slice(0, 10))).toEqual(['Eisenstein', 'Ozdemir C,', 'Cui X. 201']);
  });
});
