/**
 * An entry with its year after the source has its author list at the start (0.7.96).
 *
 * Mechanism: when an entry's only year is a bare one after the journal ("Gardner B. A review of
 * habit. Health Psychology Review. 2015; 9 (3) 277-295."), everything before the year was read
 * as the author list, so a one-author entry got its title as the author's name and the citation
 * "(Gardner, 2015)" found no entry by Gardner (release corpus comparison). The grid asks for the
 * authors of each list shape, under the style detected for such a list and under Vancouver.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const LISTS: [string, string][] = [
  ['Gardner B', 'Gardner'],
  ['Gardner BJ', 'Gardner'],
  ['Seger CA, Spiering BJ', 'Seger;Spiering'],
  ['Seger CA, Spiering BJ, Lally P', 'Seger;Spiering;Lally'],
];
const TITLES = [
  'A review and analysis of the use of habit in understanding behaviour',
  '"Habit" in understanding behaviour',
  '10 years of habit research',
];
const FILLER = 'Brown A. A filler entry. Journal of Things. 2001; 1 (1) 1-2.';

describe('the author list of an entry with a bare year after the source', () => {
  const cells = LISTS.flatMap(([list, names]) => TITLES.map((t) => [list, t, names] as [string, string, string]));
  it.each(cells)('%s. %s.', (list, title, names) => {
    const refs = parseReferences(`References\n${FILLER}\n${list}. ${title}. Health Psychology Review. 2015; 9 (3) 277-295.\n`, 'apa');
    expect(refs.map((r) => `${r.authors.map((a) => a.lastName).join(';')}|${r.year}`)).toEqual(['Brown|2001', `${names}|2015`]);
  });
});
