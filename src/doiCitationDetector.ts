import { maskRepeatedPageLines, type DetectedCitation } from './citationDetector.js';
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

/** A DOI and what precedes it on its line ("PLOS ONE | https://doi.org/10.1371/x"). */
const DOI_IN_LINE = /(?:https?:\/\/(?:dx\.)?doi\.org\/|\bdoi:\s*)?\b(10\.\d{4,9}\/[^\s"<>]+)/i;

/**
 * The paper's own DOI, read from its page furniture: a DOI printed on three or more lines that
 * are the same but for their numbers ("PLOS ONE | https://doi.org/10.1371/x July 11, 2024 3 / 15",
 * a footer "10.3389/fpsyg.2023.1221005" under each page, "Please cite this article as: ...
 * http://dx.doi.org/10.1016/x"), one of them in the first 8,000 characters. Undefined when there
 * is none. A paper does not cite itself by its DOI: read as a citation, each footer was linked to
 * a reference that the extraction had joined the footer to, and that reference took the DOI
 * (a book with no DOI; corpus diff 2026-12-06).
 */
export function ownDoiOfPaper(text: string): string | undefined {
  return ownDoiFooter(text)?.doi;
}

/** A line's DOI and its shape: the rest of the line with every number as "#". */
function footerKey(line: string): { doi: string; key: string } | undefined {
  const m = DOI_IN_LINE.exec(line);
  if (!m) return undefined;
  const doi = cleanDOI(m[1]).toLowerCase();
  return { doi, key: `${doi} ${line.replace(m[0], '').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim()}` };
}

function ownDoiFooter(text: string): { doi: string; key: string } | undefined {
  if (!/10\.\d{4,9}\//.test(text)) return undefined;
  const counts = new Map<string, { doi: string; n: number; early: boolean }>();
  let at = 0;
  for (const line of text.split(/\r\n|\r|\n/)) {
    const k = footerKey(line);
    if (k) {
      const c = counts.get(k.key) ?? { doi: k.doi, n: 0, early: false };
      c.n++;
      if (at < 8000) c.early = true;
      counts.set(k.key, c);
    }
    at += line.length + 1;
  }
  let best: { doi: string; key: string } | undefined;
  let bestN = 2;
  for (const [key, c] of counts) {
    if (c.n > bestN && c.early) {
      bestN = c.n;
      best = { doi: c.doi, key };
    }
  }
  return best;
}

/**
 * Blank every copy of the footer that carries the paper's own DOI (length-preserving; a form
 * feed stays). For the reference reader: a copy inside the list was read as an entry ("Please
 * cite this article as: Rom ... (2016), http://dx.doi.org/...") or joined the entry it
 * interrupted, whose title then ran on into the footer. A copy joined into the middle of a line is
 * blanked too, and so is the own DOI wherever else it stands in a line.
 */
export function maskOwnDoiFooters(text: string): string {
  const own = ownDoiFooter(text);
  if (!own) return text;
  let template: string | undefined;
  const masked = text.replace(/[^\r\n]+/g, (line) => {
    if (footerKey(line)?.key !== own.key) return line;
    template ??= line.trim();
    return line.replace(/[^\f]/g, ' ');
  });
  // A copy the extraction joined into a line of the list ("... judgments of Please cite this
  // article as: ... http://dx.doi.org/10.1016/x S.C. Rom et al. / ..."): the same footer, found
  // inside the line. Only a footer with words of its own around the DOI is searched this way;
  // the DOI itself stays literal, so a bare DOI footer never matches another DOI.
  const blank = (s: string) => s.replace(/[^\r\n\f]/g, ' ');
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // The DOI ends where no DOI character follows, so a longer DOI that starts with it is not touched.
  const END = String.raw`(?![\w/-]|\.\w)`;
  let out = masked;
  const m = template ? DOI_IN_LINE.exec(template) : null;
  if (template && m) {
    const before = template.slice(0, m.index);
    const after = template.slice(m.index + m[0].length);
    if ((before + after).replace(/[^\p{L}]/gu, '').length >= 20) {
      const loose = (s: string) => esc(s).replace(/\d+/g, '\\d+').replace(/\s+/g, '\\s+');
      const doi = m[0].slice(0, m[0].length - m[1].length) + cleanDOI(m[1]);
      out = out.replace(new RegExp(`${loose(before.trim())}\\s*${esc(doi)}${END}`, 'gi'), blank);
    }
  }
  // What is left of the footer inside a line ("... adolescence: 10.3389/fpsyg.2023.1190375 a
  // meta-analytic review", the page footer's DOI joined into an entry's title): the own DOI itself,
  // which no entry of the list carries.
  return out.replace(
    new RegExp(String.raw`(?:https?:\/\/(?:dx\.)?doi\.org\/|\bdoi:\s*)?(?<![\w./-])${esc(own.doi)}${END}`, 'gi'),
    blank,
  );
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
  const own = ownDoiOfPaper(text);
  if (own) byDOI.delete(own);
  if (byDOI.size === 0) return [];
  // Page furniture is masked (length-preserving), as in the other readers.
  const body = maskRepeatedPageLines(text.slice(0, referenceSectionStart));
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
