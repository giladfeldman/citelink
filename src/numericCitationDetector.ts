/**
 * Numeric Citation Detection Module
 * Detects bracket [N] and superscript citation patterns used in
 * Vancouver, IEEE, Nature, and AMA styles.
 */

import type { DetectedCitation, ParsedCitationAuthor } from './citationDetector.js';
import { maskRepeatedPageLines } from './citationDetector.js';
import { withRejectSink } from './rejectCounts.js';

/**
 * Prefix patterns that indicate non-citation numbers ("Table 1", "Eq. (3)").
 *
 * END-anchored only, so it also fires when a word merely ENDS in a label token. That is
 * a known defect, and it is fixed ONLY for the bracket branch (see endsInBracketLabel).
 * The narrative, parenthetical "(n)" and standalone-line branches still use this regex
 * unchanged, on purpose: anchoring it there was measured to turn equation references
 * into citations — "we derive the stable (2) solution" and "as the baseline (3) shows"
 * go from skipped to emitted (cross-model consult, 2026-09-24). Nothing measured
 * supports that trade, so those branches keep their old behaviour.
 */
const FALSE_POSITIVE_PREFIX =
  /(?:Table|Figure|Fig|Eq|Equation|Chapter|Section|Step|Item|page|pages|pp?|Appendix|Supplement|Panel|Part|Scheme|Algorithm|Listing|Line|Row|Column|Criterion|Condition|Model|Experiment|Sample|Group|Phase|Trial|Block|Protocol|Hypothesis|H\d+)\s*\.?\s*$/i;

/**
 * Label words that are ALSO nouns a paper cites a source FOR. As labels they are
 * capitalised and numbered bare ("Model 2"). Written in lowercase straight before a
 * bracket, they are prose ("the SIR model [13]") and the bracket is a citation.
 *
 * Only nouns with MEASURED examples are listed. Across 147 extracted texts, the
 * bracket after a lowercase noun was a citation for model (the numeric-paper hits),
 * sample, protocol and condition, and a label for none of them. The other label nouns
 * (step, item, hypothesis, criterion, algorithm, group, …) produced no example either
 * way. Reviewers named plausible label uses ("in step [3] of the algorithm",
 * "hypothesis [2] was supported"), so those nouns stay labels until data says
 * otherwise. Document-element nouns are never listed: "the following differential
 * equation [3]" is an equation number. Case-sensitive on purpose.
 */
const LOWERCASE_PROSE_NOUN = /^(?:model|sample|protocol|condition)$/;

/**
 * Lowercase nouns that are prose, not labels, when superscript digits are glued to them:
 * "the Louvain algorithm33", "a mouse model140", "the single-cell protocol29" (JATS link
 * test 2026-11-18: every such case was a citation). Capitalised, they stay labels.
 */
const GLUED_PROSE_NOUN = /^(?:model|sample|protocol|condition|algorithm)$/;

/** Short lowercase genome, locus and gene codes that carry their own digits ("chr1", "exon2",
 *  "sox10", "pax3", "tbx16", "myod1", "mir21", "unc13", "her1"). */
/** A unit or currency a glued formatted count follows ("kcal1,200", "US$1,500"). */
// Nouns that a count follows: people and things enrolled, sampled or counted (d-4cf2bf).
const GLUED_COUNT_NOUN = /^(?:patients|participants|subjects|respondents|individuals|people|persons|children|adults|women|men|mice|rats|animals|cases|controls|households|students|workers|families|samples|records|visits|admissions|deaths|births|infants|adolescents|volunteers|donors|users|employees|residents|members|pairs|sites|hospitals|schools|firms|countries)$/i;
const GLUED_COUNT_UNIT =/^(?:kcal|cal|kj|mg|g|kg|ml|l|mmol|usd|us\$|eur|gbp|n|rpm|bp|kb|cells?|\$|€|£)$/i;

const GLUED_SHORT_CODE = /^(?:chr|exon|sox|pax|tbx|hox|myo|myod|mir|let|lin|unc|her|nkx|fox|gata|wnt|fgf|bmp|shh|egr|ccl|cxcl|il|tlr|cyp|abc|slc|col|dlx|lhx|six|irx|isl|tal|ptf|neu|atoh|ngn|rag|mmp|klf|sp|rad|atg|pex|vps|sec|ire|eif|rpl|rps|mt|nd|cox|atp|cdc|cdk|day|dpf|hpf|wk|week|wave|dose|lane|well|plot|site|rep|bin|zone|loop|arm|type)$/;

/**
 * Glued digits on a name-shaped token ("Cytoscape29", "hg19") count only when a
 * confidently glued citation within this many characters carries a number within
 * GLUED_LOCAL_DISTANCE of theirs. Measured on the JATS link gold (2026-11-30): for
 * capitalised tokens of five or more letters, 48 of 56 cited ones fit and 25 of 34
 * non-citations did not; for gene symbols far fewer fit.
 */
const GLUED_LOCAL_WINDOW = 1500;
const GLUED_LOCAL_DISTANCE = 3;
/**
 * Brackets mark a bracket paper unless confidently glued superscript citations outnumber
 * them by more than this factor.
 */
const GLUED_OVER_BRACKET_RATIO = 2;
/**
 * In a glued-superscript paper, round-bracket groups are dropped when the glued
 * citations outnumber them by more than this factor.
 */
const PAREN_OVER_GLUED_RATIO = 3;

/** What a superscript citation can sit on: a letter or sentence punctuation. */
const SUPERSCRIPT_HOST_BEFORE = /[\p{L}.,;?!)\]"”’]/u;
/** Units a square or cube is an exponent of. */
const EXPONENT_UNIT = /^(?:mm|cm|km|nm|µm|μm|in|ft|ms|kg|mg|Hz)$/;

/** True when the text ends in a variable or unit that a ² or ³ is the exponent of ("R", "x", "kg/m", "cm"). */
function isExponentBase(before: string): boolean {
  const tok = (before.match(/[\p{L}µμ]+$/u) || [''])[0];
  return tok.length === 1 || EXPONENT_UNIT.test(tok);
}

/** Capital letters a ² or ³ is the exponent of in statistics: R², I², Q², T², F², H². */
const STATISTIC_CAPITAL = /^[RIQTFH]$/;

/** True when the text ends in one capital letter set apart after a word: "vitamin D", "Group A". */
function isNamedCapitalBase(before: string): boolean {
  const m = /(?:^|[^\p{L}\p{N}])(\p{L}{2,})\s+(\p{Lu})$/u.exec(before);
  return !!m && /^[A-Z]$/.test(m[2]) && !STATISTIC_CAPITAL.test(m[2])
    && !MATH_SYMBOL_CAPITAL.test(m[2]) && !MATH_SYMBOL_NOUN.test(m[1]);
}

/** A capital that is a maths symbol, not a name: the axis and variable letters X, Y, Z, or any
 *  capital after a word that introduces a symbol ("variable K²", "matrix A²"). 0.7.94 review. */
const MATH_SYMBOL_CAPITAL = /^[XYZ]$/;
const MATH_SYMBOL_NOUN = /^(?:variables?|parameters?|matri(?:x|ces)|vectors?|terms?|coefficients?|constants?|axis|axes|functions?|sets?|values?|operators?|predictors?|outcomes?|covariates?)$/i;

/**
 * The hosts a superscript citation may sit on besides a letter or sentence punctuation:
 * the last digit of a name that has letters ("COVID-19¹²", "IL-6³"), a percent sign
 * ("45%³¹"), or a space when nothing is glued after the superscript ("a note ³² here").
 * A power of ten ("10⁶", "×10⁶", "1x10⁶") and an isotope ("³²P", "¹H") stay out.
 */
function superscriptHostException(text: string, start: number, end: number): boolean {
  const prev = text[start - 1];
  if (prev === '%') return true;
  if (/\d/.test(prev)) {
    const tok = (text.slice(Math.max(0, start - 24), start).match(/\S+$/) || [''])[0];
    return /\p{L}/u.test(tok) && !/(?:^|[^\p{L}])[x×]?10$|\d[x×]10$/u.test(tok);
  }
  if (prev === ' ') {
    const glued = /[\p{L}\p{N}]/u.test(text[end] ?? '');
    const host = text[start - 2] ?? '';
    return !glued && /[\p{L}.,;)\]]/u.test(host);
  }
  return false;
}

/** Words that mark an author affiliation line. */
const AFFILIATION_WORD = /\b(?:Universit|Department|Dept\.|Institut|School|College|Hospital|Cent(?:er|re)|Faculty|Laborator|Division|Academy|Clinic|Foundation|Research)|@/i;

/**
 * Where the author affiliation labels end: the end of the last line, in the front matter,
 * that opens with superscript digits and names an institution ("¹ University of X").
 * Superscripts on names above it are affiliation labels, not citations. 0 when there is none.
 */
function affiliationLabelZoneEnd(text: string, superscriptDigits: string): number {
  const front = text.slice(0, Math.min(text.length, Math.max(6000, Math.floor(text.length * 0.15))));
  const line = new RegExp(`(?:^|\\n)[ \\t]*[${superscriptDigits}]+[ \\t]*\\p{L}[^\\n]*`, 'gu');
  let end = 0;
  let lm: RegExpExecArray | null;
  while ((lm = line.exec(front)) !== null) {
    if (AFFILIATION_WORD.test(lm[0])) end = lm.index + lm[0].length;
  }
  return end;
}

/** The bracket branch's label list: the same words as FALSE_POSITIVE_PREFIX. */
const BRACKET_LABEL_TAIL =
  /(?:Table|Figure|Fig|Eq|Equation|Chapter|Section|Step|Item|page|pages|pp?|Appendix|Supplement|Panel|Part|Scheme|Algorithm|Listing|Line|Row|Column|Criterion|Condition|Model|Experiment|Sample|Group|Phase|Trial|Block|Protocol|Hypothesis|H\d+)\s*\.?\s*$/i;

/**
 * True when the text before a bracket citation candidate ends in a non-citation label
 * ("Table [1]", "Eq. [3]", "Supplementary-Table [2]").
 *
 * 1. The label must be a WHOLE word. End-anchored matching fired on any word that merely
 *    ends in a label token, discarding the real citation after it: "relationship [5]"
 *    matched "p", "profitable" matched "table", "counterpart" matched "part".
 *    (ieee_access_2, 2026-09-24; the plain-digit branch got the same fix on 2026-06-07.)
 *    Three things may still stand before a label: a non-letter such as a space, a
 *    HYPHEN ("Supplementary-Table [2]", "Sub-Group [3]" are compound labels), or a
 *    lowercase letter directly before a CAPITALISED label, where extraction lost a space
 *    ("seeTable [1]"). A letter or digit before a lowercase label, or before a capital
 *    after a capital ("WGAN-GP", "CH4"), makes it the tail of another word.
 * 2. A lowercase prose noun directly before the bracket is not a label. With a period
 *    between, it keeps the old reading, because "our model. [3]" ends a sentence.
 */
