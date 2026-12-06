import type { DetectedCitation } from './citationDetector.js';
import type { ParsedReference } from './referenceParser.js';

/**
 * A DOI in running text, with or without a resolver or "doi:" label before it. It ends where a
 * comma or semicolon starts the next DOI ("10.1/a,10.1/b", "10.1/a; doi:10.1/b"): read as one, the
 * pair matched no reference and both citations were lost (d-c088d5). A ";" inside a DOI
 * ("...3.0.CO;2-P") does not start one, so it stays.
 */
const BODY_DOI =
  /(?:https?:\/\/(?:dx\.)?doi\.org\/|\bdoi:\s*)?\b(10\.\d{4,9}\/[^\s"<>]+?)(?=[,;]\s*(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:|10\.\d{4,9}\/)|[\s"<>]|$)/gi;

/** Lowercase, without a trailing sentence mark or an unbalanced closing bracket. */
function cleanDOI(doi: string): string {
  let d = doi.replace(/[.,;:]+$/, '');
  while (/[)\]]$/.test(d)) {
    const open = (d.match(/[([]/g) || []).length;
    const close = (d.match(/[)\]]/g) || []).length;
    if (close <= open) break;
    d = d.slice(0, -1).replace(/[.,;:]+$/, '');
  }
  return d;
}

/**
 * Citations given only as a DOI in the text ("as shown in https://doi.org/10.1111/abc"): the
 * DOI of a listed reference, written in the body, marks that reference as cited (0.7.94).
 * Returns one citation, of type 'doi', for each body DOI that equals a parsed reference's
 * DOI (case-insensitive) and does not fall inside a citation already read. A DOI that is not
 * in the list (a data set, a preregistration) is not a citation of a listed work and is not
 * returned, so it can never be reported as a citation with no reference. Nothing is returned
 * without a reference-section start, since the list's own DOIs would then cite themselves.
 */
export function detectDoiCitations(
  text: string,
  references: ParsedReference[],
  referenceSectionStart: number | undefined,
  existing: DetectedCitation[] = [],
): DetectedCitation[] {
  if (referenceSectionStart === undefined) return [];
  const byDOI = new Map<string, ParsedReference>();
  // The first reference with a DOI, as the matcher takes it: its year is the citation's year when a
  // chapter and its book share one DOI (consult 2026-12-06; the last one's year was shown before).
  for (const r of references) if (r.doi && !byDOI.has(r.doi.toLowerCase())) byDOI.set(r.doi.toLowerCase(), r);
  if (byDOI.size === 0) return [];
  const body = text.slice(0, referenceSectionStart);
  const out: DetectedCitation[] = [];
  let m: RegExpExecArray | null;
  BODY_DOI.lastIndex = 0;
  while ((m = BODY_DOI.exec(body)) !== null) {
    const doi = cleanDOI(m[1]);
    const ref = byDOI.get(doi.toLowerCase());
    if (!ref) continue;
    const start = m.index;
    const end = m.index + (m[0].length - m[1].length) + doi.length;
    if (existing.some((c) => c.position.start < end && c.position.end > start)) continue;
    out.push({
      raw: text.slice(start, end),
      normalized: doi.toLowerCase(),
      type: 'doi',
      citationStyle: 'parenthetical',
      authors: [],
      year: ref.year ?? '',
      position: { start, end },
      context: text.slice(Math.max(0, start - 100), Math.min(text.length, end + 100)),
      doi,
    });
  }
  return out;
}
