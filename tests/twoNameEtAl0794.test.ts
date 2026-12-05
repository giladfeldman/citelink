/**
 * "Name, Name et al. (year)": two authors before "et al." are both kept; a prose word before
 * "Name et al." is dropped, 0.7.94 (d-dd6437). Sentences are invented around name shapes seen
 * in the corpus.
 *
 * Mechanism: the reading that drops a lead-in word before "Name et al. (year)" (added for
 * "Further, Pytlik et al. (2020)") dropped any capitalised word followed by a comma, so the
 * first of two authors was lost ("Murray, Holmes et al. (2009)" read as Holmes; about 35
 * citations in the corpus diff). The word is now dropped only when it reads as prose: a
 * place or group, a named-thing noun (Theory, Survey, Introduction), an adverb, a hyphenated
 * label, or a word after a determiner or after another capitalised non-citing word.
 * Members kept (both authors): after a preposition, after a verb, in a findings clause, and
 * with a study pointer after the year. Members dropped (lead-in only): sentence adverbs,
 * places, named things, a hyphenated scale name, a two-word place.
 * Known trade-off: a lowercase word before a place ("of Xenopus, Roco et al.") keeps the place
 * as an author, as 0.7.93 did.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';

const read = (t: string) => detectCitations(t).map((c) => c.authors.map((a: any) => a.normalized).filter((n: string) => n !== 'et al').join(';') + '/' + c.year);

describe('two authors before et al. are both kept', () => {
  it.each([
    ['As in Murray, Holmes et al. (2009), we did it.', 'murray;holmes/2009'],
    ['Following Tullis, Braverman et al. (2014), we did it.', 'tullis;braverman/2014'],
    ['Our findings align with those of Wojciszke, Bazinska et al. (1998, Study 4) and others.', 'wojciszke;bazinska/1998'],
    ['This replicates Griskevicius, Delton et al. (2011) in a new sample.', 'griskevicius;delton/2011'],
  ])('%s', (text, want) => expect(read(text)).toEqual([want]));
});

describe('a prose word before Name et al. is not an author', () => {
  it.each([
    ['Further, Pytlik et al. (2020) found it.', 'pytlik/2020'],
    ['Relatedly, Robertson et al. (2020) found it.', 'robertson/2020'],
    ['While in Spain, Trujillo et al. (2016) found it.', 'trujillo/2016'],
    ['Working in Thailand, Somchai et al. (2018) found it.', 'somchai/2018'],
    ['In their Approach Inhibition Theory, Keltner et al. (2003) argued it.', 'keltner/2003'],
    ['Using data from the World Values Survey, Hornsey et al. (2018) found it.', 'hornsey/2018'],
    ['In their Introduction, Rasinski et al. (2005) described it.', 'rasinski/2005'],
    ['Using the SQ-Short, Wheelwright et al. (2006) measured it.', 'wheelwright/2006'],
    ['In New Zealand, Sibley et al. (2011) found it.', 'sibley/2011'],
  ])('%s', (text, want) => expect(read(text)).toEqual([want]));
});

/** A surname that is also a sentence connector ("Overall", "Still") right before "et al." or
 *  "and Name (year)" is the author; it was dropped, or read with the prose word before it as a
 *  first author ("Equally, Overall et al." gave "equally"). A connector before "et al." with no
 *  name ("Recently et al.") stays rejected. 0.7.94 corpus diff. */
describe('a connector that is also a surname is read as the author', () => {
  it.each([
    ['x. Overall et al. (2003) maintain y', 'overall/2003'],
    ['x. Equally, Overall et al. (2003) maintain y', 'overall/2003'],
    ['x. Equally, Still et al. (2010) argue y', 'still/2010'],
    ['x. However, Overall and Fletcher (2003) found y', 'overall;fletcher/2003'],
  ])('%s', (text, want) => expect(read(text)).toEqual([want]));
  it('control: "Recently et al." is not a citation', () => expect(read('Recently et al. (2021) found it.')).toEqual([]));
});