export function endsInBracketLabel(before: string, tail: RegExp = BRACKET_LABEL_TAIL): boolean {
  const m = tail.exec(before);
  if (!m) return false;
  const label = m[0].replace(/[\s.]+$/, '');
  const prev = m.index > 0 ? before[m.index - 1] : '';
  if (/[\p{L}\p{N}]/u.test(prev)) {
    const lostSpace = /\p{Ll}/u.test(prev) && /^\p{Lu}/u.test(label);
    if (!lostSpace) return false;
  }
  if (LOWERCASE_PROSE_NOUN.test(label) && !m[0].includes('.')) return false;
  return true;
}

/**
 * True when the WHOLE string is one number written with thousands separators
 * ("1,234", "12,345,678"): digit groups of exactly three after the first, no
 * spaces, no ranges.
 *
 * Only the parenthetical "(n)" branch asks this, because round brackets in prose
 * do hold formatted counts ("(1,234)"). Inside a citation marker — "[110,111]",
 * a superscript "¹¹⁰,¹¹¹", "Smith [110,111]" — the comma always separates
 * reference numbers. expandNumericRange used to collapse such commas everywhere,
 * which dropped "[110,111]" (read as 110111, then rejected as too large), turned
 * "[3-5,110]" into the range 3–5110 (citations 3 to 102, 98 of them invented),
 * read "[12,345,678]" as [12345, 678], and emitted the superscript "¹¹⁰,¹¹¹" as
 * citation 110111 (SaneCite report, 2026-11-17).
 */
export function isThousandsFormattedNumber(s: string): boolean {
  return /^\d{1,3}(?:,\d{3})+$/.test(s.trim());
}

/**
 * True when any member of a list or range is a formatted count: "1,234, 2,345" (members
 * split at a comma followed by a space) and "1,200–1,500" (a dash pair whose two sides
 * are both counts; "3-5,110" is the range 3-5 and citation 110). Used only by the
 * round-bracket branch, where prose does hold counts. Square brackets, glued digits and
 * standalone lines are not asked: there "[110,111]" and "screening276,277" are citations.
 */
export function hasThousandsFormattedMember(s: string): boolean {
  return s.trim().split(/,\s+/).some(part => {
    if (isThousandsFormattedNumber(part)) return true;
    const pair = part.match(/^\s*([\d,]+)\s*[–—-]\s*([\d,]+)\s*$/);
    return !!pair && isThousandsFormattedNumber(pair[1]) && isThousandsFormattedNumber(pair[2]);
  });
}

/**
 * Something about a numeric citation's numbers that a reader should check, attached to
 * the citation as `numericIssues` instead of being decided silently:
 * - `long-range`: a range of more than 100 numbers ("[1–150]"), expanded in full.
 * - `range-too-long`: a range of more than 500 numbers; only its two ends are kept.
 * - `reversed-range`: a range whose end is below its start ("[5–3]"); both numbers kept.
 * - `member-implausible`: a member above 500 ("[124133,140–147]", extraction-glued
 *   digits); dropped, the other members kept.
 * - `member-above-reference-count`: a member above the number of entries in the
 *   numbered reference list; kept, since a citation to a missing entry is itself a finding.
 */
export interface NumericCitationIssue {
  kind: 'long-range' | 'range-too-long' | 'reversed-range' | 'member-implausible' | 'member-above-reference-count';
  /** The part of the citation the issue is about ("1-150", "124133"). */
  text: string;
}

/** A range longer than this is kept as its two ends only. */
const MAX_RANGE_SPAN = 500;
/** A range longer than this is expanded but flagged. */
const LONG_RANGE_SPAN = 100;

/**
 * Expand a citation-number list like "1,3-5,7" into [1,3,4,5,7], and say what was
 * unusual about it (see NumericCitationIssue). Every comma is a list separator, with or
 * without a following space; a caller that may be looking at a formatted count checks
 * isThousandsFormattedNumber first.
 *
 * Until 0.7.90 a range over 100 numbers was cut at 100 and a reversed range ("5-3")
 * yielded nothing, both silently.
 */
export function expandNumericRangeDetailed(rangeStr: string): { numbers: number[]; issues: NumericCitationIssue[] } {
  const numbers: number[] = [];
  const issues: NumericCitationIssue[] = [];
  for (const part of rangeStr.split(/\s*,\s*/)) {
    const rangeMatch = part.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      if (end < start) {
        numbers.push(start, end);
        issues.push({ kind: 'reversed-range', text: part.trim() });
      } else if (end - start + 1 > MAX_RANGE_SPAN) {
        numbers.push(start, end);
        issues.push({ kind: 'range-too-long', text: part.trim() });
      } else {
        for (let i = start; i <= end; i++) numbers.push(i);
        if (end - start + 1 > LONG_RANGE_SPAN) issues.push({ kind: 'long-range', text: part.trim() });
      }
    } else {
      const n = parseInt(part.trim(), 10);
      if (!isNaN(n)) numbers.push(n);
    }
  }
  return { numbers, issues };
}

/** The numbers of expandNumericRangeDetailed, without the issues. */
export function expandNumericRange(rangeStr: string): number[] {
  return expandNumericRangeDetailed(rangeStr).numbers;
}

/**
 * The number of entries in a NUMBERED reference list ("1. Smith J...", "[2] Lee K..."),
 * or undefined when the list is not numbered at line starts. Collects the numbers that
 * start a line after referenceSectionStart and returns the largest one up to which at
 * least half of the numbers appear as labels (at least five labels, starting within
 * 1-3). PDF extraction joins lines and loses labels at page and column breaks, so a
 * strict 1, 2, 3 chain stops early: in two Royal Society papers it stopped at 20 and 18
 * of 65+ and 81+ entries (0.7.90 corpus check). A stray year or page number at a line
 * start is too far above the labels to meet the half rule.
 */
export function estimateNumberedReferenceCount(text: string, referenceSectionStart?: number): number | undefined {
  if (referenceSectionStart === undefined) return undefined;
  const section = text.slice(referenceSectionStart);
  const labelAtLineStart = /^[ \t]*\[?(\d{1,4})(?:[.)\]]|[ \t])[ \t]*\S/gm;
  const labels = new Set<number>();
  let m: RegExpExecArray | null;
  while ((m = labelAtLineStart.exec(section)) !== null) {
    const n = parseInt(m[1], 10);
    if (n >= 1 && n <= 1500) labels.add(n);
  }
  const sorted = [...labels].sort((a, b) => a - b);
  if (sorted.length < 5 || sorted[0] > 3) return undefined;
  let best: number | undefined;
  sorted.forEach((n, i) => {
    if (i + 1 >= 5 && (i + 1) * 2 >= n) best = n;
  });
  return best;
}

/** Drop members above 500 and flag members above the reference count; returns the kept numbers. */
function screenMembers(numbers: number[], refCount: number | undefined, issues: NumericCitationIssue[]): number[] {
  // A backwards range with an implausible end is an abbreviated year or page range
  // ("[2019–20]", "[1234–45]"), not citation 20 (cross-model review 2026-11-30).
  if (issues.some(i => i.kind === 'reversed-range') && numbers.some(n => n > 500)) return [];
  // A long range running past 500 is a range of values, not citations: "[400–700] nm".
  // (Nothing is dropped for lying above the reference-count ESTIMATE: on PDF text it ran
  // low in 33 of 312 corpus papers, 0.7.90 corpus check.)
  if (numbers.length > 10 && numbers.some(n => n > 500)) return [];
  // A range of more than 500 numbers keeps only its ends, which must not leave the
  // start standing as a citation ("[1–1000]" is not citation 1).
  if (issues.some(i => i.kind === 'range-too-long')) return [];
  const kept: number[] = [];
  for (const n of numbers) {
    if (n > 500) {
      issues.push({ kind: 'member-implausible', text: String(n) });
      continue;
    }
    if (refCount !== undefined && n > refCount) issues.push({ kind: 'member-above-reference-count', text: String(n) });
    kept.push(n);
  }
  return kept;
}

/**
 * An interval named directly before the bracket. Every word here was checked against
 * the 9,138-text corpus (2026-11-18), because nouns are where intervals and citations
 * collide: "conceptual domains [6, 7]", "the Memory scale [5, 53]", "coalition support
 * [30, 31]", "20 m intervals [36, 46]" and "social interaction range [29, 42]" are all
 * citations. So "interval"/"range" count only when singular AND introduced by an
 * article, a determiner, a comma or a sentence start ("the interval [30, 150]",
 * ", range [18, 73]"), or followed by "of" ("the range of [0, 1]"); and the
 * statistical interval labels count on their own ("95% CI [13, 37]", "IQR [16, 30]").
 * scale, support, domain, window and bounds are deliberately NOT here, nor "PI"
 * ("low PI [31, 32]" in the corpus is an abbreviation followed by a citation).
 * Singular only: one bracket holds one interval, while a plural names a method a paper
 * cites ("bootstrapped CIs [7, 8]", "Wilson confidence intervals [12, 13]").
 */
const INTERVAL_NOUN_BEFORE = new RegExp(
  [
    String.raw`(?:(?:^|[.!?]\s+|[,;(]\s*|\b(?:the|an?|this|that|its|their|unit|closed|open|whole|full)\s+)(?:interval|range)|\b(?:interval|range)\s+of)\s*$`,
    String.raw`\b(?:(?:confidence|credible|credibility|compatibility|prediction|uncertainty)\s+interval|CI|CrI|HDI|HPD|IQR)\s*$`,
    String.raw`\buniform(?:ly)?(?:\s+(?:from|on|over|in|between))?\s*$`,
  ].join('|'),
  'i',
);
/** The labels that make a DASH pair an interval: statistical intervals and "the interval". */
const DASH_INTERVAL_LABEL_BEFORE =
  /(?:\b(?:(?:confidence|credible|credibility|compatibility|prediction|uncertainty)\s+interval|CI|CrI|HDI|HPD|IQR)|\b(?:the|an?)\s+interval)\s*$/i;
