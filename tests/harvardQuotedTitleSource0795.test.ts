/**
 * A journal after a quoted title, 0.7.95 (d-8bb069).
 *
 * Mechanism: the journal, volume and pages were read only from locator shapes with a bare page
 * range; a reference whose pages carry "pp." after a space-separated volume, or whose volume and
 * number carry "vol." and "no." labels, matched no shape, so the source, volume and pages were
 * left empty.
 * Class members: "Journal of Ed 9, pp. 1-9"; "Journal, vol. 9, pp. 1-9"; "Journal, vol. 9, no. 2,
 * pp. 1-9"; "issue 2" for "no. 2"; single and curly quotes around the title. Controls: an APA
 * comma locator and a quoted title with "9(2), pp." (read before), and a proceedings' year before
 * "pp." that is not a volume.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const one = (line: string) => {
  const refs = parseReferences(`References\n\n${line}\n`, 'harvard');
  expect(refs).toHaveLength(1);
  const r: any = refs[0];
  return { source: r.source, volume: r.volume, issue: r.issue, pages: r.pages };
};

const CASES: Array<[string, string, Record<string, string | undefined>]> = [
  ['pp. after a bare volume', 'Smith, J. (2010) "Title of the paper." Journal of Ed 9, pp. 1-9.',
    { source: 'Journal of Ed', volume: '9', issue: undefined, pages: '1-9' }],
  ['vol. label', 'Smith, J. (2010) "Title of the paper," Journal of Education, vol. 9, pp. 1-9.',
    { source: 'Journal of Education', volume: '9', issue: undefined, pages: '1-9' }],
  ['vol. and no. labels', 'Smith, J. (2010) "Title of the paper," Journal of Education, vol. 9, no. 2, pp. 1-9.',
    { source: 'Journal of Education', volume: '9', issue: '2', pages: '1-9' }],
  ['vol. and issue labels, single quotes', "Smith, J. (2010) 'Title of the paper', Journal of Education, vol. 9, issue 2, pp. 1-9.",
    { source: 'Journal of Education', volume: '9', issue: '2', pages: '1-9' }],
  ['curly quotes, pp. after a bare volume', 'Smith, J. (2010) “Title of the paper.” Journal of Ed 9, pp. 1-9.',
    { source: 'Journal of Ed', volume: '9', issue: undefined, pages: '1-9' }],
  ['control: 9(2), pp.', 'Smith, J. (2010) “Title of the paper.” Journal of Ed 9(2), pp. 1-9.',
    { source: 'Journal of Ed', volume: '9', issue: '2', pages: '1-9' }],
  ['control: comma locator', "Smith, J. (2010) 'Title of the paper', Journal of Education, 9(2), pp. 1-9.",
    { source: 'Journal of Education', volume: '9', issue: '2', pages: '1-9' }],
];

describe('a quoted title keeps the journal, volume, number and pages after it', () => {
  for (const [name, line, want] of CASES) it(name, () => expect(one(line)).toEqual(want));
  it('control: a proceedings year before pp. is not a volume', () => {
    expect(one('Smith, J. and Lee, K. (2019) "A paper," in Proc. of the Conf., 2019, pp. 123-130.').volume).toBeUndefined();
  });
});
