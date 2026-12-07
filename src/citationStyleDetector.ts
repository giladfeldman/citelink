/**
 * Citation Style Auto-Detection Module
 * Detects the citation paradigm and named style used in a document.
 *
 * Paradigms:
 *   author-year  — APA, Harvard, AOM, ASA, Chicago Author-Date
 *   numeric      — Vancouver, IEEE, Nature, AMA
 *
 * Pure function — no DB access.
 */

import type { CitationStyleType, CitationParadigm } from './types.js';
import { endsInBracketLabel } from './numericCitationDetector.js';
import { findReferenceSectionStart } from './referenceParser.js';
import { UNDATED, IN_PRESS } from './dateForms.js';
import { foldNameTypography, isNonAuthorBeforeBareYear } from './citationDetector.js';

export interface StyleDetectionResult {
  style: CitationStyleType;
  paradigm: CitationParadigm;
  confidence: number;
}

// ── helpers ──────────────────────────────────────────────────────────────

/** Words that precede bracket numbers but are NOT citations */
const NUMERIC_FALSE_POSITIVE_PREFIX =
  /(?:Table|Figure|Fig|Eq|Equation|Chapter|Section|Step|Item|page|pages|pp?|Appendix|Supplement|Panel|Part|Hypothesis|H\d+|Study|Experiment|Model|Wave|Phase|Condition|Group|Sample|Level|Block|Trial|Round)\s*\.?\s*$/i;

/**
 * Count bracket-citation patterns [N], [N,N], [N-N] that are NOT
 * preceded by false-positive prefixes.
 *
 * The label test is the numeric detector's own `endsInBracketLabel` (whole-word labels,
 * measured lowercase prose nouns), fed this detector's word list. Until 2026-09-24 it
 * was a bare end-anchored regex, so the style signal refused to count "relationship
 * [5]" or "the SIR model [13]" while the detector it dispatches to emits them: two
 * readings of one string in one library (cross-model consult, Opus, 2026-09-24).
 */
function countBracketCitations(text: string): number {
  const pattern = /\[(\d+(?:\s*[-–—]\s*\d+)?(?:\s*,\s*\d+(?:\s*[-–—]\s*\d+)?)*)\]/g;
  let count = 0;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(text)) !== null) {
    // Check preceding text for false-positive prefix
    const before = text.slice(Math.max(0, m.index - 30), m.index);
    if (!endsInBracketLabel(before, NUMERIC_FALSE_POSITIVE_PREFIX)) {
      count++;
    }
  }
  return count;
}

/** Count Unicode superscript digit sequences (Nature/AMA style) */
function countSuperscriptCitations(text: string): number {
  // Unicode superscript digits: ¹²³ ⁰⁴⁵⁶⁷⁸⁹
  const pattern = /[\u00B9\u00B2\u00B3\u2070\u2074-\u2079][\u00B9\u00B2\u00B3\u2070\u2074-\u2079\u207B,–—-]*/g;
  let count = 0;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(text)) !== null) {
    // Must be preceded by a word character or period (end of sentence)
    if (m.index > 0 && /[a-zA-Z.]/.test(text[m.index - 1])) {
      count++;
    }
  }
  return count;
}

/** Words that should NOT be followed by "plain digit superscript" */
const PLAIN_DIGIT_FALSE_POSITIVE_WORD =
  /^(?:Table|Figure|Fig|Eq|Equation|Chapter|Section|Step|Item|page|pages|pp?|Appendix|Supplement|Panel|Part|Scheme|Algorithm|Listing|Line|Row|Column|Criterion|Condition|Model|Experiment|Sample|Group|Phase|Trial|Block|Protocol|Hypothesis|Version|vol|no|CO|H2O|COVID|SARS|mp|km|mg|kg|Hz|kHz|MHz|GHz|dB|mm|cm|nm|pH)$/i;

/**
 * Count plain-digit superscript citations (Nature/AMA in extracted PDF text).
 * When superscript numbers are extracted from PDFs, they often become plain
 * digits attached to the preceding word: "integrity1", "events5,", "adults.2,3"
 */
