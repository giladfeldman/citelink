import type { DetectedCitation, ParsedCitationAuthor } from './citationDetector.js';
import { normalizeAuthorName } from './citationDetector.js';

/**
 * A surname: a capital, then letters, an apostrophe or a hyphen ("O'Connor", "Levy-Karin").
 */
const SURNAME = String.raw`\p{Lu}[\p{L}'’-]+`;
/** The authors of one inline full reference: "Lee", "Lee and Kim", "Lee & Kim", "Lee et al.". */
const AUTHORS = String.raw`(${SURNAME})(?:\s+et\s+al\.?|\s+(?:and|&)\s+(${SURNAME}))?`;
/**
 * One work cited with its whole reference: authors, a year, a source that starts with a capital,
 * then a volume (an issue may follow) and pages or an article number, at the end of the member:
 * "Palermo et al. 2018 J. Exp. Psychol. 44, 503-517", "Attwood 2017 R. Soc. Open Sci. 4, 160855".
 * The volume-and-pages ending is what tells it from a name and year ("Smith 2015") and from
 * prose; the source may not hold a parenthesis or a semicolon.
 */
const MEMBER = new RegExp(
  String.raw`^${AUTHORS}\s+((?:19|20)\d{2})([a-z])?\s+(\p{Lu}[^();]{0,150}?)\s+(\d{1,4})(?:\s*\(\d{1,4}\))?\s*[,:]\s*(e?\d{1,7}(?:\s*[-–]\s*e?\d{1,7})?)\.?\s*$`,
  'u',
);

/**
 * Citations written inline with the full reference of the work, in a numeric paper:
 * "(Palermo et al. 2018 J. Exp. Psychol. Hum. Percept. Perform. 44, 503-517)" (0.7.95, d-de027d).
 * A numeric paper is read only for numbers, so these were lost. Each member of a parenthesis
 * (split at ";") that is a whole reference gives one author-year citation; its raw text and
 * position are the authors and year, which the matcher reads. The paper's own "Cite this
 * article" line is not in parentheses, and a name and year without a source, volume and pages
 * ("(Smith 2015)") is not read. Only text before the reference section is read; a citation that
 * overlaps one in `existing` is dropped.
 */
export function detectInlineFullReferences(
  text: string,
  referenceSectionStart: number | undefined,
  existing: DetectedCitation[] = [],
): DetectedCitation[] {
  const body = referenceSectionStart === undefined ? text : text.slice(0, referenceSectionStart);
  const out: DetectedCitation[] = [];
  // A parenthesis; a volume's issue, "59(1)", may sit inside it.
  const PAREN = /\(((?:[^()]|\(\d{1,4}\)){10,600})\)/g;
  let p: RegExpExecArray | null;
  while ((p = PAREN.exec(body)) !== null) {
    let offset = p.index + 1;
    for (const part of p[1].split(';')) {
      const lead = part.length - part.trimStart().length;
      const member = part.trim();
      const m = MEMBER.exec(member);
      if (m) {
        const start = offset + lead;
        const authorYear = member.slice(0, member.indexOf(m[3]) + m[3].length + (m[4]?.length ?? 0));
        const end = start + authorYear.length;
        if (!existing.some((c) => c.position.start < end && c.position.end > start)) {
          const etAl = /\set\s+al/.test(member.slice(0, member.indexOf(m[3])));
          const author = (raw: string): ParsedCitationAuthor =>
            ({ raw, normalized: normalizeAuthorName(raw), isEtAl: false, isOrganization: false });
          const authors: ParsedCitationAuthor[] = [author(m[1])];
          if (m[2]) authors.push(author(m[2]));
          if (etAl) authors.push({ raw: 'et al.', normalized: 'et al', isEtAl: true, isOrganization: false });
          out.push({
            raw: authorYear,
            normalized: authorYear,
            type: etAl ? 'et_al' : m[2] ? 'two_authors' : 'single',
            citationStyle: 'parenthetical',
            authors,
            year: m[3],
            ...(m[4] ? { yearSuffix: m[4] } : {}),
            position: { start, end },
            context: text.slice(Math.max(0, start - 100), Math.min(text.length, end + 100)),
          });
        }
      }
      offset += part.length + 1;
    }
  }
  return out;
}
