/**
 * References that share a first author and year are told apart by the other authors, 0.7.91.
 *
 * Mechanism: when two references have the same first author and year, the matcher scored
 * them equally and list order picked the link. The named co-authors in "Tao, Tamura, Mello,
 * et al. 2020" were checked only as "at least half found", which both "Tao, Tamura, Kumar"
 * and "Tao, Tamura, Mello, Kumar" pass, and not at all against a reference written with "et
 * al." ("Sung W, Ackerman MS, et al. 2012"). Class members: an et-al citation naming
 * co-authors against full and against truncated reference lists, in either list order, and a
 * one-author citation against a one-author and a multi-author reference of the same year.
 * Controls: the two-author path (already exact) and a true duplicate (two identical keys
 * still link, as before).
 */
import { describe, it, expect } from '@jest/globals';
import { analyze } from '../src/index.js';

function linkFor(body: string, refs: string[], who: RegExp): string | undefined {
  const text = `Introduction\n\n${body}\n\nReferences\n\n${refs.join('\n\n')}\n`;
  const r = analyze(text);
  const m = r.matches.find((x) => who.test(x.citation.raw));
  return m?.reference?.raw.replace(/\s+/g, ' ').slice(0, 40);
}

const TAO_KUMAR = 'Tao Q, Tamura K, Kumar S. 2020. Efficient methods for dating evolutionary divergences. In: Ho S, editor. The molecular evolutionary clock. Cham: Springer. p. 197-219.';
const TAO_MELLO = 'Tao Q, Tamura K, Mello B, Kumar S. 2020. Reliable confidence intervals for RelTime estimates of evolutionary divergence times. Mol Biol Evol. 37(1):280-290.';
const SUNG_ACK = 'Sung W, Ackerman MS, et al. 2012. Drift-barrier hypothesis and mutation-rate evolution. Proc Natl Acad Sci USA. 109(45):18488-18492.';
const SUNG_TUCK = 'Sung W, Tucker AE, et al. 2012. Extraordinary genome stability in the ciliate Paramecium tetraurelia. Proc Natl Acad Sci USA. 109(47):19339-19344.';
const LEE_SOLO = 'Lee, J. (2015). Memory and decision making in older adults. Psychology and Aging, 30(2), 100-110.';
const LEE_DUO = 'Lee, J., & Park, S. (2015). Numeracy and risk perception across cultures. Journal of Behavioral Decision Making, 28(4), 300-312.';

describe('same first author and year: the other authors decide the link', () => {
  for (const order of ['wrong first', 'right first'] as const) {
    it(`et al. with named co-authors, full reference lists (${order})`, () => {
      const refs = order === 'wrong first' ? [TAO_KUMAR, TAO_MELLO] : [TAO_MELLO, TAO_KUMAR];
      const got = linkFor('Divergence times can be dated (Tao, Tamura, Mello, et al. 2020).', refs, /Mello/);
      expect(got).toContain('Mello B');
    });
    it(`et al. with a named co-author, references written "et al." (${order})`, () => {
      const refs = order === 'wrong first' ? [SUNG_ACK, SUNG_TUCK] : [SUNG_TUCK, SUNG_ACK];
      const got = linkFor('Genomes can be stable (Sung, Tucker, et al. 2012).', refs, /Tucker/);
      expect(got).toContain('Tucker AE');
    });
    it(`one-author citation prefers the one-author reference (${order})`, () => {
      const refs = order === 'wrong first' ? [LEE_DUO, LEE_SOLO] : [LEE_SOLO, LEE_DUO];
      const got = linkFor('Memory declines with age (Lee, 2015).', refs, /Lee/);
      expect(got).toContain('Memory and decision');
    });
  }

  it('control: a two-author citation links to the two-author reference', () => {
    const got = linkFor('Numeracy matters (Lee & Park, 2015).', [LEE_SOLO, LEE_DUO], /Park/);
    expect(got).toContain('Park, S.');
  });

  it('et al. naming co-authors in the order of the shorter reference links to it (positional)', () => {
    const got = linkFor('Divergence times can be dated (Tao, Tamura, Kumar, et al. 2020).', [TAO_MELLO, TAO_KUMAR], /Kumar/);
    expect(got).toContain('Tamura K, Kumar S');
  });
});
