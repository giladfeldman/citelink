/**
 * An author-year paper that cites mostly in `;`-bundles is not "no author-year evidence", 0.7.91.
 *
 * Mechanism: the style paren counters see only a paren that holds one citation, so
 * "(Dane & Pratt, 2007; Hogarth, 2010)" counts zero. The 0.7.91 stray rule (at most 2
 * author-year citations + numbered list + 10x numeric) and the plain-digit rival in the
 * narrative veto trusted that count, and a real APA paper (2 counted, 47 detected) was read as
 * numeric (corpus check before release). Both rules now also read a member-level count.
 * Class members: bundles led by an `&` pair, an `and` pair, an et-al member, a single author.
 * Control: the same paper without its bundles (2 author-year citations) is still numeric.
 * Invented names and titles.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitationStyle } from '../src/citationStyleDetector.js';

const NAMES = ['Orvik', 'Belcan', 'Dravet', 'Hessel', 'Pirlo', 'Quandt', 'Rasko', 'Talmer', 'Ussing', 'Vardo', 'Welkin', 'Yarrow'];

function paper(bundle: (i: number) => string | null): string {
  const body: string[] = [];
  for (let i = 0; i < 12; i += 2) {
    const b = bundle(i);
    if (b) body.push(`Earlier work found this pattern ${b}.`);
  }
  body.push('One study reported it (Orvik, 2015). Another also did (Belcan, 2016).');
  for (let i = 0; i < 8; i++) body.push(`As ${NAMES[i]} (20${10 + i}) showed, the effect held in sample${i + 2} and condition${i + 12}.`);
  for (let i = 0; i < 26; i++) body.push(`Participants rated item${i + 3} and scale${i + 20} on a seven-point scale.`);
  const refs = NAMES.map((n, i) => `${i + 1}. ${n}, A. (20${10 + i}). A fictional title. Journal of Tests, ${i + 1}, 1-9.`);
  return `Introduction\n\n${body.join('\n')}\n\nReferences\n\n${refs.join('\n')}\n`;
}

const n = (i: number) => NAMES[i % 12];

describe('bundled author-year citations count as author-year evidence', () => {
  it.each([
    ['& pair leads', (i: number) => `(${n(i)} & ${n(i + 1)}, 20${10 + i}; ${n(i + 3)}, 20${11 + i})`],
    ['and pair leads', (i: number) => `(${n(i)} and ${n(i + 1)}, 20${10 + i}; ${n(i + 3)}, 20${11 + i})`],
    ['et al. member', (i: number) => `(${n(i)} et al., 20${10 + i}; ${n(i + 3)} et al., 20${11 + i})`],
    ['single authors', (i: number) => `(${n(i)}, 20${10 + i}; ${n(i + 3)}, 20${11 + i}; ${n(i + 5)}, 2009)`],
  ])('%s: the paper stays author-year', (_name, bundle) => {
    expect(detectCitationStyle(paper(bundle)).paradigm).toBe('author-year');
  });

  it('control: without the bundles (2 author-year citations) the stray rule still reads numeric', () => {
    expect(detectCitationStyle(paper(() => null)).paradigm).toBe('numeric');
  });

  it('control: publisher-year parens in the reference list are not body citations', () => {
    const t = paper(() => null).replace(/Journal of Tests, (\d+), 1-9\./g, 'In Fictional Handbook (Orvik Press, 20$1).');
    expect(t).toContain('(Orvik Press, 201)');
    expect(detectCitationStyle(t).paradigm).toBe('numeric');
  });
});
