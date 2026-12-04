/**
 * Catastrophic backtracking in the case-insensitive Harvard paren patterns (found before the
 * 0.7.91 release by the reject-count corpus check: one APA paper never finished).
 *
 * Mechanism: 0.7.91 let a surname carry one inner capital ("McCullough"), as an optional
 * `[A-Z][a-z]+` after `[a-z]+`. Under the `i` flag both parts match any letter, so every word
 * can be split many ways, and a paren holding a comma list of plain words made the matcher try
 * every combination: about ten times slower per word. The same held for the duplicated particle
 * lists ("Van" and "van" both matching "van" under `i`). Class: every `i` pattern built from the
 * surname pieces (single, twoAuthor, threeAuthor, etAl, singleWithPage); each is exercised below
 * by a paren shape that reaches it. The case-sensitive member and narrative patterns keep the
 * inner capital and are timed as controls.
 * Invented text.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';
import { detectCitations } from '../src/citationDetector.js';

const WORDS = ['participants', 'conditions', 'measurement', 'questionnaire', 'experimental',
  'manipulation', 'replication', 'hypotheses', 'preregistered', 'statistical', 'directional'];
const list = (n: number) => WORDS.slice(0, n).join(', ');
const timed = (f: () => unknown): number => { const t0 = Date.now(); f(); return Date.now() - t0; };

describe('Harvard paren patterns run in linear time on long word lists', () => {
  // Each detector's first call pays a one-time setup; time the word lists, not it.
  beforeAll(() => {
    detectHarvardCitations('Prior work agrees (Smith 2001). More text.');
    detectCitations('Prior work agrees (Smith, 2001). More text.');
  });
  it.each([
    ['comma list, no year', `In this study (${list(11)}) were reported.`],
    ['comma list then "and"', `In this study (${list(11)} and controls) were reported.`],
    ['comma list then a year-like number', `In this study (${list(11)} and controls 20) were reported.`],
    ['particles', `In this study (${WORDS.slice(0, 11).map((w) => `van der ${w}`).join(', ')}) were reported.`],
    ['et al. shape', `In this study (${list(11)} et al) were reported.`],
    ['page shape', `In this study (${list(11)} 2001, p) were reported.`],
  ])('%s: under one second', (_name, t) => {
    expect(timed(() => detectHarvardCitations(t))).toBeLessThan(1000);
  });
  it('control: the APA detector on the same text', () => {
    expect(timed(() => detectCitations(`In this study (${list(11)}) were reported.`))).toBeLessThan(1000);
  });
});

describe('the fix keeps what the patterns read', () => {
  it.each([
    ['(McCullough 2001)', 'mccullough|2001'],
    ["(O'Leary 2001)", "o'leary|2001"],
    ['(van der Berg 2001)', 'van der berg|2001'],
    ['(De La Cruz 2001)', 'de la cruz|2001'],
    ['(Lee, Kim, and McCullough 2001)', 'lee+kim+mccullough|2001'],
    ['(DeLong and van Dijk 2001)', 'delong+van dijk|2001'],
    ['(MacArthur et al. 2001)', 'macarthur|2001'],
  ])('%s', (paren, key) => {
    const cs = detectHarvardCitations(`Shown before ${paren} in a study.`);
    expect(cs.map((c) => `${c.authors.filter((a) => !a.isEtAl).map((a) => a.normalized.toLowerCase()).join('+')}|${c.year}`)).toEqual([key]);
  });
});
