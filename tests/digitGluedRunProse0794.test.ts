/**
 * A narrative citation after a glued number earlier in its sentence ("used 2AFC items taken from
 * Koriat and Adiv (2011)") is read, 0.7.94 (found by the release corpus diff; the single-year form
 * was already lost in 0.7.93).
 *
 * Mechanism: the guard against index-numbered catalogue entries ("3Aguinis H, Vandenberg RJ
 * (2014)") walks left from a citation over letters, spaces and commas and drops the citation
 * when the walk ends at a digit. Prose words are letters too, so the walk crossed the sentence
 * back to "2AFC" and dropped a real citation. The run walked over must now be an author list:
 * a lowercase word other than "and" or a particle ends the guard.
 * Members: one author, two authors, a year list, "et al.". Controls: catalogue entries
 * (tests/tableNoteSourceIndex.test.ts holds the full set) are still dropped.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';

const read = (t: string) =>
  detectCitations(t).map((c) => `${c.authors.map((a: any) => a.normalized).filter((n: string) => n !== 'et al').join(';')}/${c.year}`);

describe('a glued number earlier in the sentence does not drop the citation', () => {
  it.each([
    ['one author', 'We used 2AFC items taken from Koriat (2011). Next', ['koriat/2011']],
    ['two authors', 'We used 2AFC items taken from Koriat and Adiv (2011). Next', ['koriat;adiv/2011']],
    ['a year list', 'We used 2AFC items taken from Koriat and Adiv (2011, 2012). Next', ['koriat;adiv/2011', 'koriat;adiv/2012']],
    ['et al.', 'We used 2AFC items as in Lee et al. (2015). Next', ['lee/2015']],
  ])('%s', (_n, text, want) => expect(read(text as string)).toEqual(want));
});

describe('controls: index-numbered catalogue entries are still dropped', () => {
  it.each([
    ['a capitalised entry', 'Notes: Sources: 3Aguinis and Vandenberg (2014), 7Aram and Salipante (2003).'],
    ['a particle entry', 'Table 1 notes. 89van Aken (2004) Management research.'],
  ])('%s', (_n, text) => expect(read(text)).toEqual([]));
});
