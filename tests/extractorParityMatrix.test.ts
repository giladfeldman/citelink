/**
 * Extractor-gate Q1 parity matrices (d-73e90d) for the families that had none:
 *
 *   A. numeric citations: one set of numbers rendered in every wrapper (square bracket,
 *      round bracket, Unicode superscript), every member shape (single, list with and
 *      without a space, range with each dash, list + range), and every position (mid
 *      sentence, before a full stop, after a comma, split by a line break). Each cell must
 *      give ONE citation with exactly those numbers and a span that is the citation itself.
 *   B. reference entries: one set of fields (first author, year, volume, issue, first page,
 *      DOI) rendered in each reference style the parser reads. Each cell must read every
 *      field back.
 *
 * Author-year member shapes already have matrices: authorYearMemberParity0791 (APA and
 * Harvard detectors), bundleMemberConnectorParity, nonNumericYearParity. The family table
 * with cell counts is in docs/accuracy/2026-12-04-extractor-parity-matrix.md.
 *
 * All text is synthetic.
 */
import { describe, it, expect } from '@jest/globals';
import { detectNumericCitations } from '../src/numericCitationDetector.js';
import { parseReferences } from '../src/referenceParser.js';

// ------------------------------------------------------------------ A. numeric

const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };
// Unicode has no superscript comma: real text separates superscript numbers with a plain comma (¹,²).
const toSup = (s: string) => [...s].map((c) => SUP[c] ?? c).join('');

interface Members { name: string; inner: string; nums: number[]; supOk: boolean }
const MEMBERS: Members[] = [
  { name: 'single', inner: '4', nums: [4], supOk: true },
  { name: 'two-digit single', inner: '17', nums: [17], supOk: true },
  { name: 'list, space', inner: '4, 9', nums: [4, 9], supOk: false },
  { name: 'list, no space', inner: '4,9', nums: [4, 9], supOk: true },
  { name: 'range, hyphen', inner: '4-6', nums: [4, 5, 6], supOk: true },
  { name: 'range, en dash', inner: '4–6', nums: [4, 5, 6], supOk: false },
  { name: 'range, em dash', inner: '4—6', nums: [4, 5, 6], supOk: false },
  { name: 'list + range', inner: '2,4-6', nums: [2, 4, 5, 6], supOk: true },
  { name: 'three-digit member', inner: '8,112', nums: [8, 112], supOk: true },
  { name: 'three-digit member, space', inner: '8, 112', nums: [8, 112], supOk: false },
];

// Decided behaviour, not a gap: "(8,112)" with no space reads as the number 8,112 (a count or a
// sample size), so the round-bracket detector rejects it on purpose (counted reject
// 'paren:thousands'). Square brackets and superscripts carry no such ambiguity.
const DELIBERATE_REJECT = (wrap: string, inner: string) => wrap === 'paren' && /^\d{1,3},\d{3}$/.test(inner);

interface Wrap { name: string; render: (inner: string) => string }
const WRAPS: Wrap[] = [
  { name: 'bracket', render: (i) => `[${i}]` },
  { name: 'paren', render: (i) => `(${i})` },
  { name: 'unicode superscript', render: (i) => toSup(i) },
];

interface Pos { name: string; render: (cite: string, wrap: string) => string }
const POSITIONS: Pos[] = [
  { name: 'mid sentence', render: (c, w) => `Prior studies of memory ${w === 'unicode superscript' ? 'decline' + c : c} found the same pattern in older adults.` },
  { name: 'before full stop', render: (c, w) => `The same pattern was found in older adults ${w === 'unicode superscript' ? 'twice' + c : c}.` },
  { name: 'before comma', render: (c, w) => `In older adults ${w === 'unicode superscript' ? 'twice' + c : c}, the same pattern held across tasks.` },
  { name: 'line break before', render: (c, w) => `The same pattern was found in older\nadults ${w === 'unicode superscript' ? 'twice' + c : c} across tasks and samples.` },
];

const REF_LIST = '\n\nReferences\n' + Array.from({ length: 120 }, (_, i) => `${i + 1}. Author A. Title of work number ${i + 1}. J Test. 2001;${i + 1}:1-2.`).join('\n');