/** A math operator directly before the bracket ("x ∈ [1,100]", "CI = [5, 39]", "~ U[1,100]"). */
const INTERVAL_OPERATOR_BEFORE = /(?:[∈∉=≤≥<>⊂⊆×~∼]\s*|[~∼]\s*\p{Lu})$/u;
/**
 * A lone capital glued to the bracket counts only with an operator after it
 * ("F[1, 101] < 1"): on its own it is as often a citation whose space the extraction
 * lost ("vitamin D[12, 45]", "hepatitis B[23,24]").
 */
const GLUED_CAPITAL_BEFORE = /(?:^|[^\p{L}\p{N}])\p{Lu}$/u;
const OPERATOR_AFTER = /^\s*[=<>≤≥]/;
/**
 * A measurement unit directly after the bracket ("[10,200] ms", "CI [5, 32]%").
 * Not "points": "Over [51, 52] points out that" is a citation followed by a verb.
 */
const INTERVAL_UNIT_AFTER =
  /^\s*(?:%|‰|°|(?:ms|msec|sec|min|hrs?|Hz|kHz|MHz|mm|cm|km|nm|mg|kg|ml|mL|dB|px|pixels?|years?|yrs?|months?|weeks?|days?)\b)/;

/**
 * True when a bracket of exactly two plain integers ("[1,100]", "[2, 500]") is a
 * numeric INTERVAL rather than a citation list, judged by its surroundings: a math
 * operator before it ("x ∈ [1,100]", "~ U[1,100]", "CI = [5, 39]"), a glued lone capital
 * with an operator after it ("F[1, 101] < 1"), a named interval directly before it (see
 * INTERVAL_NOUN_BEFORE), or a unit directly after it ("[10,200] ms"). A dash pair
 * ("CI [13–37]") counts on the first three only. The numbers alone never decide it: "shown before [12,110]"
 * is a citation. Lists with a range part or a third member are never intervals.
 *
 * v0.7.89 made every bracket comma a list separator, which turned these intervals into
 * citations (v0.7.88 skipped the no-space forms only by reading "1,100" as 1100, and
 * already emitted the spaced "[1, 100]" and "95% CI [13, 37]"). Measured 2026-11-18.
 */
export function isIntegerIntervalBracket(inner: string, before: string, after: string): boolean {
  const operator = INTERVAL_OPERATOR_BEFORE.test(before) ||
    (GLUED_CAPITAL_BEFORE.test(before) && OPERATOR_AFTER.test(after));
  // A dash pair is far more often a citation range ("[13–17]"), so only an operator, a
  // statistical label or "the interval" makes it one ("95% CI [13–37]"); never "range"
  // ("within their range [68-70]" is a corpus citation) and never a unit after it.
  if (/^\s*\d+\s*[-–—]\s*\d+\s*$/.test(inner)) return operator || DASH_INTERVAL_LABEL_BEFORE.test(before);
  const named = operator || INTERVAL_NOUN_BEFORE.test(before);
  if (!/^\s*\d+\s*,\s*\d+\s*$/.test(inner)) return false;
  return named || INTERVAL_UNIT_AFTER.test(after);
}

/** Extract context around a position */
function extractContext(text: string, pos: number, len: number): string {
  const radius = 100;
  const start = Math.max(0, pos - radius);
  const end = Math.min(text.length, pos + len + radius);
  return text.slice(start, end);
}

/**
 * Why candidates were rejected, counted by reason ("glued:label-word", "paren:enumeration",
 * "glued:weak-token", ...). Pass an empty object to `detectNumericCitations` to fill it.
 */
export type NumericRejectCounts = Record<string, number>;


/**
 * A numbered list written in running prose: "to (1) examine X, (2) test Y, and (3) compare Z" or
 * "participants (1) rate the item and then (2) recall it" (d-c6df0b). The clause-boundary rule in the
 * round-bracket branch drops the later markers, which follow a comma or "and", but not the FIRST, which
 * follows an ordinary word ("to (1) examine"), so "(1)" was read as a citation of reference 1.
 *
 * What tells a list from citations is the marker AFTER this one: a list's next marker sits directly
 * after a list separator (", (2) test", "and (2) test", "; then (2) recall"), while a citation's next
 * one follows the words it supports ("later work (2) agrees"). A member is a single number followed by
 * a lowercase word that is not a connective ("(1) and (2) reported" stays two citations). The first
 * member needs a separator-led (n+1) member later in its sentence; a later member needs a
 * separator before itself and an (n-1) member earlier in its sentence.
 */
const ENUM_SEPARATOR = String.raw`(?:[,;]\s*(?:(?:and|or|then)\s+){0,2}|\b(?:and|or|then)\s+(?:then\s+)?)`;
const ENUM_ITEM_WORD = String.raw`\s+(?!(?:and|or|but|nor|to|in|of|for|with|as|at|by|on|that|which|who|were|was|is|are)\b)\p{Ll}`;
function isEnumerationRunMember(text: string, start: number, end: number, n: number): boolean {
  if (!new RegExp(`^${ENUM_ITEM_WORD}`, 'u').test(text.slice(end, end + 40))) return false;
  const ahead = text.slice(end, end + 400);
  const stop = ahead.search(/[.!?](?:\s+\p{Lu}|\s*$)|\n\s*\n/u);
  if (new RegExp(String.raw`${ENUM_SEPARATOR}\(${n + 1}\)${ENUM_ITEM_WORD}`, 'u').test(stop < 0 ? ahead : ahead.slice(0, stop))) return true;
  if (n < 2) return false;
  const behind = text.slice(Math.max(0, start - 400), start);
  const cut = Math.max(behind.lastIndexOf('. '), behind.lastIndexOf('? '), behind.lastIndexOf('! '), behind.lastIndexOf('\n\n'));
  const sentence = cut < 0 ? behind : behind.slice(cut + 2);
  return new RegExp(`${ENUM_SEPARATOR}$`, 'u').test(sentence) && new RegExp(String.raw`\(${n - 1}\)${ENUM_ITEM_WORD}`, 'u').test(sentence);
}

/**
 * Detect numeric bracket citations: [1], [1,2], [1-3], [1,3-5,7]
 *
 * `rejects`, when given, is filled with a count per reject reason: every candidate the
 * detector saw and dropped is counted once under the rule that dropped it, so a change
 * in what a rule rejects shows up as a change in its count.
 */
