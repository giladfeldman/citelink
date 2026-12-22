/**
 * A narrative citation whose surname starts with a non-ASCII letter.
 *
 * Mechanism: the narrative patterns were anchored with `\b`, which knows only ASCII letters. It
 * finds no boundary between a space and "Š", so "Šimko et al. (2015)" was no citation at all
 * (and its reference read as uncited), and it finds one inside a name where an ASCII letter
 * meets another letter, so "Ševčíková et al. (2015)" was read as "číková et al. (2015)".
 * Members: each narrative form (one author, two, "et al.", possessive, "and colleagues") and
 * each initial letter below; the control is an ASCII surname. All names are invented.
 */
import { describe, it, expect } from '@jest/globals';
import { analyze } from '../src/index.js';

const apaRef = (authors: string, year: number, n: number) => `${authors} (${year}). A synthetic title about topic number ${n}. Journal of Synthetic Studies, ${10 + n}(2), ${100 + n}-${120 + n}.`;
const doc = (body: string, refs: string[]) => `Introduction\n\n${body}\n\nReferences\n\n${refs.join('\n\n')}\n`;
const firstAuthors = (text: string) => analyze(text).matches.map((m) => `${m.citation.authors?.[0]?.raw}|${m.status}`);

const NAMES = ['Ševčíková', 'Šimko', 'Čapek', 'Ålund', 'Østby', 'Łukasz', 'Đorđević', 'Émond', 'Öztürk', 'Smith'];

describe('narrative citation, surname with a non-ASCII initial', () => {
  it.each(NAMES)('%s et al. (2015) is read whole and linked', (name) => {
    const text = doc(`Prior work examined several samples. ${name} et al. (2015) further examined the question. Another view exists (Baker, 2018).`, [apaRef('Baker, T. R.', 2018, 1), apaRef(`${name}, T., Novak, P., & Kral, J.`, 2015, 2)]);
    expect(firstAuthors(text)).toEqual([`${name}|matched`, 'Baker|matched']);
  });
  it.each(NAMES)('%s (2015) is read whole and linked', (name) => {
    const text = doc(`Prior work examined several samples. As ${name} (2015) showed, the effect holds. Another view exists (Baker, 2018).`, [apaRef('Baker, T. R.', 2018, 1), apaRef(`${name}, T.`, 2015, 2)]);
    expect(firstAuthors(text)).toEqual([`${name}|matched`, 'Baker|matched']);
  });
  it.each(NAMES)('%s and Novak (2015) is read whole and linked', (name) => {
    const text = doc(`Prior work examined several samples. As ${name} and Novak (2015) showed, the effect holds. Another view exists (Baker, 2018).`, [apaRef('Baker, T. R.', 2018, 1), apaRef(`${name}, T., & Novak, P.`, 2015, 2)]);
    expect(firstAuthors(text)).toEqual([`${name}|matched`, 'Baker|matched']);
  });
  it.each(['Ce qui a été (2015) confirmé plus tard.', 'Dies wurde über (2019) hinaus gezeigt.'])('a lower-case word before a year in brackets is no citation: %s', (sentence) => {
    const text = doc(`Prior work examined several samples. ${sentence} Another view exists (Baker, 2018).`, [apaRef('Baker, T. R.', 2018, 1)]);
    expect(firstAuthors(text)).toEqual(['Baker|matched']);
  });
  it('control: a lower-case particle still starts a surname', () => {
    const text = doc('Prior work examined several samples. As van der Berg (2015) showed, the effect holds. Another view exists (Baker, 2018).', [apaRef('Baker, T. R.', 2018, 1), apaRef('van der Berg, T.', 2015, 2)]);
    expect(analyze(text).matches.map((m) => m.status)).toEqual(['matched', 'matched']);
  });
  it('a name is not started in its middle', () => {
    const text = doc('Prior work examined several samples. Ševčíková et al. (2015) further examined the question.', [apaRef('Ševčíková, T., Novak, P., & Kral, J.', 2015, 2)]);
    const raws = analyze(text).matches.map((m) => m.citation.raw);
    expect(raws).toEqual(['Ševčíková et al. (2015)']);
  });
});