function countPlainDigitSuperscripts(text: string): number {
  // Find reference section to exclude it
  const refStart = text.search(/\n\s*(?:References|Bibliography|Literature)\s*\n/i);
  const bodyText = refStart > 0 ? text.slice(0, refStart) : text;

  // Pattern: a lowercase letter or period followed immediately by 1-3 digit number(s)
  // Captures: word ending + digit sequence (possibly comma-separated)
  const pattern = /([a-z.)"])(\d{1,3}(?:[,–-]\d{1,3})*)/g;
  let count = 0;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(bodyText)) !== null) {
    const digitStr = m[2];
    // Skip if the digits form a 4-digit year-like number
    if (/^\d{4}/.test(digitStr)) continue;
    // Skip numbers > 300 (unlikely citation number)
    const firstNum = parseInt(digitStr, 10);
    if (firstNum > 300 || firstNum === 0) continue;
    // Skip decimals: if preceded by a digit (part of "0.91", "41180")
    if (m.index > 0 && /\d/.test(bodyText[m.index - 1])) continue;
    if (m[1] === '.' && m.index > 0 && /\d/.test(bodyText[m.index - 1])) continue;
    // Skip decimal numbers starting with period (e.g., "= .31", "(.08)", ", .18")
    if (m[1] === '.' && m.index > 0 && /[\s=(<,]/.test(bodyText[m.index - 1])) continue;
    // Skip percentages
    const afterEnd = m.index + m[0].length;
    if (afterEnd < bodyText.length && bodyText[afterEnd] === '%') continue;
    // Check preceding word for false positives
    const beforePos = Math.max(0, m.index - 30);
    const beforeText = bodyText.slice(beforePos, m.index + 1);
    const wordMatch = beforeText.match(/([A-Za-z]+)[.)"]*$/);
    if (wordMatch && PLAIN_DIGIT_FALSE_POSITIVE_WORD.test(wordMatch[1])) continue;
    // Skip if preceding word contains consecutive uppercase (acronym/name: IMpower150, BRCA1)
    if (wordMatch && /[A-Z]{2}/.test(wordMatch[1])) continue;
    // Skip statistical expressions: digits after stat operators (t, F, r, p, N, n, df, =, <, >)
    // e.g., "t(2,35)" → "t" + "2", "(N=23)" → "=23" with ")" ending
    if (m[1] === ')' && m.index > 1) {
      // Check if inside a statistical parenthetical like t(df), F(df1,df2), χ²(df)
      const preParen = bodyText.slice(Math.max(0, m.index - 40), m.index + 1);
      if (/[tFrpzZχ]\s*\([^)]*\)$/.test(preParen)) continue;
    }
    // Skip if preceding char is "=" (statistical: N=23, p=.05)
    if (m.index > 0 && bodyText[m.index - 1] === '=') continue;
    count++;
  }
  return count;
}

/**
 * Count parenthetical numeric citations: (1), (1, 2), (1–3), (1, 3–5, 7)
 * Used by PNAS and some science journals. High false-positive risk, so requires
 * strict filtering and is only counted when bracket/superscript counts are low.
 */
function countParentheticalNumeric(text: string): number {
  // Only count in body text (before references)
  const refStart = text.search(/\n\s*(?:References|Bibliography|Literature)\s*\n/i);
  const bodyText = refStart > 0 ? text.slice(0, refStart) : text.slice(0, Math.floor(text.length * 0.7));

  const pattern = /\((\d+(?:\s*[-–—]\s*\d+)?(?:\s*,\s*\d+(?:\s*[-–—]\s*\d+)?)*)\)/g;
  let count = 0;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(bodyText)) !== null) {
    const numbers = m[1].split(/[\s,–—-]+/).map(Number).filter(n => !isNaN(n));
    if (numbers.length === 0) continue;
    // Skip years
    if (numbers.length === 1 && numbers[0] >= 1800 && numbers[0] <= 2099) continue;
    // Skip large numbers
    if (numbers.every(n => n > 300)) continue;
    // Skip statistical contexts
    const before = bodyText.slice(Math.max(0, m.index - 30), m.index);
    if (NUMERIC_FALSE_POSITIVE_PREFIX.test(before)) continue;
    if (/[=<>≤≥nNpPrRdDfFtTzZχ]\s*$/.test(before)) continue;
    if (/\d\s*$/.test(before)) continue;
    if (/(?:SD|SE|CI|OR|HR|RR|M|df|SS)\s*$/i.test(before)) continue;
    // Skip percentages
    const afterEnd = m.index + m[0].length;
    if (afterEnd < bodyText.length && bodyText[afterEnd] === '%') continue;
    // Skip if inside a larger parenthetical
    const lineStart = bodyText.lastIndexOf('\n', m.index) + 1;
    const linePrefix = bodyText.slice(lineStart, m.index);
    const openParens = (linePrefix.match(/\(/g) || []).length;
    const closeParens = (linePrefix.match(/\)/g) || []).length;
    if (openParens > closeParens) continue;
    count++;
  }
  return count;
}

/** Check for full first names in reference list (ASA/Chicago signal) */
function hasFullFirstNames(text: string): boolean {
  const after = findRefSectionText(text);
  if (!after) return false;
  // Pattern: "LastName, FirstName" where FirstName is 3+ lowercase chars (not initials)
  const fullNameMatches = (after.match(/[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+,\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž]{2,}/g) || []).length;
  return fullNameMatches >= 3;
}

/**
 * Distinguish Chicago Author-Date from ASA by journal volume/issue formatting.
 * Chicago: "Journal Vol (Issue): Pages" — SPACE before (Issue), SPACE after colon
 * ASA:     "Journal Vol(Issue):Pages"  — NO space before (Issue), NO space after colon
 */
function hasChicagoJournalFormat(text: string): boolean {
  const after = findRefSectionText(text);
  if (!after) return false;
  // Chicago: "Vol (Issue): Pages" — space before ( and space after :
  const chicagoFormat = (after.match(/\d+\s+\(\d+\)\s*:\s+\d/g) || []).length;
  // ASA: "Vol(Issue):Pages" — no space before ( and no space after :
  const asaFormat = (after.match(/\d+\(\d+\):\d/g) || []).length;
  // If Chicago format is dominant, return true
  return chicagoFormat > asaFormat;
}

/**
 * Month names that read as an author before a year: "(April 2020)", "(Feb 2020)",
 * "(April, 2020)". A date is not a citation, and five of them sent two bracket-numeric
 * papers down the author-year path (JATS gold, 2026-11-18; debt d-7d5e43). "May" is left
 * out on purpose: it is a common surname ("(May 1972)"), and the stray-count rule in
 * detectCitationStyle absorbs the odd "(May 2020)" date in a numeric paper.
 */