describe('Q1 matrix A: numeric citations (wrapper x members x position)', () => {
  for (const w of WRAPS)
    for (const m of MEMBERS) {
      if (w.name === 'unicode superscript' && !m.supOk) continue; // no superscript glyph for a space or a long dash
      for (const p of POSITIONS) {
        const cite = w.render(m.inner);
        it(`${w.name} | ${m.name} | ${p.name}`, () => {
          const body = p.render(cite, w.name);
          const text = body + REF_LIST;
          const found = detectNumericCitations(text, body.length).filter((c) => c.position.start < body.length);
          if (DELIBERATE_REJECT(w.name, m.inner)) {
            expect(found).toHaveLength(0);
            return;
          }
          expect(found).toHaveLength(1);
          const c = found[0];
          expect(c.citationNumbers).toEqual(m.nums);
          expect(text.slice(c.position.start, c.position.end)).toBe(cite);
        });
      }
    }
});

// ------------------------------------------------------------------ B. reference fields

interface RefCell { style: string; parse: 'apa' | 'harvard' | 'vancouver' | 'ama' | 'ieee' | 'nature'; line: string; numbered: boolean }
const F = { last: 'Okonkwo', year: '2014', vol: '27', issue: '3', fpage: '412', lpage: '430', doi: '10.5555/jtm.2014.0412' };
const REF_CELLS: RefCell[] = [
  { style: 'APA 7', parse: 'apa', numbered: false, line: `${F.last}, A. B., & Lindqvist, C. (${F.year}). Memory and choice in older adults. Journal of Test Methods, ${F.vol}(${F.issue}), ${F.fpage}–${F.lpage}. https://doi.org/${F.doi}` },
  { style: 'APA, hyphen pages, doi: prefix', parse: 'apa', numbered: false, line: `${F.last}, A. B., & Lindqvist, C. (${F.year}). Memory and choice in older adults. Journal of Test Methods, ${F.vol}(${F.issue}), ${F.fpage}-${F.lpage}. doi:${F.doi}` },
  { style: 'Harvard', parse: 'harvard', numbered: false, line: `${F.last}, A.B. and Lindqvist, C. (${F.year}) 'Memory and choice in older adults', Journal of Test Methods, ${F.vol}(${F.issue}), pp. ${F.fpage}-${F.lpage}. doi:${F.doi}.` },
  { style: 'Vancouver', parse: 'vancouver', numbered: true, line: `1. ${F.last} AB, Lindqvist C. Memory and choice in older adults. J Test Methods. ${F.year};${F.vol}(${F.issue}):${F.fpage}-${F.lpage}. doi:${F.doi}` },
  { style: 'AMA', parse: 'ama', numbered: true, line: `1. ${F.last} AB, Lindqvist C. Memory and choice in older adults. J Test Methods. ${F.year};${F.vol}(${F.issue}):${F.fpage}-${F.lpage}. doi:${F.doi}` },
  { style: 'IEEE', parse: 'ieee', numbered: true, line: `[1] A. B. ${F.last} and C. Lindqvist, "Memory and choice in older adults," J. Test Methods, vol. ${F.vol}, no. ${F.issue}, pp. ${F.fpage}–${F.lpage}, ${F.year}, doi: ${F.doi}.` },
  { style: 'Nature', parse: 'nature', numbered: true, line: `1. ${F.last}, A. B. & Lindqvist, C. Memory and choice in older adults. J. Test Methods ${F.vol}, ${F.fpage}–${F.lpage} (${F.year}).` },
];

describe('Q1 matrix B: reference fields (style x field)', () => {
  for (const cell of REF_CELLS) {
    const text = `References\n${cell.line}\n`;
    const refs = parseReferences(text, cell.parse as any);
    const r = refs[0];
    it(`${cell.style} | one entry`, () => expect(refs).toHaveLength(1));
    it(`${cell.style} | first author`, () => expect(r?.firstAuthorLastName).toBe(F.last));
    it(`${cell.style} | year`, () => expect(r?.year).toBe(F.year));
    it(`${cell.style} | volume`, () => expect(r?.volume).toBe(F.vol));
    if (cell.style !== 'Nature') it(`${cell.style} | issue`, () => expect(r?.issue).toBe(F.issue));
    it(`${cell.style} | first page`, () => expect((r?.pages || '').split(/[-–]/)[0].trim()).toBe(F.fpage));
    if (cell.style !== 'Nature') it(`${cell.style} | doi`, () => expect((r?.doi || '').toLowerCase()).toBe(F.doi));
    if (cell.numbered) it(`${cell.style} | list number`, () => expect(r?.listNumber).toBe(1));
  }
});