export function detectNumericCitations(
  rawText: string,
  referenceSectionStart?: number,
  rejects?: NumericRejectCounts,
): DetectedCitation[] {
  // A running header repeated on every page is page furniture, not citations (d-5a4c1a).
  // Length-preserving, so offsets still index the caller's string.
  // Its blanked lines are counted as `header:masked-line` when `rejects` is given.
  const text = withRejectSink(rejects, () => maskRepeatedPageLines(rawText));
  const reject = (reason: string, n = 1): void => {
    if (rejects && n > 0) rejects[reason] = (rejects[reason] ?? 0) + n;
  };
  const citations: DetectedCitation[] = [];
  const processedPositions = new Set<string>();
  // Square-bracket intervals skipped below ("95% CI [13, 37]"). They still count as
  // brackets for the paradigm gates further down: before the interval guard they were
  // emitted as citations, which kept the glued-digit, round-bracket and standalone-line
  // recovery branches off in stats-heavy texts. Without this, one corpus paper with 15
  // CI brackets lost them all and the glued-digit branch invented 33 citations
  // ("etap2", "k1", ".19") (2026-11-18).
  let intervalBrackets = 0;
  // Entries in a numbered reference list, when the list is numbered (else undefined).
  const refCount = estimateNumberedReferenceCount(text, referenceSectionStart);

  // ── Bracket patterns ──
  const bracketPattern =
    /\[(\d+(?:\s*[-–—]\s*\d+)?(?:\s*,\s*\d+(?:\s*[-–—]\s*\d+)?)*)\]/g;

  let m: RegExpExecArray | null;
  while ((m = bracketPattern.exec(text)) !== null) {
    // Skip citations within reference section
    if (referenceSectionStart !== undefined && m.index >= referenceSectionStart) { reject('bracket:reference-section'); continue; }

    // Skip false positives
    const before = text.slice(Math.max(0, m.index - 40), m.index);
    if (endsInBracketLabel(before)) { reject('bracket:label-before'); continue; }
    // A statistic's value printed in square brackets after a number, the statistic named the same
    // way earlier in the clause: "(mean [SD] age, 42 [11] years", "median [IQR] stay, 35 [28-44]
    // days" (AMA journals). Read as citation 11, it raised the highest number cited so far and the
    // real citations after it were dropped as out of order.
    if (/\d\s*$/.test(before) &&
        /\[(?:SD|SE|SEM|IQR|range|(?:95%\s*)?CI)\]/i.test(text.slice(Math.max(0, m.index - 120), m.index).split(/[.;]\s|[()]/).pop() ?? '')) {
      reject('bracket:statistic-value'); continue;
    }

    const posKey = `${m.index}-${m.index + m[0].length}`;
    if (processedPositions.has(posKey)) { reject('bracket:duplicate'); continue; }
    processedPositions.add(posKey);

    // A member above 500 is no reference number ("[1990–2000]", "[2008, 2010]"); the
    // other members of the list stay ("[12, 610]" -> 12), with the dropped one reported.
    // This is the rule single numbers always had, applied to every member.
    const expanded = expandNumericRangeDetailed(m[1]);
    const issues = expanded.issues;
    const numbers = screenMembers(expanded.numbers, refCount, issues);
    if (numbers.length === 0) { reject('bracket:no-plausible-member'); continue; }
    // "[1,100]" after "x ∈", "the range", or before "ms" is an interval, not citations 1 and 100.
    if (isIntegerIntervalBracket(m[1], before, text.slice(m.index + m[0].length, m.index + m[0].length + 12))) {
      intervalBrackets++;
      { reject('bracket:interval'); continue; }
    }
    // Skip if any number is 0 — reference numbers start at 1; [0, 1] is a math interval
    if (numbers.some(n => n === 0)) { reject('bracket:zero-member'); continue; }

    citations.push({
      raw: m[0],
      normalized: m[0],
      type: 'numeric' as any,
      citationStyle: 'parenthetical',
      authors: [] as ParsedCitationAuthor[],
      year: '',
      citationNumbers: numbers,
      position: { start: m.index, end: m.index + m[0].length },
      context: extractContext(text, m.index, m[0].length),
      ...(issues.length ? { numericIssues: issues } : {}),
    });
  }

  // ── Narrative numeric: "Smith [1]" or "Smith et al. [1,2]" ──
  const narrativePattern =
    /([A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+(?:\s+et\s+al\.?)?)\s*\[(\d+(?:\s*[-–—,]\s*\d+)*)\]/g;

  while ((m = narrativePattern.exec(text)) !== null) {
    if (referenceSectionStart !== undefined && m.index >= referenceSectionStart) { reject('narrative:reference-section'); continue; }

    // Check false positive: the "author" word is actually a prefix like Table, Figure, Section, etc.
    const authorWord = m[1].trim().replace(/\s+et\s+al\.?$/i, '');
    if (FALSE_POSITIVE_PREFIX.test(authorWord)) { reject('narrative:label-word'); continue; }

    const posKey = `${m.index}-${m.index + m[0].length}`;
    if (processedPositions.has(posKey)) { reject('narrative:duplicate'); continue; }

    // Check that the bracket part wasn't already captured
    const bracketStart = m.index + m[0].indexOf('[');
    const bracketPosKey = `${bracketStart}-${m.index + m[0].length}`;
    if (processedPositions.has(bracketPosKey)) { reject('narrative:duplicate'); continue; }
    processedPositions.add(posKey);

    const expandedN = expandNumericRangeDetailed(m[2]); // as in the bracket branch
    const narrativeIssues = expandedN.issues;
    const numbers = screenMembers(expandedN.numbers, refCount, narrativeIssues);
    if (numbers.length === 0) { reject('narrative:no-plausible-member'); continue; }
    if (numbers.some(n => n === 0)) { reject('narrative:zero-member'); continue; }
    // "Range [1,100]": the capitalised word is an interval noun, not an author.
    if (isIntegerIntervalBracket(m[2], text.slice(Math.max(0, m.index - 40), bracketStart),
      text.slice(m.index + m[0].length, m.index + m[0].length + 12))) { reject('narrative:interval'); continue; }

    const authorName = m[1].trim();
    const authors: ParsedCitationAuthor[] = [{
      raw: authorName,
      normalized: authorName.toLowerCase(),
      isEtAl: /et\s+al/i.test(authorName),
      isOrganization: false,
    }];

    citations.push({
      raw: m[0],
      normalized: m[0],
      type: 'numeric' as any,
      citationStyle: 'narrative',
      authors,
      year: '',
      citationNumbers: numbers,
      position: { start: m.index, end: m.index + m[0].length },
      context: extractContext(text, m.index, m[0].length),
      ...(narrativeIssues.length ? { numericIssues: narrativeIssues } : {}),
    });
  }

  // ── Superscript Unicode digits ──
  const superscriptMap: Record<string, string> = {
    '\u2070': '0', '\u00B9': '1', '\u00B2': '2', '\u00B3': '3',
    '\u2074': '4', '\u2075': '5', '\u2076': '6', '\u2077': '7',
    '\u2078': '8', '\u2079': '9',
  };
  const superscriptDigits = Object.keys(superscriptMap).join('');
  // A comma inside the list may carry one space ("results¹, ²"): until 0.7.90 the second
  // member was dropped, because a superscript after a space was never read.
  const superPattern = new RegExp(
    `[${superscriptDigits}](?:[${superscriptDigits}\\u207B–—-]|,\\s?(?=[${superscriptDigits}]))*`,
    'g',
  );

  const affiliationEnd = affiliationLabelZoneEnd(text, superscriptDigits);
  // The largest superscript citation number read so far: a citation is first cited in order.
  let maxSuperscript = 0;
  while ((m = superPattern.exec(text)) !== null) {
    if (referenceSectionStart !== undefined && m.index >= referenceSectionStart) { reject('superscript:reference-section'); continue; }

    // Must follow a letter or the punctuation a superscript can sit on, as in the
    // glued-digit branch: "results²", "cells.²", "(TLR4)³", "“pruning”⁴". Until 0.7.94 a
    // digit, a percent sign or a space before it lost the citation: "COVID-19¹²",
    // "45%³¹", "a note ³²". A digit counts only at the end of a name that has letters
    // (never "10⁶", "×10⁶", "x10⁶"); a space only when nothing is glued after the
    // superscript (never the isotope "³²P", "¹H").
    if (m.index > 0 && !SUPERSCRIPT_HOST_BEFORE.test(text[m.index - 1]) && !superscriptHostException(text, m.index, m.index + m[0].length)) { reject('superscript:host-before'); continue; }
    // A square or cube on a variable or unit is an exponent, not citation 2 or 3:
    // "R²", "χ²", "x³", "kg/m²", "4 cm²". A single capital letter after a word
    // ("vitamin D²", "Group A³") is a citation when its number is the next one first
    // cited; statistics written with a capital (R², I², Q², T², F², H²) stay exponents.
    const lone = m[0].replace(/[⁻,–—\s-]+$/, '');
    if (/^[²³]$/.test(lone)) {
      const before12 = text.slice(Math.max(0, m.index - 12), m.index);
      if (isExponentBase(before12)) {
        const nextNew = Number(superscriptMap[lone]) === maxSuperscript + 1;
        if (!(nextNew && isNamedCapitalBase(text.slice(Math.max(0, m.index - 40), m.index)))) { reject('superscript:exponent'); continue; }
      }
    }
    // Author affiliation labels: "John Smith¹, Jane Doe²" above a "¹ University of X" line.
    if (m.index < affiliationEnd && /\p{Lu}\p{Ll}+[,\s]*$/u.test(text.slice(Math.max(0, m.index - 30), m.index))) { reject('superscript:affiliation'); continue; }

    // The span ends at its last digit: "findings¹²," is "¹²", not "¹²,".
    const supRaw = m[0].replace(/[⁻,–—\s-]+$/, '');
    const posKey = `${m.index}-${m.index + supRaw.length}`;
    if (processedPositions.has(posKey)) { reject('superscript:duplicate'); continue; }
    processedPositions.add(posKey);

    // Convert superscript to ASCII digits
    let asciiStr = '';
    for (const ch of supRaw) {
      asciiStr += superscriptMap[ch] || ch;
    }
    // Replace minus sign (⁻) with dash
    asciiStr = asciiStr.replace(/\u207B/g, '-');

    asciiStr = asciiStr.replace(/\s+/g, '');

    const expandedS = expandNumericRangeDetailed(asciiStr);
    const supIssues = expandedS.issues;
    const numbers = screenMembers(expandedS.numbers, refCount, supIssues);
    if (numbers.length === 0) { reject('superscript:no-plausible-member'); continue; }
    if (numbers.some(n => n === 0)) { reject('superscript:zero-member'); continue; }
    maxSuperscript = Math.max(maxSuperscript, ...numbers);

    citations.push({
      raw: supRaw,
      normalized: `[${asciiStr}]`,
      type: 'numeric' as any,
      citationStyle: 'parenthetical',
      authors: [] as ParsedCitationAuthor[],
      year: '',
      citationNumbers: numbers,
      position: { start: m.index, end: m.index + supRaw.length },
      context: extractContext(text, m.index, supRaw.length),
      ...(supIssues.length ? { numericIssues: supIssues } : {}),
    });
  }

  // ── Plain digit superscripts (from PDF extraction) ──
  // When superscript numbers are extracted from PDFs, they often become plain
  // digits attached to the preceding text: "integrity1", "events5,", "adults.2,3",
  // "tumour,13", "pathogens;26", "(NETs).73", "“pruning”16", "TLRs84".
  //
  // Candidates are collected first and decided after, because two decisions need the
  // whole paper: which paradigm it is written in (brackets, round brackets or glued
  // superscripts), and whether a digit glued to a name-like token fits the citation
  // numbers around it (see GLUED_LOCAL_WINDOW).
  //
  // The FP word must be the ENTIRE preceding word, not a suffix of it ("follow-up26",
  // "online47" are citations; "page", "pp", "Table", "Fig" are labels).
  // (regression testing session 2026-06-07b cycle 3.)
  // Statistic and function names carry their own digit: "eta2", "chi2", "log2", "df2"
  // (0.7.90 corpus check: "eta2 = 0.22" fitted the citations around it).
  const PLAIN_DIGIT_FP_WORD =
    /^(?:Table|Tab|Tabs|Figure|Fig|Figs|Eq|Eqs|Equation|Chapter|Ch|Sec|Secs|Suppl|Section|Step|Item|page|pages|pp?|Appendix|Supplement|Panel|Part|Scheme|Algorithm|Listing|Line|Row|Column|Criterion|Condition|Model|Experiment|Sample|Group|Phase|Trial|Block|Protocol|Hypothesis|Version|vol|no|CO|H2O|COVID|SARS|mp|km|mg|kg|Hz|kHz|MHz|GHz|dB|mm|cm|nm|pH|eta|chi|log|ln|omega|epsilon|df)$/i;

  // The largest plausible citation number: the numbered reference list's length when
  // that is above 300 ("cells.464" in a paper with 906 references), else 300 as before
  // 0.7.90. The estimate never LOWERS the cap: on PDF text it ran low in 33 of 312
  // corpus papers (0.7.90 corpus check), and a low cap silently drops real citations.
  const gluedCap = Math.max(refCount ?? 0, 300);

  interface GluedCandidate {
    start: number;
    end: number;
    raw: string;
    digitStr: string;
    numbers: number[];
    issues: NumericCitationIssue[];
    /** Punctuation-separated, a lowercase word, or a plural acronym: no name-shape doubt. */
    strong: boolean;
    /** "1,200" / "276,277": a count or a list, decided by the citations around it. */
    countShape: boolean;
    /** An acronym ("DAVID6"): kept only as the next new citation number. */
    nextOnly: boolean;
    /** Glued straight to a letter ("Cytoscape7"), not set after a stop or a comma ("2023.7"). */
    nameGlued: boolean;
    contextAt: number;
    contextLen: number;
  }
  const gluedCandidates: GluedCandidate[] = [];

  // The separator may also be a Greek letter ("IL-1β65"), a percent sign after a value
  // ("exceeds 1%6") or a year ("not since 201612"): shapes that collide with protein names,
  // values and identifiers, so each is decided by its numbers (d-1fe53d).
  const plainDigitPattern = /((?<![\d.,])(?:19|20)\d{2}|[a-zA-Z.,;?!)"”’%Α-Ωα-ω])(\d{1,3}(?:[,–-]\d{1,3})*)/g;
  while ((m = plainDigitPattern.exec(text)) !== null) {
    if (referenceSectionStart !== undefined && m.index >= referenceSectionStart) { reject('glued:reference-section'); continue; }

    const sep = m[1];
    let digitStr = m[2];
    const firstNum = parseInt(digitStr, 10);
    if (firstNum > gluedCap || firstNum === 0) { reject('glued:first-over-cap-or-zero'); continue; }

    // ── False positive filtering ──

    // A shape decided only by its numbers, never by itself (d-1fe53d): '' when none.
    let weakShape = '';
    // A full stop and a capital after the digits: a sentence ends there ("in 2020.141 Generally",
    // "(over 70).21 Before", "CCR2.77 The").
    const sentenceAfter = /^\s+\p{Lu}/u.test(text.slice(m.index + m[0].length, m.index + m[0].length + 4));
    if (/^\d{4}$/.test(sep)) {
      // A year with the citation glued on: "not since 201612." Only after a space or an
      // opening bracket, and only a year up to 2030.
      if (Number(sep) > 2030 || (m.index > 0 && !/[\s(]/.test(text[m.index - 1]))) { reject('glued:year-context'); continue; }
      weakShape = 'year';
    } else if (sep === '%') {
      // "exceeds 1%6", "39.6%25": the percent sign closes a value.
      if (m.index === 0 || !/\d/.test(text[m.index - 1])) { reject('glued:percent-context'); continue; }
      weakShape = 'percent';
    } else if (/[Α-Ωα-ω]/.test(sep)) {
      // "IL-1β65", "TGF-β22", "HIF-1α29": a Greek letter ending a protein name. A lone Greek
      // letter after a space is a symbol ("parameter μ13").
      if (m.index === 0 || /\s/.test(text[m.index - 1])) { reject('glued:lone-letter'); continue; }
      // A name with Latin letters before the Greek one ("IL-1β", "TGF-β"); an integrin chain
      // ("αvβ3", "α5β1") has none (JATS wip4: 2 false links).
      const greekTok = (text.slice(Math.max(0, m.index - 30), m.index).match(/[^\s(\[,;]+$/) || [''])[0];
      if (!/[A-Za-z]{2}/.test(greekTok)) { reject('glued:greek-symbol'); continue; }
      weakShape = 'greek';
    }
    // Preceded by a digit: part of a larger number ("0.91", "41180", "IL-2,755"), unless a
    // sentence ends at a full stop after it ("Olfr78.140 These") or a percent sign follows.
    if (m.index > 0 && /\d/.test(text[m.index - 1]) && !weakShape) {
      if (sep !== '.' || !sentenceAfter) { reject('glued:digit-before'); continue; }
      // "Fig. 2.3 The", "Table 1.2 Results": a label's number, not a sentence end.
      const labelBefore = (text.slice(Math.max(0, m.index - 40), m.index).match(/([A-Za-z]+)\.?\s+\(?[\d.]+$/) || [])[1];
      if (labelBefore && PLAIN_DIGIT_FP_WORD.test(labelBefore)) { reject('glued:digit-before'); continue; }
      // A plain number before the full stop is a decimal value ("26.5 Gbp", "1.4 Mb", "pH 7.2,
      // 0.8 M"); a year ("in 2020.141") or a name ending in digits ("Olfr78.140") is not
      // (JATS wip4: 4 false links, all plain numbers).
      const numTok = (text.slice(Math.max(0, m.index - 20), m.index).match(/[^\s(\[]+$/) || [''])[0];
      if (/^\d+$/.test(numTok) && !/^(?:19|20)\d{2}$/.test(numTok)) { reject('glued:digit-before'); continue; }
      weakShape = 'period-after-number';
    }
    // Decimal numbers starting with a period ("= .31", "(.08)", ", .18", "0.12).60")
    // are effect sizes, not citations. A period after a closing parenthesis that closes
    // words is a sentence end: "(NETs).73" is citation 73.
    if (sep === '.' && m.index > 0) {
      const p = text[m.index - 1];
      if (/[\s=(<,]/.test(p)) { reject('glued:separator-context'); continue; }
      if (p === ')' && (m.index < 2 || /[\d.]/.test(text[m.index - 2]))) {
        // "(over 70).21 Before": a sentence ends there; decided by its numbers.
        if (!sentenceAfter || m.index < 2 || !/\d/.test(text[m.index - 2])) { reject('glued:separator-context'); continue; }
        weakShape = 'period-after-number';
      }
    }
    // A quote carries a citation only as a CLOSING quote: after a word or a sentence
    // mark ('"loss framing"23', '"gain framing."24'). After '=' or a space it opens a
    // value: 'colspan="2"' in markup is not citation 2 (0.7.90 corpus check: about
    // 12,000 such links in rendered analysis reports).
    if (/["”’]/.test(sep)) {
      const q = m.index > 0 ? text[m.index - 1] : '';
      if (!/[\p{L}.,;?!)]/u.test(q)) { reject('glued:opening-quote'); continue; }
    }
    // A comma, semicolon, question or exclamation mark carries a citation only after a
    // word of two or more letters or a closing parenthesis ("tumour,13", "cells;26",
    // "enriched?1"), never inside math ("(a,1)") or a list of numbers.
    if (/[,;?!]/.test(sep)) {
      const prevWord = text.slice(Math.max(0, m.index - 2), m.index);
      if (!/(?:\p{L}{2}|\))$/u.test(prevWord)) { reject('glued:separator-context'); continue; }
    }
    // A spaced continuation of a glued list: "programs10, 11", "results14, 15, 18".
    // Each extra member must be larger than the one before it, as in a citation list.
    {
      let tail = m.index + m[0].length;
      let prev = expandNumericRange(digitStr).slice(-1)[0] ?? 0;
      for (;;) {
        const cont = /^,\s(\d{1,3})(?=[\s.,;:)\]]|$)/.exec(text.slice(tail, tail + 8));
        if (!cont) break;
        const v = parseInt(cont[1], 10);
        if (v <= prev || v > gluedCap) { reject('glued:continuation-stopped'); break; }
        digitStr += cont[0];
        tail += cont[0].length;
        prev = v;
      }
    }
    const afterEnd = m.index + sep.length + digitStr.length;
    // Followed by a digit: part of a larger number.
    if (afterEnd < text.length && /\d/.test(text[afterEnd])) { reject('glued:digit-after'); continue; }
    // A citation ends a word: whitespace, punctuation or the end follows it. A slash,
    // hyphen or letter after the digits makes them part of a name: "Tgfbr1/Tgfbr2",
    // "Bmp2-dependent", "(MCP)1/CCL2". (JATS link test 2026-11-18: 0 of 1,177 glued
    // citations had anything else after them; 1,018 non-citations did.)
    if (afterEnd < text.length && !/[\s.,;:)\]"”’!?]/.test(text[afterEnd])) { reject('glued:not-word-end'); continue; }
    // A decimal point and digit after it make a value: "weight72.5", "cluster5.2".
    // Only when glued straight onto a word: after a sentence period, "cells.8.9" is an
    // extraction of the superscript list 8,9.
    if (/[a-zA-Z]/.test(sep) && text[afterEnd] === '.' && /\d/.test(text[afterEnd + 1] ?? '')) { reject('glued:decimal'); continue; }
    // Skip if inside a DOI pattern (look for "doi" or "10." nearby)
    const nearContext = text.slice(Math.max(0, m.index - 50), Math.min(text.length, afterEnd + 20));
    if (/doi[.:]|10\.\d{4,}/i.test(nearContext) && !/[a-z]{3,}\d/i.test(m[0])) { reject('glued:doi'); continue; }
    // Skip if inside a URL (e.g., "https://osf.io/dbn92" — "n92" is not a citation)
    const preUrl = text.slice(Math.max(0, m.index - 80), m.index + 1);
    if (/https?:\/\/\S+$/.test(preUrl)) { reject('glued:url'); continue; }
    // Skip if the digit sits inside a BARE domain / URL token (no http:// prefix),
    // e.g. "isaric4c.net" → "4" is not a citation, or "osf.io/dbn92". An academic-
    // integrity tool must never fabricate a citation from a digit inside a web
    // address. (regression testing 2026-06-07e — nat_comms isaric4c.net FP.)
    let tokStart = m.index;
    while (tokStart > 0 && !/\s/.test(text[tokStart - 1])) tokStart--;
    let tokEnd = afterEnd;
    while (tokEnd < text.length && !/\s/.test(text[tokEnd])) tokEnd++;
    const token = text.slice(tokStart, tokEnd);
    if (
      /(?:https?:\/\/|www\.)/i.test(token) ||
      /[A-Za-z0-9-]+\.(?:com|net|org|io|edu|gov|app|info|biz|co|ac|uk|de)\b/i.test(token)
    )
      { reject('glued:domain'); continue; }
    // Skip percentage patterns: "86%"
    if (afterEnd < text.length && text[afterEnd] === '%') { reject('glued:percent'); continue; }
    // Skip if preceded by "pp." or "p." (page numbers)
    const before10 = text.slice(Math.max(0, m.index - 10), m.index);
    if (/pp?\.\s*$/.test(before10)) { reject('glued:page'); continue; }
    // Skip if preceded by "vol." or "no."
    if (/(?:vol|no)\.\s*$/i.test(before10)) { reject('glued:volume-number'); continue; }

    // A lone letter + digit is a label or variable ("a54", "b39", "R2", "F1"), not a
    // superscript attachment.
    const glued = /\p{L}/u.test(sep) && weakShape !== 'greek';
    if (glued && (m.index === 0 || !/\p{L}/u.test(text[m.index - 1]))) { reject('glued:lone-letter'); continue; }

    // Skip digits followed by a parenthetical number range (table data with CI/ranges)
    // e.g., "participants76 (66 to 87)" or "results74 (63-84)"
    const afterRangeCtx = text.slice(afterEnd, afterEnd + 30);
    if (/^\s*\(\s*[-−]?\d+\s*(?:to|[-–—])\s*\d+/.test(afterRangeCtx)) { reject('glued:range-after'); continue; }

    // Check preceding word for false positives
    const beforePos = Math.max(0, m.index - 30);
    const beforeText = text.slice(beforePos, m.index + 1);
    const wordMatch = beforeText.match(/([A-Za-z]+)[.,;?!)"”’]*$/);
    // A lowercase noun a paper cites a source for is prose, not a label, when the digits
    // sit on it: "the Louvain algorithm33", "a mouse model140", "the protocol29".
    if (wordMatch && PLAIN_DIGIT_FP_WORD.test(wordMatch[1]) && !GLUED_PROSE_NOUN.test(wordMatch[1])) { reject('glued:label-word'); continue; }

    // The shape of the token the digits are glued to (only when glued directly, not
    // after punctuation): gene, protein and tool names carry digits of their own.
    let strong = true;
    if (glued) {
      const tok = (text.slice(Math.max(0, m.index - 40), m.index + 1).match(/[A-Za-z0-9-]+$/) || [''])[0];
      const seg = (tok.match(/[A-Za-z]+$/) || [''])[0];
      if (/^[a-z]{0,3}[A-Z]{2,}s$/.test(seg)) {
        // A plural acronym is a word, not a symbol: "TLRs84", "MDSCs12", "miRNAs12".
        strong = true;
      } else if (/[A-Z]{2}/.test(seg)) {
        // An acronym: a gene or trial with its own number ("BRCA1", "IMpower150") or a tool
        // or database cited by number ("DAVID6", "MSigDB19", "NCBI38"). Read only as the
        // next new citation number: a gene repeats its own digit through a paper ("hACE2"
        // after citation 2 is cited), a tool is cited where it is first named (d-1fe53d;
        // JATS wip4: fitting nearby numbers gained 106 links and added 226 false ones).
        weakShape = 'acronym';
        // A gene in a list of genes ("(DKK1, DKK3, ZNRF3, RNF43, and APC2)"): a neighbouring
        // list item is also an acronym with a number (JATS wip5: 2 false links). Tool lists
        // ("SGD21, FlyBase22") hold mixed-case names, not acronyms.
        const ACR_NUM = /^[A-Za-z]*[A-Z]{2}[A-Za-z0-9]*\d$/;
        const prevItem = (text.slice(Math.max(0, m.index + 1 - tok.length - 30), m.index + 1 - tok.length).match(/([A-Za-z0-9-]+)\s*,\s*$/) || [])[1];
        const nextItem = (text.slice(afterEnd, afterEnd + 30).match(/^\s*,\s*(?:and\s+|or\s+)?([A-Za-z0-9-]+)/) || [])[1];
        if ((prevItem && ACR_NUM.test(prevItem)) || (nextItem && ACR_NUM.test(nextItem))) { reject('glued:acronym-list'); continue; }
      } else if (/^[a-z]+(?:-[a-z]+)*$/.test(tok) && tok.replace(/-/g, '').length >= 5) {
        // A lowercase word, hyphenated or not: "cells12", "follow-up26".
        strong = true;
      } else if (/^[a-z]{3,}$/.test(tok) && /[,–-]/.test(digitStr)) {
        // A short lowercase word glued to a LIST: "race44,45", "ants9,10". JATS link
        // test: 14 of 15 such tokens were citations (the one miss was "gp130,134",
        // a two-letter word, which this needs three letters to exclude).
        strong = true;
      } else if (/^[a-z]{3,4}$/.test(tok) && /[aeiouy]/.test(tok) && !GLUED_SHORT_CODE.test(tok)) {
        // A short ordinary word glued to one number: "ants9", "come7.", "skin22", "data23"
        // (d-b395ee). Decided by its numbers, now that the citations already read count as
        // anchors: as strong, a tool name ("macs2") vouched for its neighbours ("Bowtie2",
        // "pA-Tn5") in a Methods paragraph (JATS wip2, 7 false links).
        strong = false;
      } else if (/^[a-z]+$/.test(seg) && !/\d/.test(tok) && !/[A-Z]/.test(tok)) {
        // A short lowercase code ("hg19", "gp130", "chr1"): decided by its numbers.
        strong = false;
      } else if (
        /^[A-Z][a-z]+$/.test(tok) &&
        /[A-Z][a-z]+,?\s+(?:and|&)\s+$/.test(text.slice(Math.max(0, m.index + 1 - tok.length - 40), m.index + 1 - tok.length))
      ) {
        // The second of two named authors: "Ramirez & Beilock23", "Lee and Schwarz25".
        // A gene pair carries its own digits ("Tgfbr1 and Tgfbr2"), so it does not match, but
        // a gene after a protein does ("Axl and Thy1"), so a one-digit number decides. A
        // surname of four letters or more with two digits or a list stays strong
        // ("Phousongphoung and Arey27", lost in JATS wip3a when every pair was weak).
        strong = tok.length >= 4 && /\d{2}|[,–-]/.test(digitStr);
      } else if (tok.length >= 5) {
        // A capitalised or mixed-case name ("Cytoscape29", "FlyBase22", "Tgfb1",
        // "H3K4me1", "MERS-CoV24"): decided by its numbers.
        strong = false;
      } else if (/^[A-Z][a-z]{3}$/.test(tok) && /[aeiouy]/.test(tok)) {
        // A capitalised four-letter word ("Test20", "Mice30") or a gene symbol of that shape
        // ("Gab2", "Irf1"): decided by its numbers, as a longer name is (d-b395ee).
        strong = false;
      } else {
        // Four characters or fewer and not lowercase: a gene or protein symbol
        // ("Tgfb1", "Th17", "Irf1"). JATS link test 2026-11-18: 9 of 553 cited.
        { reject('glued:short-symbol'); continue; }
      }
    }

    if (weakShape) strong = false;

    // Position key: the digit portion starts at m.index + sep.length
    const digitStart = m.index + sep.length;
    const digitEnd = digitStart + digitStr.length;

    const gluedExp = expandNumericRangeDetailed(digitStr.replace(/\s+/g, ''));
    // A backwards range ("Tgfbr2-1") is part of a name or code, not a citation list.
    if (gluedExp.issues.some(i => i.kind === 'reversed-range')) { reject('glued:reversed-range'); continue; }
    const numbers = gluedExp.numbers;
    if (numbers.length === 0) { reject('glued:empty'); continue; }
    // Every member, not only the first, must be a plausible reference number:
    // "word1,000" is a formatted count, not citations 1 and 0; "kcal1,200" in a paper
    // with 80 references is a count, "screening276,277" in one with 300 is a list.
    if (numbers.some(n => n === 0 || n > gluedCap)) { reject('glued:member-over-cap-or-zero'); continue; }
    // One to three digits, a comma, three digits: a formatted count ("kcal1,200") or a list
    // ("screening276,277", "SPM.36,173", "immunity.99,100"). A list rises, and ends in "00"
    // only as a close pair; a count is round or follows a unit. Only a count-like one must fit the citations around it
    // (d-4b4c2e). JATS wip2 (every count shape needing a fit): 80 real links lost, 0 false
    // links removed; none of the 80 ended in "00" or fell.
    const [cntHead, cntTail] = digitStr.split(',');
    // A unit word counts only with a far tail too: "cells1,200" is a count, "cells452,453"
    // a list (JATS wip3a).
    const countUnit = GLUED_COUNT_UNIT.test((text.slice(Math.max(0, m.index - 20), m.index + 1).match(/[A-Za-z$€£]+$/) || [''])[0]);
    // A far tail glued to a plural noun of people or things counted is count-shaped too
    // ("patients1,234", "children1,050"): it must fit the citations around it, as a round or
    // unit count must (d-4cf2bf). Any other word or a stop keeps a far tail as a list
    // ("perfusion150,199", "outcome.2,436"; JATS 2026-12-06: widening this to every word lost
    // 87 real links).
    const countNoun = /[a-z]/.test(sep) && GLUED_COUNT_NOUN.test((text.slice(Math.max(0, m.index - 20), m.index + 1).match(/[A-Za-z]+$/) || [''])[0]);
    const countShape = /^\d{1,3},\d{3}$/.test(digitStr)
      && (Number(cntHead) >= Number(cntTail)
        || ((/00$/.test(cntTail) || countUnit || countNoun) && Number(cntTail) - Number(cntHead) > GLUED_LOCAL_DISTANCE));

    gluedCandidates.push({
      start: digitStart,
      end: digitEnd,
      raw: m[0].slice(0, sep.length) + digitStr,
      digitStr,
      numbers,
      issues: gluedExp.issues,
      strong: strong && !countShape,
      countShape,
      nextOnly: weakShape === 'acronym',
      nameGlued: /\p{L}/u.test(sep),
      contextAt: m.index,
      contextLen: sep.length + digitStr.length,
    });
    // Resume after any spaced continuation consumed above.
    plainDigitPattern.lastIndex = Math.max(plainDigitPattern.lastIndex, afterEnd);
  }

  // A name-shaped candidate is kept only when its numbers fit the citations around it:
  // a number within GLUED_LOCAL_DISTANCE of a number cited within GLUED_LOCAL_WINDOW
  // characters, or the next new number after the highest cited so far. Citation numbers
  // run in order of first citation, so nearby citations carry nearby numbers; a gene's
  // own digit does not ("Foxo3" among citations 70-80).
  const anchors = gluedCandidates.filter(c => c.strong);
  // The citations already read (Unicode superscripts, brackets) count as anchors too: a
  // gene symbol deep in a paper whose citations are not glued ("Pros1" after citation 52) is
  // not "the next number after the highest cited so far" when nothing glued came before it.
  const readAnchors = citations
    .filter(c => Array.isArray(c.citationNumbers) && c.citationNumbers.length > 0)
    .map(c => ({ start: c.position.start, numbers: c.citationNumbers as number[] }));
  const fitsNearby = (c: GluedCandidate): boolean => {
    let maxBefore = 0;
    const near: number[] = [];
    for (const a of [...anchors, ...readAnchors]) {
      if (a === c) continue;
      if (a.start < c.start) maxBefore = Math.max(maxBefore, ...a.numbers);
      if (Math.abs(a.start - c.start) <= GLUED_LOCAL_WINDOW) near.push(...a.numbers);
    }
    const fits = (n: number): boolean => near.some(k => Math.abs(k - n) <= GLUED_LOCAL_DISTANCE);
    const isNext = (n: number): boolean => n > maxBefore && n <= maxBefore + GLUED_LOCAL_DISTANCE;
    // An acronym before any citation is read (an abstract: "hACE2", "TPC2") is a name.
    if (c.nextOnly && maxBefore === 0) return false;
    if (c.nextOnly) return c.numbers.every((n, i) => (i === 0 ? isNext(n) : n - c.numbers[i - 1] <= GLUED_LOCAL_DISTANCE && n > c.numbers[i - 1]));
    if (c.countShape) {
      // Both numbers: "276,277" fits citations in the 270s; "1,200" fits nothing near 200.
      return c.numbers.every((n, i) => fits(n) || isNext(n) || (i > 0 && n - c.numbers[i - 1] <= GLUED_LOCAL_DISTANCE && (fits(c.numbers[i - 1]) || isNext(c.numbers[i - 1]))));
    }
    // A lone digit under 10 glued to a name is read only as the next new citation or a repeat of
    // one nearby: "Cytoscape7" among citations 8-14 is a name, though 7 is near 8 (d-4cf2bf).
    // Only glued to a letter: after a stop that ends a sentence ("by 2030.2 The", "in 2023.7
    // Our") the digit is a citation as before 0.7.95.
    if (c.nameGlued && c.numbers.length === 1 && c.numbers[0] < 10) return isNext(c.numbers[0]) || near.includes(c.numbers[0]);
    // Every number must fit, not one: a list tail near a citation does not vouch for a name's
    // own digit (d-4cf2bf). A later number may also follow the one before it closely.
    return c.numbers.some(fits) || isNext(c.numbers[0]);
  };
  const gluedKept = gluedCandidates.filter(c => c.strong || fitsNearby(c));
  reject('glued:weak-token', gluedCandidates.length - gluedKept.length);
  const strongGlued = anchors.length;

  // ── Parenthetical numeric: (1), (1, 2), (1–3), (1, 3–5, 7) ──
  // Used by PNAS, Frontiers and some science journals. High false-positive risk, so it is
  // only read when bracket citations are scarce (< 3).
  const parenCandidates: DetectedCitation[] = [];
  // Candidates the pre-0.7.90 end-anchored guards would have rejected. They are kept only
  // when the paper shows a round-bracket paradigm (3 or more groups); a lone "(2)" after
  // "the stable" or "the baseline" is far more often an equation number than a citation.
  const parenLegacyRejected = new Set<DetectedCitation>();
  const bracketCount = citations.filter(c => c.raw.startsWith('[')).length + intervalBrackets;
  if (bracketCount < 3) {
    const parenPattern =
      /\((\d+(?:\s*[-–—]\s*\d+)?(?:\s*,\s*\d+(?:\s*[-–—]\s*\d+)?)*)\)/g;

    while ((m = parenPattern.exec(text)) !== null) {
      if (referenceSectionStart !== undefined && m.index >= referenceSectionStart) { reject('paren:reference-section'); continue; }

      const innerText = m[1].trim();
      // "(1,234)", "(1,234, 2,345)", "(1,200–1,500)" in prose are formatted counts.
      if (hasThousandsFormattedMember(innerText)) { reject('paren:thousands'); continue; }
      const expandedP = expandNumericRangeDetailed(innerText);
      const numbers = expandedP.numbers;
      if (numbers.length === 0) { reject('paren:empty'); continue; }
      // A backwards range ("(5-3)") is a score or a code, not a citation. Brackets keep
      // one and flag it; round brackets carry no such signal of being a citation.
      if (expandedP.issues.some(i => i.kind === 'reversed-range')) { reject('paren:reversed-range'); continue; }

      // ── Aggressive false-positive filtering for parenthetical numbers ──

      // Skip if any number is 0 — reference numbers start at 1
      if (numbers.some(n => n === 0)) { reject('paren:zero-member'); continue; }

      // Skip years: any number 1800-2099
      if (numbers.length === 1 && numbers[0] >= 1800 && numbers[0] <= 2099) { reject('paren:year'); continue; }

      // Every member must be a plausible reference number: at most the numbered list's
      // length, or 300 without one ("(12, 610)", "(1–2000)" are not citations).
      if (numbers.some(n => n > gluedCap)) { reject('paren:member-over-cap'); continue; }

      // Each guard below looks at a whole token before the bracket. Until 0.7.90 they
      // were anchored at the END of the preceding text, so they fired on the last
      // letters of any word: "dysfunction (4, 5)" ends in n, "response (12)" in se,
      // "epithelium (3)" in m, "IL-6 (32)" in a digit. In four round-bracket papers
      // that dropped 275 of their citation groups (JATS link test, 2026-11-18).
      const before40 = text.slice(Math.max(0, m.index - 40), m.index);
      // A label before it ("Table (2)", "Eq. (3)"), as a whole word; a lowercase prose
      // noun ("a murine model (14)") is not a label.
      // A lowercase "group" or "trial" is prose, not a label: "the control group (14)",
      // "a randomized trial (12)" (0.7.94); "Group (2)" stays a label.
      if (endsInBracketLabel(before40) && !/(?:^|[^\p{L}])(?:group|trial)\s*$/u.test(before40)) { reject('paren:label-word'); continue; }
      const after12 = text.slice(m.index + m[0].length, m.index + m[0].length + 12);
      // Statistical/mathematical contexts: an operator, or a lone variable letter
      // ("n = (N)", "p (3)", "χ (2)", "t(23) = 2.1"). A capital letter set apart after a
      // word, with no operator after the bracket, names a thing: "vitamin D (23)" (0.7.94).
      const statLetter = /(?:[=<>≤≥]|(?:^|[^\p{L}\p{N}])[nNpPrRdDfFtTzZχ])\s*$/u.test(before40);
      const namedCapital = /\p{L}{2,}\s+[DFTZ]\s+$/u.test(before40) && !OPERATOR_AFTER.test(after12);
      if (statLetter && !namedCapital) { reject('paren:operator-or-stat-letter'); continue; }
      // A number before it ("between 10 (14) units", "2.5 (3)"); a name ending in a
      // digit ("IL-6 (32)", "TLR4 (90)") is not a number. A year after a word is a date
      // in prose: "introduced in 1998 (24)" (0.7.94).
      const yearInProse = /\p{L}{2,}\s+(?:18|19|20)\d{2}\s+$/u.test(before40) && !OPERATOR_AFTER.test(after12);
      if (/(?:^|[\s(\[)])[-−+±]?\d[\d.,]*\s*$/.test(before40) && !yearInProse) { reject('paren:number-before'); continue; }
      // "x ∈ (1, 100)", "range (18, 73)", "(10, 200) ms": an interval, as in the bracket branch.
      if (isIntegerIntervalBracket(innerText, before40, text.slice(m.index + m[0].length, m.index + m[0].length + 12))) { reject('paren:interval'); continue; }
      // Brackets touching a digit are a table cell or a volume number, never a citation:
      // "Resident24 (48)12 (48)", "(IQR)3 (2-8)3", "Open.2024;7(10):e2440969".
      if (/\d$/.test(before40) || /^\d/.test(text.slice(m.index + m[0].length, m.index + m[0].length + 1))) { reject('paren:touches-digit'); continue; }
      // A statistic's abbreviation before it, as a whole word: "SD (3)", "OR (2)".
      if (/(?:^|[^\p{L}\p{N}])(?:SD|SE|CI|OR|HR|RR|M|df|SS)\s*$/iu.test(before40)) { reject('paren:stat-abbreviation'); continue; }

      // Skip if followed by common non-citation suffixes: %, unit, year range
      const after10 = text.slice(m.index + m[0].length, m.index + m[0].length + 10);
      if (/^[%°]/.test(after10)) { reject('paren:percent-or-degree'); continue; }

      // Skip if inside a larger parenthetical expression (already inside parens)
      // Check: is there an unmatched open paren before us on this line?
      const lineStart = text.lastIndexOf('\n', m.index) + 1;
      const linePrefix = text.slice(lineStart, m.index);
      const openParens = (linePrefix.match(/\(/g) || []).length;
      const closeParens = (linePrefix.match(/\)/g) || []).length;
      if (openParens > closeParens) { reject('paren:nested'); continue; }

      // Enumeration markers: "limitations: (1) Similar methods", "mechanisms. (1)
      // Blocking", "the best hit, (2) with", "drugs; and (5) peptide". A marker opens a
      // clause: it follows a clause boundary (or "and"/"or" after one) and a word follows
      // it. A citation closes one: "macrophages (34) and", "(4, 5). The". Until 0.7.90
      // only ':' or ';' with a lowercase word after counted (74 false links in the JATS
      // link test). (sci_rep_3 inclusion criteria, regression testing
      // 2026-06-20 cycle 5.)
      const prevNonSpace = before40.replace(/\s+$/, '').slice(-1);
      // A period that ends an abbreviation ("Landy et al. (67)", "Smith J. (4)") does
      // not end a clause.
      const abbrevPeriod = /(?:(?:^|[^\p{L}])al|(?:^|[\s(])\p{Lu})\.\s*$/u.test(before40);
      const opensClause = (/[:;.,]/.test(prevNonSpace) && !abbrevPeriod) || /[,;:]\s*(?:and|or)\s*$/i.test(before40) || before40.trim() === '';
      if (opensClause && /^\s*\p{L}/u.test(after10)) { reject('paren:enumeration'); continue; }
      if (numbers.length === 1 && isEnumerationRunMember(text, m.index, m.index + m[0].length, numbers[0])) { reject('paren:enumeration-run'); continue; }

      const legacyReject =
        FALSE_POSITIVE_PREFIX.test(before40) ||
        /[=<>≤≥nNpPrRdDfFtTzZχ]\s*$/.test(before40) ||
        /\d\s*$/.test(before40) ||
        /(?:SD|SE|CI|OR|HR|RR|M|df|SS)\s*$/i.test(before40);

      const posKey = `${m.index}-${m.index + m[0].length}`;
      if (processedPositions.has(posKey)) { reject('paren:duplicate'); continue; }
      processedPositions.add(posKey);

      const parenCandidate: DetectedCitation = {
        raw: m[0],
        normalized: `[${innerText}]`,
        type: 'numeric' as any,
        citationStyle: 'parenthetical',
        authors: [] as ParsedCitationAuthor[],
        year: '',
        citationNumbers: numbers,
        position: { start: m.index, end: m.index + m[0].length },
        context: extractContext(text, m.index, m[0].length),
        ...(expandedP.issues.length ? { numericIssues: expandedP.issues } : {}),
      };
      parenCandidates.push(parenCandidate);
      if (legacyReject) parenLegacyRejected.add(parenCandidate);
    }
    if (parenCandidates.length < 3) {
      for (let i = parenCandidates.length - 1; i >= 0; i--) {
        if (parenLegacyRejected.has(parenCandidates[i])) {
          parenCandidates.splice(i, 1);
          reject('paren:legacy-guard');
        }
      }
    }
  }

  // ── Paradigm: which of the three ways of writing numbers this paper uses ──
  // Glued digits are a SUPERSCRIPT-paradigm mechanism. In a BRACKET paper a digit glued
  // to a word is a math variable ("beta1"), a stat value or a table label; in a
  // ROUND-BRACKET paper it is a gene or protein name ("Foxo3 (71)", "Irf1"). So the
  // glued branch stays off when brackets or round brackets outnumber the confidently
  // glued citations (punctuation-separated, lowercase words, plural acronyms).
  // Until 0.7.90 three bracket groups switched it off whatever else the paper held: one
  // superscript paper with 3 bracketed citations and 442 references lost 505 citations.
  // Skipped interval brackets ("95% CI [13, 37]") still count as brackets.
  // (ieee_access_2 "beta1/beta2", plos_med_1: regression testing 2026-06-08;
  // JATS link test 2026-11-18.)
  const bracketParadigm = bracketCount >= 3 && bracketCount * GLUED_OVER_BRACKET_RATIO > strongGlued;
  const parenParadigm = parenCandidates.length >= 3 && parenCandidates.length >= strongGlued;
  const gluedParadigm = !bracketParadigm && !parenParadigm;
  if (!gluedParadigm) reject('glued:paradigm-off', gluedKept.length);
  if (gluedParadigm) {
    for (const c of gluedKept) {
      const posKey = `${c.start}-${c.end}`;
      if (processedPositions.has(posKey)) { reject('glued:duplicate'); continue; }
      processedPositions.add(posKey);
      citations.push({
        raw: c.raw,
        normalized: `[${c.digitStr}]`,
        type: 'numeric' as any,
        citationStyle: 'parenthetical',
        authors: [] as ParsedCitationAuthor[],
        year: '',
        citationNumbers: c.numbers,
        position: { start: c.start, end: c.end },
        context: extractContext(text, c.contextAt, c.contextLen),
        ...(c.issues.length ? { numericIssues: c.issues } : {}),
      });
    }
  }
  // Round-bracket groups in a paper whose citations are glued superscripts are
  // enumerations, sample sizes and figure callouts, not citations.
  if (!(gluedParadigm && strongGlued >= 3 && strongGlued > PAREN_OVER_GLUED_RATIO * parenCandidates.length)) {
    citations.push(...parenCandidates);
  } else {
    reject('paren:glued-paradigm', parenCandidates.length);
  }

  // ── "refs. 16,17", "ref. 8": numbers cited in words ──
  const refsWordPattern = /\b[Rr]efs?\.\s?(\d{1,3}(?:\s?[,–-]\s?\d{1,3})*)(?!\d|\.\d)/g;
  while ((m = refsWordPattern.exec(text)) !== null) {
    if (referenceSectionStart !== undefined && m.index >= referenceSectionStart) { reject('refs:reference-section'); continue; }
    const digitStr = m[1];
    const refsExp = expandNumericRangeDetailed(digitStr.replace(/\s+/g, ''));
    if (refsExp.issues.some(i => i.kind === 'reversed-range')) { reject('refs:reversed-range'); continue; }
    const numbers = refsExp.numbers;
    if (numbers.length === 0 || numbers.some(n => n === 0 || n > gluedCap)) { reject('refs:implausible-member'); continue; }
    const digitStart = m.index + m[0].length - digitStr.length;
    const posKey = `${digitStart}-${digitStart + digitStr.length}`;
    if (processedPositions.has(posKey)) { reject('refs:duplicate'); continue; }
    // Not already covered by a bracket or glued citation.
    if (citations.some(c => c.position.start < digitStart + digitStr.length && c.position.end > digitStart)) { reject('refs:overlap'); continue; }
    processedPositions.add(posKey);
    citations.push({
      raw: digitStr,
      normalized: `[${digitStr}]`,
      type: 'numeric' as any,
      citationStyle: 'narrative',
      authors: [] as ParsedCitationAuthor[],
      year: '',
      citationNumbers: numbers,
      position: { start: digitStart, end: digitStart + digitStr.length },
      context: extractContext(text, m.index, m[0].length),
      ...(refsExp.issues.length ? { numericIssues: refsExp.issues } : {}),
    });
  }

  // ── Superscript citation glued to a disease-name compound: "COVID-1914,27" ──
  // A superscript citation list extracted right after a "WORD-NN" compound
  // (COVID-19, MERS-19-style) has NO [a-z.)"] separator and is preceded by a
  // digit, so the plain-digit pattern never matches it and the preceding-digit
  // guard would reject it anyway. The compound's own 2-digit number and the
  // citation digits fuse into one run ("COVID-19"+"14,27" → "COVID-1914,27").
  // The disambiguator is the COMMA/RANGE list: a real number is never written
  // "1914,27", so a 2+-member short-number list glued to a "WORD-NN" token is a
  // citation. Restricted to [A-Za-z]{3,}-\d\d (disease-name-like) so a 1-digit
  // compound (IL-6) can't mis-split, and the mandatory list keeps a lone
  // year-like suffix out. (regression testing session 2026-06-07b cycle 4;
  // surfaced on nat_comms_2 markers 14,27 / 21,22 / 40,41 / 14,52.)
  const compoundSuperscriptPattern =
    /[A-Za-z]{3,}-\d\d(\d{1,2}(?:[,–—-]\d{1,3})+)(?!\d)/g;
  while ((m = compoundSuperscriptPattern.exec(text)) !== null) {
    if (referenceSectionStart !== undefined && m.index >= referenceSectionStart) { reject('compound:reference-section'); continue; }
    const listStr = m[1];
    // "NHANES-2015-16", "season-2019,20": the compound's "20" and the next two digits
    // are a year of this century, so the rest is a year, not a citation list.
    const compoundNN = text.slice(m.index + m[0].length - listStr.length - 2, m.index + m[0].length - listStr.length);
    if (compoundNN === '20' && /^\d\d(?!\d)/.test(listStr)) { reject('compound:survey-year'); continue; }
    const compoundExp = expandNumericRangeDetailed(listStr);
    // "ISO-639-3", "COSREC-2014-05", "MEES-0512-1": a code splits into a backwards
    // range, which a citation list never is.
    if (compoundExp.issues.some(i => i.kind === 'reversed-range')) { reject('compound:reversed-range'); continue; }
    const numbers = compoundExp.numbers;
    if (numbers.length === 0 || numbers.some(n => n > gluedCap || n === 0)) { reject('compound:implausible-member'); continue; }
    const digitStart = m.index + m[0].length - listStr.length;
    const digitEnd = digitStart + listStr.length;
    const posKey = `${digitStart}-${digitEnd}`;
    if (processedPositions.has(posKey)) { reject('compound:duplicate'); continue; }
    processedPositions.add(posKey);
    citations.push({
      raw: listStr,
      normalized: `[${listStr}]`,
      type: 'numeric' as any,
      citationStyle: 'parenthetical',
      authors: [] as ParsedCitationAuthor[],
      year: '',
      citationNumbers: numbers,
      position: { start: digitStart, end: digitEnd },
      context: extractContext(text, digitStart, listStr.length),
      ...(compoundExp.issues.length ? { numericIssues: compoundExp.issues } : {}),
    });
  }

  // ── Standalone line numbers (from PDF superscript extraction) ──
  // When PDFs with superscript citations are extracted, the numbers often
  // appear on their own line as plain digits: "...care.\n1–3\n...choice.\n4–6\n"
  // Only activate if very few citations were found by other patterns,
  // AND there are enough standalone number patterns to be confident.
  if (citations.length + intervalBrackets < 3) {
    const standalonePattern =
      /([.,:;!?)\]"])\s*\n[ \t]*(\d{1,3}(?:[\s,–-]+\d{1,3})*)[ \t]*(?:\n|$)/g;

    const standaloneCandidates: Array<{ match: RegExpExecArray; numbers: number[]; issues: NumericCitationIssue[] }> = [];
    while ((m = standalonePattern.exec(text)) !== null) {
      if (referenceSectionStart !== undefined && m.index >= referenceSectionStart) { reject('standalone:reference-section'); continue; }

      const digitStr = m[2].trim();
      // Spaces separate members, except around a dash: "3 – 5" is the range 3-5.
      const standaloneExp = expandNumericRangeDetailed(digitStr.replace(/\s*([–-])\s*/g, '$1').replace(/\s+/g, ','));
      const numbers = standaloneExp.numbers;
      if (numbers.length === 0) { reject('standalone:empty'); continue; }
      // A backwards range on its own line is a page or a code, as in the other branches.
      if (standaloneExp.issues.some(i => i.kind === 'reversed-range')) { reject('standalone:reversed-range'); continue; }
      // The same cap as every other branch: the numbered list's length, or 300 without one.
      if (numbers.some(n => n === 0 || n > gluedCap)) { reject('standalone:member-over-cap'); continue; }

      // Skip if preceded by page/figure/table context
      const before30 = text.slice(Math.max(0, m.index - 30), m.index);
      if (FALSE_POSITIVE_PREFIX.test(before30)) { reject('standalone:label-before'); continue; }

      standaloneCandidates.push({ match: m, numbers, issues: standaloneExp.issues });
    }

    // Only accept standalone numbers if there are enough of them (≥3)
    // to indicate a systematic citation pattern, not isolated occurrences
    if (standaloneCandidates.length < 3) reject('standalone:too-few', standaloneCandidates.length);
    if (standaloneCandidates.length >= 3) {
      for (const { match: sm, numbers, issues: standaloneIssues } of standaloneCandidates) {
        const digitPart = sm[2].trim();
        const digitStart = sm.index + sm[0].indexOf(digitPart);
        const digitEnd = digitStart + digitPart.length;
        const posKey = `${digitStart}-${digitEnd}`;
        if (processedPositions.has(posKey)) { reject('standalone:duplicate'); continue; }
        processedPositions.add(posKey);

        citations.push({
          raw: digitPart,
          normalized: `[${digitPart}]`,
          type: 'numeric' as any,
          citationStyle: 'parenthetical',
          authors: [] as ParsedCitationAuthor[],
          year: '',
          citationNumbers: numbers,
          position: { start: digitStart, end: digitEnd },
          context: extractContext(text, sm.index, sm[0].length),
          ...(standaloneIssues.length ? { numericIssues: standaloneIssues } : {}),
        });
      }
    }
  }

  // Sort by position
  citations.sort((a, b) => a.position.start - b.position.start);
  return citations;
}
