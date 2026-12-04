/**
 * d-27831a: a Vancouver title that ends in '?' or '!' lost the mark, or ran on into the journal
 * ('Does memory shape choice? J Test Methods'). The title ends at its own mark when a journal and a
 * year follow, for every journal shape. Synthetic references.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const first = (line: string) => (parseReferences(`References\n${line}\n`, 'vancouver' as any) as any[])[0];
const AUTH = '1. Okonkwo AB, Lindqvist C.';

describe('Vancouver title ending in ? or !', () => {
  it.each([
    ['abbreviated journal, no periods', `${AUTH} Does memory shape choice? J Test Methods. 2014;27(3):412-30.`, 'Does memory shape choice?'],
    ['abbreviated journal with periods', `${AUTH} Does memory shape choice? J. Test Meth. 2014;27(3):412-30.`, 'Does memory shape choice?'],
    ['one-word journal', `${AUTH} Does memory shape choice? Memory. 2014;27(3):412-30.`, 'Does memory shape choice?'],
    ['full journal name', `${AUTH} Does memory shape choice? Journal of Test Methods. 2014;27(3):412-30.`, 'Does memory shape choice?'],
    ['exclamation mark', `${AUTH} Memory shapes choice! J Test Methods. 2014;27(3):412-30.`, 'Memory shapes choice!'],
  ])('%s', (_n, line, title) => {
    const r = first(line);
    expect(r.title).toBe(title);
    expect(r.year).toBe('2014');
    expect(r.volume).toBe('27');
  });

  it('control: a period-ended title is unchanged', () => {
    expect(first(`${AUTH} Memory shapes choice. J Test Methods. 2014;27(3):412-30.`).title).toBe('Memory shapes choice');
  });

  it('control: a question mark inside the title does not end it', () => {
    expect(first(`${AUTH} Why? A test of memory and choice. J Test Methods. 2014;27(3):412-30.`).title).toBe('Why? A test of memory and choice');
  });
});
