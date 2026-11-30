/**
 * Extractor gate R2: every reject path in detectNumericCitations is counted.
 * Invented text only.
 */
import { readFileSync } from 'fs';
import { detectNumericCitations, type NumericRejectCounts } from '../src/numericCitationDetector';

const counts = (text: string, refStart?: number): NumericRejectCounts => {
  const r: NumericRejectCounts = {};
  detectNumericCitations(text, refStart, r);
  return r;
};

describe('reject counters (extractor gate R2)', () => {
  it('every continue in detectNumericCitations records a reason (static check of the source)', () => {
    const src = readFileSync('src/numericCitationDetector.ts', 'utf8');
    const start = src.indexOf('export function detectNumericCitations(');
    const body = src.slice(start);
    const end = body.indexOf('\n}\n');
    const lines = body.slice(0, end).split('\n');
    // The two continues in fitsNearby skip anchors while scanning, they reject nothing.
    const uncounted = lines.filter(l => /\bcontinue\b/.test(l) && !/reject\('/.test(l) && !/a === c|GLUED_LOCAL_WINDOW\)/.test(l));
    expect(uncounted).toEqual([]);
  });
  it('a bracket interval is counted', () => {
    expect(counts('the value x ∈ [1,100] was drawn [3].')['bracket:interval']).toBe(1);
  });
  it('a glued label word is counted', () => {
    expect(counts('as in Table2 and cells,4 and data,5 and more,6.')['glued:label-word']).toBe(1);
  });
  it('a round-bracket enumeration is counted', () => {
    expect(counts('Two aims. (1) Examine X. (2) Test Y. The model (12) and the response (13) held (14).')['paren:enumeration'])
      .toBeGreaterThanOrEqual(1);
  });
  it('a statistic name glued to a digit is counted', () => {
    const t = 'Exercise improves memory1. Breaks help children2. Effects vary by age3. The effect (eta2 = 0.22) in adults4.';
    expect(counts(t)['glued:label-word']).toBe(1);
  });
  it('citations found are the same with or without the counter object', () => {
    const t = 'Exercise improves memory1. Breaks help children2 [5]. The model (12) and (13) held (14).';
    expect(detectNumericCitations(t, undefined, {})).toEqual(detectNumericCitations(t));
  });
});
