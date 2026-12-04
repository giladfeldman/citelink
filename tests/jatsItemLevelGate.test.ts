/**
 * The item-level before/after rule of scripts/jats-link-eval.mjs (compareOutcomes, applyAccepted).
 *
 * Why it exists: the pooled rule (compareSummaries) tolerates a 1-point drop per group, so a
 * regression confined to one paper or one citation form in a group of thousands of links passes,
 * and a loss offset by a gain elsewhere never moves the estimate at all. Each case below is a
 * regression the pooled rule lets through and the item-level rule must name.
 *
 * All gold and text here is synthetic.
 */
import { describe, it, expect } from '@jest/globals';
// @ts-ignore -- plain ESM script without type declarations
import * as ev from '../scripts/jats-link-eval.mjs';

const REF_A = 'Smith, J. (2020). A study of memory in older adults. Journal of Things, 1, 1-10.';
const REF_B = 'Jones, K. (2019). Another study on attention and choice. Journal of Stuff, 2, 11-20.';

function paper() {
  const body = 'As shown before (Smith, 2020; Jones, 2019).';
  const text = `${body}\n\nReferences\n\n${REF_A}\n\n${REF_B}`;
  const at = (s: string) => [text.indexOf(s), text.indexOf(s) + s.length];
  const [a1, a2] = at('Smith, 2020');
  const [b1, b2] = at('Jones, 2019');
  const ra = text.indexOf(REF_A);
  const rb = text.indexOf(REF_B);
  const gold = {
    style: { paradigm: 'author-year', style: 'apa' },
    references: [
      { ref_id: 'r1', start: ra, end: ra + REF_A.length, label_num: null, year: '2020', first_author_surname: 'Smith', title: '', volume: '', issue: '', fpage: '', doi: '' },
      { ref_id: 'r2', start: rb, end: rb + REF_B.length, label_num: null, year: '2019', first_author_surname: 'Jones', title: '', volume: '', issue: '', fpage: '', doi: '' },
    ],
    xrefs: [
      { index: 0, start: a1, end: a2 },
      { index: 1, start: b1, end: b2 },
    ],
    links: [
      { xref: 0, ref_id: 'r1', via: 'xref', start: a1, end: a2, group: 0, group_start: a1, group_end: a2 },
      { xref: 1, ref_id: 'r2', via: 'xref', start: b1, end: b2, group: 1, group_start: b1, group_end: b2 },
    ],
    groups: [[0], [1]],
  };
  return { text, gold, spans: { a: [a1, a2], b: [b1, b2] } };
}

type Cite = { s: number; e: number; ref: number | null };
function analysis(cites: Cite[], opts: { years?: string[]; style?: string } = {}) {
  const years = opts.years ?? ['2020', '2019'];
  const references = [REF_A, REF_B].map((raw, i) => ({ raw, year: years[i], firstAuthorLastName: i ? 'Jones' : 'Smith', title: '' }));
  const citations = cites.map((c) => ({ position: { start: c.s, end: c.e }, year: '', authors: [] }));
  const matches = cites.map((c, i) => ({ citation: citations[i], reference: c.ref === null ? null : references[c.ref], status: 'matched' }));
  return { style: { style: opts.style ?? 'apa' }, citations, references, matches };
}

function row(stem: string, a: any) {
  const p = paper();
  return { stem, style: 'apa', ...ev.scorePaper(p.text, p.gold, a) };
}

const P = paper();
const BOTH: Cite[] = [
  { s: P.spans.a[0], e: P.spans.a[1], ref: 0 },
  { s: P.spans.b[0], e: P.spans.b[1], ref: 1 },
];

