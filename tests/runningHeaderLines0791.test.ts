/**
 * Running headers are page furniture, not citations, 0.7.91 (debt d-5a4c1a).
 *
 * Mechanism: a line repeated verbatim on every page (a running header or footer) was read
 * as prose, so a header that names a study ("…Replication of Peters et al. (2006) With
 * an...") added one in-text citation per page. Class members: the header in an APA paper,
 * in a Harvard paper, and in a numeric paper (a journal footer with a bracket or a
 * superscript-looking number). Controls: a header seen only twice, a short repeated line,
 * and the offsets of the real citations around the masked lines.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';
import { detectNumericCitations } from '../src/numericCitationDetector.js';

function paper(header: string, body: string[], copies = 4): string {
  const parts: string[] = [];
  body.forEach((p, i) => {
    if (i < copies) parts.push(`\f${header}\n`);
    parts.push(`${p}\n`);
  });
  return parts.join('\n');
}

const APA_BODY = [
  'We replicated the framing study by Peters et al. (2006) with a larger sample.',
  'Numeracy predicted the size of the effect (Lipkus et al., 2001).',
  'The procedure followed the original materials closely in every respect.',
  'Effects were smaller than reported (Weller et al., 2013).',
];

describe('a running header is not counted as citations', () => {
  it('APA: a header naming the replicated study adds no citation', () => {
    const header = 'Revisiting Numeracy: Replication Registered Report of Peters et al. (2006) With an...';
    const text = paper(header, APA_BODY);
    const peters = detectCitations(text).filter((c) => c.authors[0]?.normalized === 'peters');
    expect(peters.length).toBe(1);
  });

  it('Harvard: a header naming the replicated study adds no citation', () => {
    const header = 'Revisiting Numeracy: A Replication of Peters et al. (2006) With an Extension';
    const body = APA_BODY.map((p) => p.replace(/\((\w+) et al\., (\d{4})\)/, '($1 et al. $2)'));
    const text = paper(header, body);
    const peters = detectHarvardCitations(text).filter((c) => c.authors[0]?.normalized === 'peters');
    expect(peters.length).toBe(1);
  });

  it('numeric: a page header carrying a bracket marker adds no citation', () => {
    const header = 'Lee et al. BMC Public Health (2020) 20:1234 Page 3 of 12 [5]';
    const body = [
      'Earlier work found the same effect [1].',
      'A second study replicated it [2].',
      'The mechanism remains unclear [3].',
      'Further work is needed [4].',
    ];
    const text = paper(header, body);
    const nums = detectNumericCitations(text).flatMap((c) => c.citationNumbers ?? []);
    expect([...nums].sort((a, b) => a - b)).toEqual([1, 2, 3, 4]);
  });

  it('control: a header seen only twice is kept (two copies are not page furniture)', () => {
    const header = 'Revisiting Numeracy: Replication Registered Report of Peters et al. (2006) With an...';
    const text = paper(header, APA_BODY, 2);
    const peters = detectCitations(text).filter((c) => c.authors[0]?.normalized === 'peters');
    expect(peters.length).toBe(3);
  });

  it('control: a short line repeated on every page is kept', () => {
    const text = paper('(Peters et al., 2006)', APA_BODY);
    const peters = detectCitations(text).filter((c) => c.authors[0]?.normalized === 'peters');
    expect(peters.length).toBe(5);
  });

  it('control: masking keeps every real citation at its own offset', () => {
    const header = 'Revisiting Numeracy: Replication Registered Report of Peters et al. (2006) With an...';
    const text = paper(header, APA_BODY);
    for (const c of detectCitations(text)) {
      expect(text.slice(c.position.start, c.position.end)).toContain(c.year);
    }
    const lipkus = detectCitations(text).find((c) => c.authors[0]?.normalized === 'lipkus');
    expect(lipkus).toBeDefined();
    expect(text.slice(lipkus!.position.start, lipkus!.position.end)).toContain('Lipkus et al., 2001');
  });
});
