/**
 * d-c6df0b: a numbered list in running prose is not a set of citations, but numbered citations in
 * the same sentence still are. The FIRST list marker follows an ordinary word ("to (1) examine"), so
 * the clause-boundary rule missed it. Synthetic text, round-bracket numeric style.
 */
import { describe, it, expect } from '@jest/globals';
import { detectNumericCitations } from '../src/numericCitationDetector.js';

const REF = '\n\nReferences\n' + Array.from({ length: 30 }, (_, i) => `${i + 1}. Author A. Title ${i + 1}. J Test. 2001;${i + 1}:1-2.`).join('\n');
const nums = (body: string) =>
  detectNumericCitations(body + REF, body.length)
    .filter((c: any) => c.position.start < body.length)
    .map((c: any) => c.citationNumbers);

describe('a numbered list in prose is not cited', () => {
  const LISTS = [
    'The aims were to (1) examine memory, (2) test recall, and (3) compare groups.',
    'We aimed to (1) examine memory and (2) test recall.',
    'Participants were asked to (1) rate the item and then (2) recall it.',
    'This study had two aims: (1) to examine memory; (2) to test recall.',
    'We (1) examined memory and (2) tested recall.',
    'The protocol required staff to (1) record the dose; then (2) check the label.',
  ];
  for (const s of LISTS) it(s, () => expect(nums(s)).toEqual([]));
});

// "Studies (1) and (2) reported" and "a later cohort (2)" lose (2) to the older end-letter guard
// when a text has fewer than three round-bracket candidates; that is d-96edc9, not this rule.
describe('numbered citations in one sentence are still read', () => {
  const CITES: Array<[string, number[][]]> = [
    ['Prior studies (1) and later work (2) agree on this point.', [[1], [2]]],
    ['Memory declines with age (1, 2) in most samples.', [[1, 2]]],
    ['Memory declines with age (1), while recall slows in later life (2).', [[1], [2]]],
  ];
  for (const [s, want] of CITES) it(s, () => expect(nums(s)).toEqual(want));
});
