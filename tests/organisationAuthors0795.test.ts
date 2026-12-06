/**
 * Organisation authors across both author-year readers (0.7.95).
 *
 * Mechanism: an organisation name was read only when it matched one of a few narrow shapes, so
 * other organisation names were cut to their last word ("Organization", "Welfare"), split into
 * persons, or dropped from a ';' list. Every cell below renders one organisation in one position
 * (narrative, parenthetical, member of a ';' list) in one reader (APA "Name, 2020", Harvard
 * "Name 2020") and asks for one reading keyed on the whole name.
 *
 * Shapes: a name ending in an organisation noun with no "and" ("World Health Organization"), a
 * one-word part before "and" ("Food and Agriculture Organization"), a comma list inside the name
 * ("Department of Health, Education, and Welfare"), and the forms read before 0.7.95 as controls
 * ("Centers for Disease Control and Prevention", "American Psychological Association").
 * Person controls ("Smith and Jones", "Lee & Park") must stay two persons.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';
type DetectedCitation = ReturnType<typeof detectCitations>[number];

const ORGS = [
  'World Health Organization',
  'American Psychological Association',
  'Food and Agriculture Organization',
  'Food and Drug Administration',
  'Department of Health, Education, and Welfare',
  'Ministry of Food, Agriculture and Fisheries',
  'Centers for Disease Control and Prevention',
];

const key = (name: string): string => name.toLowerCase().replace(/[^\p{L}\s]/gu, '').replace(/\s+/g, ' ').trim();

type Reader = { label: string; run: (t: string, r?: Record<string, number>) => DetectedCitation[]; sep: string };
const READERS: Reader[] = [
  { label: 'APA', run: detectCitations, sep: ', ' },
  { label: 'Harvard', run: detectHarvardCitations, sep: ' ' },
];

function readings(r: Reader, text: string): string[] {
  return r.run(text).map((c) => `${c.authors.map((a) => a.normalized).join(';')}|${c.year}`);
}

describe.each(READERS)('organisation authors, $label reader', (r) => {
  it.each(ORGS)('narrative: %s (2020)', (org) => {
    const text = `As reported by the ${org} (2020), rates fell.`;
    expect(readings(r, text)).toEqual([`${key(org)}|2020`]);
    const c = r.run(text)[0];
    expect(text.slice(c.position.start, c.position.end)).toBe(`${org} (2020)`);
  });

  it.each(ORGS)('parenthetical: (%s 2020)', (org) => {
    const text = `Rates fell (${org}${r.sep}2020).`;
    expect(readings(r, text)).toEqual([`${key(org)}|2020`]);
  });

  it.each(ORGS)('member of a list: (Smith 2001; %s 2020; Lee 2003)', (org) => {
    const text = `Rates fell (Smith${r.sep}2001; ${org}${r.sep}2020; Lee${r.sep}2003).`;
    expect(readings(r, text)).toEqual(['smith|2001', `${key(org)}|2020`, 'lee|2003']);
  });

  it('the organisation is flagged as one', () => {
    for (const org of ['World Health Organization', 'Department of Health, Education, and Welfare']) {
      const [c] = r.run(`As reported by the ${org} (2020), rates fell.`);
      expect(c.authors).toHaveLength(1);
      expect(c.authors[0].isOrganization).toBe(true);
    }
  });

  it('person controls stay persons', () => {
    expect(readings(r, 'Smith and Jones (2004) and Lee & Park (2010) agree.')).toEqual(['smith;jones|2004', 'lee;park|2010']);
    expect(readings(r, `Others agree (Smith and Jones${r.sep}2004).`)).toEqual(['smith;jones|2004']);
  });

  it('a lead word, a sentence end or a heading line is not part of the name', () => {
    for (const text of [
      'As the World Health Organization (2020) reports, cases rose.',
      'Patients improved. World Health Organization (2020) said so.',
      'Data Analysis Plan\nWorld Health Organization (2020) said so.',
    ]) expect(readings(r, text)).toEqual(['world health organization|2020']);
  });

  it('"Jones and Smith and Brown (2019)" is read once', () => {
    expect(readings(r, 'Jones and Smith and Brown (2019) argue this.')).toEqual(['smith;brown|2019']);
  });

  it('each refusal is counted', () => {
    const count = (text: string): Record<string, number> => {
      const rejects: Record<string, number> = {};
      r.run(text, rejects);
      return rejects;
    };
    // "Agriculture Organization" after "Food and" is not a second name.
    expect(count('Food and Agriculture Organization (2010) said so.')['org-narrative:after-and']).toBe(1);
    // "Jones and Smith and Brown" is no organisation; the run is retried from its second word.
    expect(count('Jones and Smith and Brown (2019) argue this.')['org-and:refused']).toBe(1);
  });
});

describe('Harvard counters', () => {
  it('a person reading inside an organisation is dropped and counted', () => {
    const rejects: Record<string, number> = {};
    detectHarvardCitations('As the World Health Organization (2020) reports, cases rose.', rejects);
    expect(rejects['duplicate:org-span']).toBeGreaterThanOrEqual(1);
  });

  it('a joined run overlapping an earlier reading is dropped and counted', () => {
    const rejects: Record<string, number> = {};
    detectHarvardCitations('Jones and Smith and Brown (2019) argue this.', rejects);
    expect(rejects['duplicate:overlap']).toBe(1);
  });
});

// Second-model review, 2026-12-06 round 4 (Sonnet), each reproduced before the fix.
describe.each(READERS)('organisation authors after review, $label reader', (r) => {
  it.each([
    ['World Health Organization (2020, p. 4) said so.', ['world health organization|2020'], 0],
    ['Centers for Disease Control and Prevention (2020, p. 4) said so.', ['centers for disease control and prevention|2020'], 0],
    ['World Health Organization (2020a, 2020b) said so.', ['world health organization|2020', 'world health organization|2020'], 0],
    ['Dr. Smith. National Health Council (2020) said so.', ['national health council|2020'], 11],
    ['Introduction. Methods. World Health Organization (2020) said so.', ['world health organization|2020'], 23],
    ["St. Jude Children's Foundation (2019) said so.", ["st jude children's foundation|2019"], 0],
    ['Natl. Science Foundation (2019) said so.', ['natl science foundation|2019'], 0],
    ['Department of Psychology\nSmith (2020) argued that.', ['smith|2020'], 25],
    ['Based on World Health Organization (2020) data.', ['world health organization|2020'], 9],
    ['Recent World Health Organization (2020) guidance.', ['world health organization|2020'], 7],
    ['Stanford University (2020) said so.', ['stanford university|2020'], 0],
    ['National Institute of Mental Health (2019) said so.', ['national institute of mental health|2019'], 0],
  ])('%s', (text, want, start) => {
    expect(readings(r, text)).toEqual(want);
    expect(r.run(text)[0].position.start).toBe(start);
  });
});

// Known limits (README "Known limits"): pinned so a change to them is seen.
describe.each(READERS)('organisation known limits, $label reader', (r) => {
  it.each([
    ['Data from Arts, Humanities and Social Sciences Council (2015) show this.', 'humanities and social sciences council|2015'],
    ['The Fish and Wildlife Service (2018) said so.', 'service|2018'],
    ['Study Group and Research Council (2010) said so.', 'group and research council|2010'],
    ['Smith and Social Security Administration (2019) said so.', 'smith and social security administration|2019'],
    ['Reducing Avoidance World Health Organization (2011) said.', 'reducing avoidance world health organization|2011'],
    ['Institute of Technology Smith (2020) argued that.', 'institute of technology smith|2020'],
    ['Maria Bureau (2020) said so.', 'maria bureau|2020'],
  ])('%s', (text, want) => {
    expect(readings(r, text)).toEqual([want]);
  });
});

// Found by the release corpus comparison (8,806 papers), 2026-12-06.
describe.each(READERS)('organisation names from the corpus comparison, $label reader', (r) => {
  it.each([
    // A name wrapped by a line break is one name; only a whole line is a heading.
    ['As the instigators of the Open\r\nScience Collaboration (2012) said.', 'open science collaboration|2012'],
    ['The World\nHealth Organization (2008) said.', 'world health organization|2008'],
    ['Low risk (less than 1%) National Severe\r\nStorms Laboratory (2008) said.', 'national severe storms laboratory|2008'],
    ['Results\nWorld Health Organization (2020) said so.', 'world health organization|2020'],
  ])('%s', (text, want) => {
    expect(readings(r, text)).toEqual([want]);
  });

  it('"Name. (1998)" is a reference-list entry, not a narrative citation', () => {
    const rejects: Record<string, number> = {};
    const cites = r.run('Australian Bureau of Statistics. (1998). Child care. Canberra.', rejects);
    expect(cites.some((c) => c.authors[0]?.normalized === 'australian bureau of statistics')).toBe(false);
    expect(rejects['org-narrative:entry']).toBeGreaterThanOrEqual(1);
  });
});