const MONTH_AS_AUTHOR = new Set([
  'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october',
  'november', 'december', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept',
  'oct', 'nov', 'dec',
]);

/** A date, not an author: the word before a year with no comma ("(Spring 2020)", "(May 2020)",
 *  "(April–May 2020)") fails the detectors' own bare-year test, or a month range ends in it. */
function isDateBeforeYear(text: string, m: RegExpMatchArray): boolean {
  const s = m[0].replace(/^\(\s*/, '');
  const first = s.match(/^[^\s,]+/)?.[0] ?? '';
  const year = s.match(/(?:1[89]|20)\d{2}/)?.[0];
  if (!/^[^\s,]+(?:\s+et\s+al\.?|\s+(?:&|and)\s+\S+)?,/.test(s) && isNonAuthorBeforeBareYear(first, year)) return true;
  const at = m.index! + (m[0].length - s.length);
  return /(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*[–-]\s*$/i.test(text.slice(Math.max(0, at - 12), at));
}

function countAuthorYear(text: string, pattern: RegExp, personOnly = false): number {
  let count = 0;
  for (const m of text.matchAll(pattern)) {
    const first = m[0].replace(/^\(\s*/, '').match(/^[^\s,]+/);
    if (first && MONTH_AS_AUTHOR.has(first[0].toLowerCase())) continue;
    if (first && isMonthRange(first[0])) continue;
    if (isDateBeforeYear(text, m)) continue;
    if (personOnly && isNonPersonForm(text, m)) continue;
    count++;
  }
  return count;
}

/** Software named with its version year ("(Excel 2016)", "(Stata 2019)"). */
const SOFTWARE_NAMES = new Set([
  'spss', 'sas', 'stata', 'excel', 'matlab', 'mplus', 'python', 'qualtrics', 'nvivo', 'jasp',
  'jamovi', 'prism', 'graphpad', 'amos', 'lisrel', 'eviews', 'minitab', 'statistica', 'office',
  'windows', 'word', 'powerpoint', 'access', 'atlas', 'maxqda', 'gpower', 'mathematica', 'labview',
]);

/**
 * A single-word form that names no person: an acronym ("(SPSS, 2017)", "(ISO 2015)",
 * "(UNESCO 2019)"), software with its version year ("(Excel 2016)"), a court case ("(Roe v.
 * Wade, 1973)"), a year before 1800, or a taxonomic authority after a binomial ("Homo sapiens
 * (Linnaeus, 1758)", "Danio rerio (Hamilton, 1822)"). Read only by the rules that already need a
 * numbered reference list (d-840743): there six of these routed a paper with 40 bracket citations
 * author-year, so all 40 were lost. Elsewhere they still count, so an author-year paper set in
 * small capitals ("(SMITH, 2001)") keeps its evidence.
 */
function isNonPersonForm(text: string, m: RegExpMatchArray): boolean {
  const s = m[0].replace(/^\(\s*/, '');
  const first = s.match(/^[^\s,]+/)?.[0] ?? '';
  const single = !/\s(?:&|and|et\s+al)/.test(s);
  if (single && /^\p{Lu}{2,}$/u.test(first)) return true;
  if (single && SOFTWARE_NAMES.has(first.toLowerCase())) return true;
  const year = Number(s.match(/\d{4}/)?.[0] ?? '2000');
  if (year < 1800) return true;
  const before = text.slice(Math.max(0, m.index! - 40), m.index!);
  // A court case: "v." or "vs." inside the same parenthesis, before the name ("(Brown v. Board of
  // Education, 1954)").
  if (/\bvs?\.\s[^()]*$/.test(before)) return true;
  if (year < 1900 && /\b\p{Lu}\p{Ll}+\s+\p{Ll}{3,}\s*\(?\s*$/u.test(before)) return true;
  return false;
}

/** Count (Author, Year) patterns — APA/AOM/Chicago comma paradigm */
function countAuthorYearComma(text: string, personOnly = false): number {
  return countAuthorYear(text, /\(\s*[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+(?:\s+(?:et\s+al\.?|(?:&|and)\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+))?\s*,\s*\d{4}[a-z]?\s*\)/gi, personOnly);
}

/**
 * Author-year citations counted member by member, inside `;`-bundles too: "(Dane & Pratt, 2007;
 * Hogarth, 2010)" is two. The paren counters above see only a paren holding one citation, so a
 * paper that cites mostly in bundles counts near zero there. The stray and plain-digit rules
 * below read this count, so such a paper is never taken for "no author-year evidence".
 */
// Name: any letters after the capital ("McCullough", "DeLong"); comma optional (Harvard
// "Lee 2001;"); then a year, "n.d." or "in press", more years or a page locator, and the end of
// the member (consult 2026-12-03, round 2 finding 3).
const AUTHOR_YEAR_MEMBER =
  new RegExp(String.raw`(?<![\p{L}\p{N}])\p{Lu}[\p{L}'-]+(?:\s+et\s+al\.?|\s+(?:&|and)\s+\p{Lu}[\p{L}'-]+)?,?\s+(?:(?:1[89]|20)\d{2}[a-z]?|${UNDATED}|${IN_PRESS})(?:\s*,\s*(?:(?:1[89]|20)\d{2}[a-z]?|(?:pp?\.\s*)?\d+(?:\s*[–-]\s*\d+)?))*\s*[;)]`, 'gu');
function countAuthorYearMembers(text: string, personOnly = false): number {
  // Body only: a numeric reference list carries "(Wiley, 2011)" publisher-year parens.
  const refStart = findReferenceSectionStart(text);
  // A date is not a member (isDateBeforeYear; d-c4449e: a numeric paper's twelve
  // "(April–May 2020)" periods outvoted its 54 bracket citations).
  const body = refStart !== null ? text.slice(0, refStart) : text;
  let count = 0;
  for (const m of body.matchAll(AUTHOR_YEAR_MEMBER)) {
    if (isWeakMember(body, m)) continue;
    if (personOnly && isNonPersonForm(body, m)) continue;
    count++;
  }
  return count;
}

const MONTH_WORD = /^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?$/i;
/** "July-October", "May–September": two months joined by a hyphen or dash, a period. */
function isMonthRange(word: string): boolean {
  const parts = word.split(/[–-]/);
  return parts.length > 1 && parts.every((p) => MONTH_WORD.test(p));
}
const SURNAME_PARTICLE_WORD = /^(?:Van|Von|De|Der|Den|Del|Della|Di|Da|Das|Dos|Du|La|Le|Lo|Ten|Ter|St\.?|Mac|Mc|Al|El|Bin|Ibn)$/;
/** A capitalised lead-in before a citation in a parenthesis: "(See Lee, 2001)", "(Cf. Kim 2003)". */
const CAPITALISED_LEAD_IN = /^(?:See|Cf\.?|Also|Compare|E\.g\.,?|I\.e\.,?|Contra|But)$/;

/**
 * A member-shaped form that is not an author-year citation, 0.7.94 (corpus diff: two numeric
 * papers with 79 and 35 bracket citations read as APA on three such forms each):
 *  - a month range before a year ("(July-October 2017)", "(May-September 2017)");
 *  - the last word of a multi-word name ("(R Development Core Team, 2017)", "(World Bank 2011)",
 *    "(Population Reference Bureau 2013)"): the paren counters never read these either. A
 *    surname particle before the name ("Van Bavel, 2020") keeps it a member.
 */
function isWeakMember(text: string, m: RegExpMatchArray): boolean {
  const first = m[0].match(/^[^\s,]+/)?.[0] ?? '';
  if (MONTH_AS_AUTHOR.has(first.toLowerCase()) || isMonthRange(first)) return true;
  if (isDateBeforeYear(text, m)) return true;
  // The word before the name on its line, an opening bracket stripped ("(World Bank 2011)").
  const before = text.slice(Math.max(0, m.index! - 40), m.index!).match(/(\S+)[ \t]+$/)?.[1]?.replace(/^[([]/, '');
  if (before && /^\p{Lu}[\p{L}'.-]*$/u.test(before)
    && !SURNAME_PARTICLE_WORD.test(before) && !CAPITALISED_LEAD_IN.test(before)) return true;
  return false;
}

/** Count (Author Year) patterns WITHOUT comma — Harvard/ASA paradigm */
function countAuthorYearNoComma(text: string, personOnly = false): number {
  return countAuthorYear(text, /\(\s*[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+(?:\s+(?:et\s+al\.?|(?:&|and)\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+))?\s+\d{4}[a-z]?\s*\)/gi, personOnly);
}

/**
 * Narrative author-year citation: "Jovanovic (1982)", "Ericson and Pakes (1995)",
 * "Bloom et al. (2014)", "Foster, Haltiwanger, and Krizan (2001)". The name and the
 * "(year)" may be split by ONE line break (a wrapped line), never a blank line: a running
 * header "Park et al. BMC Medicine" + blank line + "(2023) 21:509" is not a citation.
 * A surname may carry one inner capital (McKendrick, DeLong, MacArthur).
 *
 * Unicode letter classes, not `[A-ZÀ-Ÿ]`: that code-point range also holds every lowercase
 * à-ÿ plus × and ÷, and `\b` does not see a boundary before an accented capital, so
 * "Özdemir (2010)" was missed while "über (2010)" matched (cross-model consult, Sonnet,
 * 2026-09-25).
 */
const NARRATIVE_SURNAME = String.raw`\p{Lu}[\p{Ll}'’-]+(?:\p{Lu}[\p{Ll}'’-]+)?`;
const NARRATIVE_START = String.raw`(?<![\p{L}\p{N}])`;
const NARRATIVE_AUTHOR_YEAR = new RegExp(
  String.raw`${NARRATIVE_START}${NARRATIVE_SURNAME}(?:\s+et\s+al\.?|(?:,\s+${NARRATIVE_SURNAME})*,?\s+(?:and|&)\s+${NARRATIVE_SURNAME})?` +
    String.raw`[ \t]*(?:\r?\n[ \t]*)?\((?:1[89]|20)\d{2}[a-z]?\)`,
  'gu',
);

/**
 * Capitalised document labels that a "(year)" can follow: "Table (2019)", "Phase (2020)",
 * "the Act (2010)". Checked against the first word of a match. Deliberately no months or
 * seasons: "May (1976)" and "Winter (2019)" are surnames.
 */
const NARRATIVE_NON_AUTHOR = new Set([
  'table', 'tables', 'figure', 'figures', 'fig', 'eq', 'equation', 'equations', 'chapter',
  'section', 'step', 'item', 'appendix', 'supplement', 'panel', 'part', 'hypothesis',
  'study', 'studies', 'experiment', 'experiments', 'model', 'wave', 'phase', 'condition',
  'group', 'sample', 'level', 'block', 'trial', 'round', 'act', 'law', 'survey', 'census',
  'report', 'program', 'programme', 'guideline', 'guidelines', 'version', 'edition', 'volume',
]);

function firstWordIsLabel(match: string): boolean {
  const first = match.match(/^\p{L}[\p{L}'’-]*/u);
  return first !== null && NARRATIVE_NON_AUTHOR.has(first[0].toLowerCase());
}

/** A digit, Unicode superscript or "[n" right after the "(year)": a numeric citation follows. */
const NUMERIC_CITATION_FOLLOWS = /^[.,;:]?\s?(?:[¹²³⁰⁴-⁹]|\d|\[\d)/;

/**
 * An author mention carrying a citation NUMBER instead of a year — "Gelstein et al.2",
 * "Falk and Szech1", "Karpicke & Blunt¹⁹" — is how a numeric paper names the authors it
 * cites. Only the multi-author forms count; a lone "Study 2" or "Model 3" must not. The
 * number must touch the name: with a space allowed, "Miller and Cohen 5 decades ago"
 * counted (cross-model consult, Sonnet, 2026-09-25).
 */
const AUTHOR_NUMBER_MENTION = new RegExp(
  String.raw`${NARRATIVE_START}${NARRATIVE_SURNAME}(?:\s+et\s+al\.|\s+(?:and|&)\s+${NARRATIVE_SURNAME})(?:\d{1,3}|[¹²³⁰⁴-⁹]+)(?!\d)`,
  'gu',
);

export interface NarrativeSignals {
  /** Narrative author-year mentions: "Jovanovic (1982)". */
  mentions: number;
  /** Distinct works among them — a table naming the same 20 studies 200 times counts 20. */
  distinctWorks: number;
  /** Author mentions followed by a citation number: "Gelstein et al.2". */
  authorNumberMentions: number;
}

/**
 * Narrative citation signals in the body (before the reference section).
 *
 * `countAuthorYearComma` / `countAuthorYearNoComma` see only the PARENTHETICAL forms, so a
 * paper that cites narratively — economics and finance journals almost always do — had an
 * author-year total of 0, and a few table headers "[1] [2] [3]", equation numbers or
 * footnote digits then decided it was numeric.
 *
 * A mention followed directly by a numeric citation ("Treiman (1977)¹⁷", "Lee et al.
 * (2018).³") belongs to a numeric paper that names its authors, and is not counted.
 */
export function countNarrativeSignals(text: string): NarrativeSignals {
  const refStart = findReferenceSectionStart(text);
  const body = refStart !== null ? text.slice(0, refStart) : text;
  const pattern = new RegExp(NARRATIVE_AUTHOR_YEAR.source, 'gu');
  let mentions = 0;
  const works = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(body)) !== null) {
    const end = m.index + m[0].length;
    if (NUMERIC_CITATION_FOLLOWS.test(body.slice(end, end + 4))) continue;
    if (firstWordIsLabel(m[0])) continue;
    mentions++;
    works.add(m[0].replace(/\s+/g, ' ').toLowerCase());
  }
  const authorNumberMentions = [...body.matchAll(new RegExp(AUTHOR_NUMBER_MENTION.source, 'gu'))]
    .filter((a) => !firstWordIsLabel(a[0])).length;
  return { mentions, distinctWorks: works.size, authorNumberMentions };
}

/** Check if reference list starts with numbered entries */
function hasNumberedReferenceList(text: string): boolean {
  // Find a reference-section header
  let refStart = text.search(/\n\s*(?:References|Bibliography|Literature)\s*\n/i);

  // Fallback: detect headerless numbered reference lists (PNAS, Science, etc.)
  // Look in the last 40% of the document for a "1.\t" pattern followed by "2.\t"
  if (refStart === -1) {
    const minStart = Math.floor(text.length * 0.6);
    const tailText = text.slice(minStart);
    const numberedListMatch = tailText.match(
      /(?:^|\n)(1\.\s)/m
    );
    if (numberedListMatch && numberedListMatch.index !== undefined) {
      const after = tailText.slice(numberedListMatch.index, numberedListMatch.index + 500);
      if (/\n2\.\s/m.test(after) && /\n3\.\s/m.test(after)) {
        refStart = minStart + numberedListMatch.index;
      }
    }
  }

  if (refStart === -1) return false;

  const after = text.slice(refStart).slice(0, 2000); // look at first 2000 chars of refs
  const numberedLines = (after.match(/^\s*(?:\d+\.\s|\[\d+\]\s)/gm) || []).length;
  const totalNonEmptyLines = (after.match(/^\s*\S/gm) || []).length;

  // If enough reference lines are numbered → numeric reference list.
  // Multi-line refs (title, journal, DOI on separate lines) typically have
  // 20-35% numbered lines. Use 0.20 threshold with minimum 5 numbered lines.
  if (totalNonEmptyLines > 2 && numberedLines >= 5 && numberedLines / totalNonEmptyLines > 0.20) {
    return true;
  }

  // Sequential numbering check: if "1.", "2.", "3.", "4.", "5." appear in order,
  // it's a numbered reference list regardless of ratio. Nature papers have
  // numbers on their own lines with multi-line continuation text, so ratio can be low.
  const seqCheck = after.match(/(?:^|\n)\s*(\d+)\.\s/gm);
  if (seqCheck && seqCheck.length >= 5) {
    const nums = seqCheck.map(m => parseInt(m.trim(), 10));
    let sequential = true;
    for (let i = 1; i < Math.min(nums.length, 8); i++) {
      if (nums[i] !== nums[i - 1] + 1) { sequential = false; break; }
    }
    if (sequential && nums[0] === 1) return true;
  }

  return false;
}

/** Check for Vancouver-style author format (Smith JA,) in reference list */
function hasVancouverAuthors(text: string): boolean {
  const after = findRefSectionText(text);
  if (!after) return false;
  // Vancouver: "Smith JA, Jones BC." — no comma between last name and initials
  const vcMatches = (after.match(/[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+\s+[A-Z]{1,4}[,;.]/g) || []).length;
  return vcMatches >= 3;
}

/** Check for IEEE/PNAS author format (J. A. Smith, or single-initial W. Yang) in reference list */
function hasIEEEAuthors(text: string): boolean {
  const after = findRefSectionText(text);
  if (!after) return false;
  // IEEE: "[1] J. A. Smith and B. C. Jones, ..." or PNAS: "1.\tJ. A. Smith et al., ..."
  // The leading initial is required; ADDITIONAL initials are optional — so a
  // single-initial author "[1] W. Yang" matches as well as the two-initial
  // "J. A. Smith". The earlier pattern made the second initial's period
  // mandatory ([A-Z]?\.), so a single-initial IEEE author was missed, the IEEE
  // signal read 0, and the numeric branch mis-detected vancouver — routing the
  // surname-first Vancouver parser at an initials-first IEEE list, which kept
  // "W. Yang" whole instead of extracting "Yang" (regression testing cycle 6,
  // ieee_access_2 — references F1 1.000 → 0.000 against the real pdftotext text).
  const ieeeMatches = (after.match(/(?:\[\d+\]|\d+\.)\s*[A-Z]\.\s*(?:[A-Z]\.\s*)*[A-Z][a-z]/g) || []).length;
  return ieeeMatches >= 2;
}

/** Check for bare year after authors (AOM/ASA/Chicago) */
function hasBareYearAfterAuthors(text: string): boolean {
  const after = findRefSectionText(text);
  if (!after) return false;
  // Pattern: "Author. 2020. Title" — year NOT in parentheses, after a period
  // Matches both initials (J. A. 2020.) and full names (Eduardo. 2006.)
  // Allow double period (PMC ASA format: "G.. 2021.") and close-paren before period ("(AAPOR). 2016.")
  // Include Unicode curly quotes (\u201C \u201D \u2018 \u2019) alongside ASCII quotes
  const bareYearMatches = (after.match(/[A-Za-z)]\.{0,2}\s+(?:19|20)\d{2}[a-z]?\.\s+[A-Z"'\u201C\u201D\u2018\u2019]/g) || []).length;
  return bareYearMatches >= 3;
}

/** Check for Nature-style year at end: (2020). */
function hasYearAtEnd(text: string): boolean {
  const after = findRefSectionText(text);
  if (!after) return false;
  // Nature/PNAS: "...pages (2020)." at end of reference
  // Also allow DOI/URL after the year-period: "(2020). https://doi.org/..."
  const endYearMatches = (after.match(/\((?:19|20)\d{2}[a-z]?\)\.(?:\s*$|\s+(?:https?:|doi[.:]|10\.\d))/gm) || []).length;
  return endYearMatches >= 3;
}

/**
 * Find reference section text, with fallback for headerless numbered lists.
 * Returns first ~3000 chars of the reference section, or null.
 */
function findRefSectionText(text: string): string | null {
  let refStart = text.search(/\n\s*(?:References|Bibliography|Literature)\s*\n/i);
  if (refStart === -1) {
    // Fallback: numbered list in last 40%
    const minStart = Math.floor(text.length * 0.6);
    const tailText = text.slice(minStart);
    const m = tailText.match(/(?:^|\n)(1\.\s)/m);
    if (m && m.index !== undefined) {
      const after = tailText.slice(m.index, m.index + 500);
      if (/\n2\.\s/m.test(after) && /\n3\.\s/m.test(after)) {
        refStart = minStart + m.index;
      }
    }
  }
  if (refStart === -1) return null;
  return text.slice(refStart).slice(0, 3000);
}

// ── main detector ────────────────────────────────────────────────────────

export function detectCitationStyle(rawText: string): StyleDetectionResult {
  // Same name folding as the detectors, so a "(Lewin‐Koh, 2017)" counts here as it is detected there.
  const text = foldNameTypography(rawText);
  // Count signals for each paradigm
  const bracketCount = countBracketCitations(text);
  const superscriptCount = countSuperscriptCitations(text);
  const plainDigitCount = countPlainDigitSuperscripts(text);
  const commaCount = countAuthorYearComma(text);
  const noCommaCount = countAuthorYearNoComma(text);

  // Plain digit superscripts (from PDF extraction) count toward superscript total
  const effectiveSuperscriptCount = superscriptCount + plainDigitCount;

  // Parenthetical numeric (N) — only count if bracket/superscript citations are scarce
  const parenNumericCount = (bracketCount + effectiveSuperscriptCount) < 3
    ? countParentheticalNumeric(text)
    : 0;

  const numericTotal = bracketCount + effectiveSuperscriptCount + parenNumericCount;
  const authorYearTotal = commaCount + noCommaCount;

  const numberedRefs = hasNumberedReferenceList(text);
  const vancouverAuthors = hasVancouverAuthors(text);
  const ieeeAuthors = hasIEEEAuthors(text);
  const bareYear = hasBareYearAfterAuthors(text);
  const yearAtEnd = hasYearAtEnd(text);
  const fullFirstNames = hasFullFirstNames(text);

  // ── Determine paradigm ──

  // Author-year patterns (Author, Year) are very high-precision signals — almost never
  // false positives. Parenthetical numeric (N) and plain-digit superscripts are noisy
  // (sample sizes, stats, decimal values in psychology papers).
  // Bracket [N] and Unicode superscript signals are high-precision.
  const hardNumericCount = bracketCount + superscriptCount; // Unicode superscripts only
  const softNumericCount = parenNumericCount + plainDigitCount; // noisy signals

  // Author-year signals get a 2x credibility multiplier against soft numeric signals
  // but compete 1:1 against hard numeric signals (brackets/superscripts)
  // Author-year evidence is counted member by member: the paren counters miss every citation
  // inside a `;`-bundle, so every clause of the vote below reads the larger of the two counts
  // (one paper, one weight, however its citations are grouped; d-c4449e).
  const authorYearMembers = countAuthorYearMembers(text);
  const authorYearEvidence = Math.max(authorYearTotal, authorYearMembers);
  const effectiveAuthorYearForComparison = authorYearEvidence * 2;
  const effectiveNumericForComparison = hardNumericCount + softNumericCount;

  // Narrative author-year citations ("Jovanovic (1982)") veto the numeric paradigm when
  //  - they EXCEED brackets + Unicode superscripts, so a numeric paper that also names a
  //    few authors stays numeric;
  //  - there are at least 5, so a stray "Act (2010)" cannot decide a paper; and
  //  - the paper names more distinct works that way than it names authors followed by a
  //    citation number ("Gelstein et al.2"). A numeric replication report whose tables list
  //    its 22 target studies 200 times has 93 such mentions in its own prose.
  // Not folded into the author-year count: the style choice below (APA/Harvard/AOM) still reads
  // the parenthetical forms, and a numeric paper with 3+ narrative mentions would otherwise
  // lose the `authorYearEvidence < 3` clause that its brackets correctly win today.
  const narrative = countNarrativeSignals(text);
  // A numbered reference list makes the plain-digit citations real evidence: a paper whose
  // references are numbered and that carries more plain-digit citations than narrative
  // mentions is numeric (d-3b0bed: 6 narrative mentions outvoted 40 plain-digit citations).
  // Both rules here and below trust only a member-level count of author-year citations: the
  // paren counters miss every citation inside a `;`-bundle, and an APA paper citing mostly in
  // bundles (2 counted, 47 real) was read as numeric (corpus check, 0.7.91).
  const authorYearScarce = authorYearEvidence <= 2;
  const narrativeNumericRival = numberedRefs && authorYearScarce ? hardNumericCount + plainDigitCount : hardNumericCount;
  const narrativeDominates =
    narrative.mentions >= 5 &&
    narrative.mentions > narrativeNumericRival &&
    narrative.distinctWorks > narrative.authorNumberMentions;

  // One or two author-year parentheticals in a paper with a numbered reference list and at
  // least ten times as many numeric citations are strays — "(WHO, 2020)" naming a source,
  // "(IEEE, 2009)" naming a standard — not the paper's citation style. Every rule below that
  // demanded authorYearTotal === 0 let a single stray overrule the whole paper (3 superscript
  // papers in the JATS gold, 34 to 301 numeric citations each, 0 links; d-7d5e43).
  // The two rules that need a numbered list read only forms that name a person (isNonPersonForm).
  const personEvidence = numberedRefs
    ? Math.max(countAuthorYearComma(text, true) + countAuthorYearNoComma(text, true), countAuthorYearMembers(text, true))
    : authorYearEvidence;
  const authorYearAbsent =
    authorYearEvidence === 0 ||
    (personEvidence <= 2 && numberedRefs && hardNumericCount + softNumericCount >= 10 * personEvidence);

  const isNumeric = !narrativeDominates && (
    // Strong numeric signals (brackets or superscripts) dominate AND no meaningful author-year signal
    // If there are 3+ author-year citations, those are high-precision — require overwhelming numeric evidence
    (hardNumericCount >= 3 && hardNumericCount > authorYearEvidence * 3 && authorYearEvidence < 3) ||
    (hardNumericCount >= 3 && hardNumericCount > authorYearEvidence && authorYearAbsent) ||
    // Soft numeric signals need to overwhelm boosted author-year count
    // BUT: require at least one hard signal (brackets/superscripts) or a numbered reference list.
    // Plain digit "superscripts" alone are too noisy (page numbers, table cells, stat values).
    // AND: if there are ANY author-year citations, soft signals alone cannot win.
    (effectiveNumericForComparison >= 3 && effectiveNumericForComparison > effectiveAuthorYearForComparison && authorYearAbsent && (hardNumericCount > 0 || numberedRefs)) ||
    // Numbered reference list with no author-year at all
    (numberedRefs && authorYearAbsent) ||
    // A numbered list and brackets outnumbering author-year forms at least eight to one: the
    // author-year forms are names inside titles or taxonomic authorities ("Lagostrophus
    // fasciatus (Péron & Lesueur, 1807) [1]"), not the citation style. Two corpus papers with
    // 72 and 178 bracket citations against 4 and 17 such forms were read as APA, so all their
    // citations were lost (0.7.94, d-72dab7).
    (numberedRefs && hardNumericCount >= 30 && hardNumericCount >= 8 * personEvidence));

  if (isNumeric && numericTotal > authorYearEvidence) {
    // ── NUMERIC paradigm ──
    const total = Math.max(numericTotal, 1);

    if (ieeeAuthors || (bracketCount > 0 && ieeeAuthors)) {
      return {
        style: 'ieee',
        paradigm: 'numeric',
        confidence: Math.min(0.95, 0.6 + (bracketCount / total) * 0.35),
      };
    }

    // Discriminator between bracketed Vancouver / IEEE and superscript Nature / AMA.
    // Use only the HARD superscript signal (Unicode superscript chars) against
    // bracketCount; `effectiveSuperscriptCount` adds `plainDigitCount`, a noisy
    // PDF-extraction proxy that includes stats decimals, page numbers, and table
    // cells. When a paper has a meaningful bracketed-citation count (≥ 5), real
    // bracket citations should dominate noisy plain-digit superscripts.
    const hardSupVsBrackets = bracketCount >= 5
      ? superscriptCount > bracketCount
      : effectiveSuperscriptCount > bracketCount;
    if (hardSupVsBrackets) {
      // Superscript → Nature or AMA
      if (yearAtEnd) {
        return {
          style: 'nature',
          paradigm: 'numeric',
          confidence: Math.min(0.95, 0.6 + (effectiveSuperscriptCount / total) * 0.35),
        };
      }
      // AMA: Vancouver-style refs (LastName Initials) with superscript citations
      if (vancouverAuthors) {
        return {
          style: 'ama',
          paradigm: 'numeric',
          confidence: Math.min(0.90, 0.5 + (effectiveSuperscriptCount / total) * 0.35),
        };
      }
      return {
        style: 'nature',
        paradigm: 'numeric',
        confidence: Math.min(0.85, 0.5 + (effectiveSuperscriptCount / total) * 0.3),
      };
    }

    // Bracket → Vancouver (default numeric bracket style)
    if (vancouverAuthors || numberedRefs) {
      return {
        style: 'vancouver',
        paradigm: 'numeric',
        confidence: Math.min(0.95, 0.6 + (bracketCount / total) * 0.35),
      };
    }

    // Generic bracket numeric
    return {
      style: 'vancouver',
      paradigm: 'numeric',
      confidence: Math.min(0.85, 0.5 + (bracketCount / total) * 0.3),
    };
  }

  // ── AUTHOR-YEAR paradigm ──

  // Check for bare year (AOM/ASA/Chicago)
  // Bare year in references is a strong signal — AOM/ASA/Chicago all use their own citation format,
  // but their REFERENCES use bare years (no parentheses around year).
  const chicagoJournal = hasChicagoJournalFormat(text);

  if (bareYear) {
    const total = Math.max(authorYearTotal, 1);
    if (noCommaCount > commaCount) {
      // No-comma citations + bare year refs → ASA or Chicago-AD
      if (fullFirstNames) {
        // Full first names in refs. Differentiate by journal format:
        // Chicago: "Vol (Issue): Pages" with spaces; ASA: "Vol(Issue):Pages" compact
        if (chicagoJournal) {
          return {
            style: 'chicago-ad',
            paradigm: 'author-year',
            confidence: Math.min(0.90, 0.55 + (noCommaCount / total) * 0.3),
          };
        }
        return {
          style: 'asa',
          paradigm: 'author-year',
          confidence: Math.min(0.85, 0.5 + (noCommaCount / total) * 0.3),
        };
      }
      // No full first names but no comma → likely ASA with initials
      return {
        style: 'asa',
        paradigm: 'author-year',
        confidence: Math.min(0.80, 0.5 + (noCommaCount / total) * 0.25),
      };
    }
    // Comma citations + bare year refs → AOM
    return {
      style: 'aom',
      paradigm: 'author-year',
      confidence: Math.min(0.85, 0.5 + (authorYearTotal / total) * 0.3),
    };
  }

  if (noCommaCount > commaCount && noCommaCount >= 3) {
    // No-comma dominant, no bare year → Harvard
    const total = Math.max(authorYearTotal, 1);
    return {
      style: 'harvard',
      paradigm: 'author-year',
      confidence: Math.min(0.95, 0.6 + (noCommaCount / total) * 0.35),
    };
  }

  // Default: APA (comma paradigm, most common)
  const total = Math.max(authorYearTotal, 1);
  return {
    style: 'apa',
    paradigm: 'author-year',
    confidence: Math.min(0.95, 0.6 + (commaCount / total) * 0.35),
  };
}