describe('item-level before/after rule', () => {
  it('a clean run (same output twice) has no losses and no gains', () => {
    const before = [row('p1', analysis(BOTH)), row('p2', analysis(BOTH))];
    const after = [row('p1', analysis(BOTH)), row('p2', analysis(BOTH))];
    expect(ev.compareOutcomes(before, after)).toEqual({ losses: [], gains: [] });
  });

  it('one lost link in a group of 200 passes the pooled rule but fails the item rule', () => {
    const before = Array.from({ length: 100 }, (_, i) => row(`p${i}`, analysis(BOTH)));
    const after = Array.from({ length: 100 }, (_, i) => row(`p${i}`, analysis(i === 0 ? BOTH.slice(1) : BOTH)));
    // the pooled rule: recall 200/200 -> 199/200, a 0.5-point drop, inside the 1-point tolerance
    expect(ev.compareSummaries(ev.summarize(before, 50), ev.summarize(after, 50))).toEqual([]);
    const { losses } = ev.compareOutcomes(before, after);
    expect(losses).toEqual([{ stem: 'p0', style: 'apa', kind: 'lost-link', key: '0:r1' }]);
  });

  it('a loss offset by a gain in the same paper is still a loss (net tp unchanged)', () => {
    const before = [row('p1', analysis([BOTH[0]]))];
    const after = [row('p1', analysis([BOTH[1]]))];
    expect(before[0].tp).toBe(after[0].tp);
    const { losses, gains } = ev.compareOutcomes(before, after);
    expect(losses.map((l: any) => `${l.kind} ${l.key}`)).toEqual(['lost-link 0:r1']);
    expect(gains.map((l: any) => `${l.kind} ${l.key}`)).toEqual(['lost-link 1:r2']);
  });

  it('a span that turns wrong while the link stays is a lost position', () => {
    const before = [row('p1', analysis(BOTH))];
    // Smith's citation now also covers Jones' text: link still right, span wrong
    const after = [row('p1', analysis([{ s: P.spans.a[0], e: P.spans.b[1], ref: 0 }, BOTH[1]]))];
    const kinds = ev.compareOutcomes(before, after).losses.map((l: any) => `${l.kind} ${l.key}`);
    expect(kinds).toContain('lost-position 0:r1');
  });

  it('a new false link is a loss', () => {
    const before = [row('p1', analysis([BOTH[0]]))];
    const after = [row('p1', analysis([BOTH[0], { s: P.spans.b[0], e: P.spans.b[1], ref: 0 }]))];
    const kinds = ev.compareOutcomes(before, after).losses.map((l: any) => `${l.kind} ${l.key}`);
    expect(kinds).toEqual([`new-false-link r1@${P.spans.b[0]}-${P.spans.b[1]}`]);
  });

  it('a reference field that turns wrong is a lost field', () => {
    const before = [row('p1', analysis(BOTH))];
    const after = [row('p1', analysis(BOTH, { years: ['2021', '2019'] }))];
    const kinds = ev.compareOutcomes(before, after).losses.map((l: any) => `${l.kind} ${l.key}`);
    expect(kinds).toEqual(['lost-field ref r1:reference.year']);
  });

  it('a paradigm flip and a missing paper are losses', () => {
    const before = [row('p1', analysis(BOTH)), row('p2', analysis(BOTH))];
    const after = [row('p1', analysis(BOTH, { style: 'vancouver' }))];
    const kinds = ev.compareOutcomes(before, after).losses.map((l: any) => `${l.kind} ${l.key}`);
    expect(kinds).toEqual(['paradigm-flip p1', 'paper-missing p2']);
  });

  it('a comparison run without per-item outcomes is refused, never read as no change', () => {
    const before = [{ ...row('p1', analysis(BOTH)), outcomes: undefined }];
    expect(() => ev.compareOutcomes(before, [row('p1', analysis(BOTH))])).toThrow(/no per-item outcomes/);
  });
});

describe('accepted losses', () => {
  const losses = [
    { stem: 'p1', style: 'apa', kind: 'lost-link', key: '0:r1' },
    { stem: 'p2', style: 'apa', kind: 'lost-link', key: '3:r9' },
  ];
  it('an exact entry with a written reason explains one loss; the other stays unexplained', () => {
    const r = ev.applyAccepted(losses, [{ stem: 'p1', kind: 'lost-link', key: '0:r1', reason: 'gold links a figure caption mention; read 2026-12-04' }]);
    expect(r.unexplained).toEqual([losses[1]]);
    expect(r.refused).toEqual([]);
    expect(r.stale).toEqual([]);
  });
  it('wildcards and short reasons are refused and explain nothing', () => {
    const r = ev.applyAccepted(losses, [
      { stem: '*', kind: 'lost-link', key: '0:r1', reason: 'a long enough reason for this entry' },
      { stem: 'p2', kind: 'lost-link', key: '3:r9', reason: 'ok' },
    ]);
    expect(r.unexplained).toEqual(losses);
    expect(r.refused).toHaveLength(2);
  });
  it('an entry that matches no loss is reported as stale', () => {
    const r = ev.applyAccepted([], [{ stem: 'p9', kind: 'lost-link', key: '1:r1', reason: 'a long enough reason for this entry' }]);
    expect(r.stale).toHaveLength(1);
  });
  // consult 2026-12-04 (review of 0.7.93): an empty comparison list read green on nothing
  it('an empty or missing comparison run is refused, not read as "no loss"', () => {
    const after = [row('p1', analysis(BOTH))];
    expect(() => ev.compareOutcomes([], after)).toThrow(/no per-paper outcomes/);
    expect(() => ev.compareOutcomes(undefined, after)).toThrow(/no per-paper outcomes/);
  });
  it('an accepted-loss file whose "accepted" is not an array is refused', () => {
    expect(() => ev.applyAccepted([], { reason: 'x' })).toThrow(/must hold/);
  });
});
