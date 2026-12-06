/**
 * A list member whose author list holds a name the surname grammar does not read is kept whole,
 * not cut down to its last authors as if the first names were prose, 0.7.94 (d-dd6437 follow-up,
 * found by the release corpus diff). Names are from that diff; sentences are invented.
 *
 * Mechanism: the prose lead-in cut ("reviewed by Barr et al. 2005") cut wherever the rest read as
 * a citation and the part cut off held a lowercase word. A lowercase token inside an author list
 * counted as that word: a name joined to a capital ("vanderMolen", "de-Wit"), a name after a
 * capitalised particle ("De keersmaecker"), a name whose capital was lost in extraction
 * ("luzzini"). The APA reader then dropped the member; the Harvard reader, which had no prose
 * check at all, read only its last authors ("Band & Bashore").
 * Members: each shape, in both readers. Controls: real prose lead-ins are still cut in both
 * readers ("reviewed by", "package geomorph,", "respiration, see").
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const read = (detect: (t: string) => any[], t: string) =>
  detect(t).map((c) => `${c.authors.map((a: any) => a.normalized).filter((n: string) => n !== 'et al').join(';')}/${c.year}`);

const MEMBERS: Array<[string, string, string]> = [
  ['a name joined to a capital', 'x (Diamond & Gilbert, 1989; Ridderinkhof, vanderMolen, Band, & Bashore, 1997) y', 'ridderinkhof;vandermolen;band;bashore/1997'],
  ['a hyphen into a capital', 'x (e.g., Belayachi & Linden, 2010; Jones, de-Wit, Fernyhough, & Meins, 2008) y', 'jones;dewit;fernyhough;meins/2008'],
  ['a capital lost in extraction', 'x (e.g., Gaertner, luzzini, Witt, & Orifla, 2006; Lickel et al., 2000) y', 'gaertner;luzzini;witt;orifla/2006'],
  ['a lowercase name after a capitalised particle', 'x (see also Dhont & Van Hiel, 2011; De keersmaecker, Van Assche, & Roets, 2016; Kauff et al., 2013) y', 'de keersmaecker;van assche;roets/2016'],
];

describe('APA: the whole member is read', () => {
  it.each(MEMBERS)('%s', (_n, text, want) => expect(read(detectCitations, text)).toContain(want));
});

describe('Harvard: the member is never cut down to its last authors', () => {
  it.each(MEMBERS)('%s', (_n, text, want) => {
    const last = want.split('/')[0].split(';').slice(-2).join(';');
    expect(read(detectHarvardCitations, text).some((r) => r.startsWith(`${last}/`))).toBe(false);
  });
});

// 0.7.95: a two-word surname inside a parenthesis keeps both words in both readers (it was keyed
// by its last word in 0.7.94; a reference lists it as "Levy Karin, E.").
describe('a two-word surname reads the same in both readers (both words, since 0.7.95)', () => {
  it.each([
    ['before et al., no comma', 'x (Novák Vanclová et al. 2020) y', 'novak vanclova/2020'],
    ['after a term, list member', 'x MetaEuk (Levy Karin et al. 2020); 4) a workflow', 'levy karin/2020'],
  ])('%s', (_n, text, want) => {
    expect(read(detectCitations, text)).toContain(want);
    expect(read(detectHarvardCitations, text)).toContain(want);
  });
});

describe('controls: prose before the authors is still cut', () => {
  it.each([
    ['reviewed by', 'x (Kraytsberg et al. 2004; reviewed by Barr et al. 2005) y', 'barr/2005'],
    ['a lowercase phrase and a comma', 'x (package geomorph, Adams and Otarola-Castillo 2013) y', 'adams;otarolacastillo/2013'],
    ['a lone lowercase word first', 'x (respiration, see Chown, 2002, for examples in insects) y', 'chown/2002'],
  ])('%s', (_n, text, want) => {
    expect(read(detectCitations, text)).toContain(want);
    expect(read(detectHarvardCitations, text)).toContain(want);
  });
});
