/**
 * A glued thousands count and a name's digit that fit nearby citations by chance, 0.7.95 (d-4cf2bf).
 *
 * Mechanism: a number glued to a word was kept when ANY of its numbers fitted the citations
 * around it, so "patients1,234" among citations 1-4 was read as citations 1 and 234 ("1" fits);
 * and a lone digit glued to a name ("Cytoscape7") was kept when it fell within a few numbers of
 * a nearby citation, whether or not it was the next new number or a repeat.
 * Class members: a count after a plural noun ("patients1,234", "participants1,234"), a count with
 * a zero ("children1,050" was read as 1 and 50), a name digit near citations ("Cytoscape7" among
 * 8-14). Controls: a real glued list in the same shape whose numbers both fit ("screening276,277"
 * among 270-275), the citations around each case, a citation after a full stop.
 * Regression class (JATS link test 2026-12-06, 87 real links lost when the rule above reached
 * every word and every list): a far-tail list glued to a word that is no count noun
 * ("perfusion150,199"), after a stop ("outcome.2,436", "SPM.36,173"), after a closing parenthesis
 * and stop ("(HIF-1α).126,246"), and a three-number list whose last member is far
 * ("MERS-CoV28,29,50"). Each is a real citation list in a Nature-family paper.
 */
import { describe, it, expect } from '@jest/globals';
import { detectNumericCitations } from '../src/numericCitationDetector.js';
import { findReferenceSectionStart } from '../src/referenceParser.js';

const REFS = '\n\nReferences\n\n' +
  Array.from({ length: 300 }, (_, i) => `${i + 1}. Author A. Title ${i + 1}. J Med. 2010;${i + 1}:1-9.`).join('\n') + '\n';
const read = (body: string) => {
  const t = body + REFS;
  return detectNumericCitations(t, findReferenceSectionStart(t) ?? undefined)
    .map((c) => `${c.raw}:${(c.citationNumbers as number[]).join(',')}`);
};
const AROUND = ['.1:1', '.2:2', '.3:3', '.4:4', '.5:5'];

describe('a glued thousands count is not read as citations', () => {
  for (const noun of ['patients', 'participants', 'children']) {
    const n = noun === 'children' ? '1,050' : '1,234';
    it(`${noun}${n}`, () =>
      expect(read(`Prior work on cohorts.1 Trials of drugs.2 Effects were found.3 We enrolled ${noun}${n} from clinics.4 Next.5`))
        .toEqual(AROUND));
  }
});

describe('a name digit that fits nearby citations by chance is not read', () => {
  it('Cytoscape7 among citations 8-14', () =>
    expect(read('Work.8 Work.9 Work.10 More.11 Third.12 Networks were drawn in Cytoscape7 and analysed.13 Next.14'))
      .toEqual(['.8:8', '.9:9', '.10:10', '.11:11', '.12:12', '.13:13', '.14:14']));
});

const REFS450 = '\n\nReferences\n\n' +
  Array.from({ length: 450 }, (_, i) => `${i + 1}. Author A. Title ${i + 1}. J Med. 2010;${i + 1}:1-9.`).join('\n') + '\n';
const read450 = (body: string) => {
  const t = body + REFS450;
  return detectNumericCitations(t, findReferenceSectionStart(t) ?? undefined)
    .map((c) => `${c.raw}:${(c.citationNumbers as number[]).join(',')}`);
};

describe('a far-tail glued list is still read (JATS regression class)', () => {
  const CASES: Array<[string, string, string]> = [
    ['Work.147 Work.148 More.149 important for blood perfusion150,199. Next.151', 'perfusion150,199', '150,199'],
    ['Work.433 Work.434 More.435 affect the clinical outcome.2,436 Some drugs.437', '.2,436', '2,436'],
    ['Work.170 Work.171 More.172 produced SPM.36,173 They also.174', '.36,173', '36,173'],
    ['Work.243 Work.244 More.245 factor-1 (HIF-1α).126,246 These.247', '.126,246', '126,246'],
    ['Work.25 Work.26 More.27 reported for SARS-CoV and MERS-CoV28,29,50. Trypsin.30', 'CoV28,29,50', '28,29,50'],
  ];
  for (const [body, raw, nums] of CASES) {
    it(raw, () => expect(read450(body).filter((x) => x.endsWith(`:${nums}`)).length).toBe(1));
  }
});

describe('controls', () => {
  it('a glued list whose numbers both fit is kept (screening276,277 among 270-275)', () =>
    expect(read('Studies of screening.270 Others.271 More.272 Even more.273 Still.274 Again.275 Earlier screening276,277 showed this.'))
      .toEqual(['.270:270', '.271:271', '.272:272', '.273:273', '.274:274', '.275:275', 'g276,277:276,277']));
});
