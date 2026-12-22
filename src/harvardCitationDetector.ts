/**
 * Harvard/ASA Citation Detection Module
 * Detects author-year citations WITHOUT comma: (Author Year)
 *
 * Key differences from APA:
 *   APA:     (Smith, 2020)   (Smith & Jones, 2020)   (Smith et al., 2020)
 *   Harvard: (Smith 2020)    (Smith & Jones 2020)    (Smith et al. 2020)
 *
 * Narrative citations like "Smith (2020)" are identical to APA.
 */

import { NAME_START } from './nameStart.js';
import {
  DetectedCitation,
  ParsedCitationAuthor,
  CitationType,
  normalizeAuthorName,
  foldNameTypography,
  maskRepeatedPageLines,
  isSplitTableCellCitation,
  isNonAuthorBeforeBareYear,
  isMonthName,
  orgLeadAllowed,
  leadInLength,
  narrativeOrganisationsWithAnd,
  narrativeOrganisations,
  commaListOrganisations,
  COMMA_LIST_ORG,
  rekeyQualifiedOrganisations,
  splitTwoOrganisations,
  isProseBeforeEtAl,
  isProsePlaceAt,
  isPresentationVenue,
  isDigitGluedSourceIndex,
} from './citationDetector.js';
import { countReject, countSeeDecision, rejectIf, withRejectSink, type AuthorYearRejectCounts } from './rejectCounts.js';
import { trimSentenceWordBeforeParticle } from './sentenceWordParticle.js';
import { UNDATED, IN_PRESS, readSpecialYear } from './dateForms.js';
import { interleavedTableRowAuthors } from './tableCellInterleave.js';
import { bareEtAlCitations, trimRestoredOpen, firstAuthorInitials, GLUED_ET_AL, hasProseWord, isListLeadFunctionWord, isProseHeadName, isSentenceConnector, isSurnameConnector, maskCitationShapes, maskedTailEnd, NARRATIVE_TAIL, narrativeMemberEnd, proseLeadInCut, twoWordSurname, yearListRaw } from './citationShapeMask.js';

// ── helpers ──────────────────────────────────────────────────────────────

function createAuthor(raw: string, isEtAl = false): ParsedCitationAuthor {
  // Strip a trailing possessive (`Barr's` / `Jones'` — straight or curly apostrophe)
  // so the in-text surname keys on the bare name ("barr"), matching the gold + the
  // reference. No real surname ends in apostrophe-s, so this is unconditional.
  const trimmed = raw.trim().replace(/['‘’]s?$/, '');
  const isOrg = /^[A-Z]{2,}$/.test(trimmed);
  return {
    raw: trimmed,
    normalized: normalizeAuthorName(trimmed),
    isEtAl,
    isOrganization: isOrg,
    abbreviation: isOrg ? trimmed.toUpperCase() : undefined,
  };
}

function extractContext(text: string, pos: number, len: number): string {
  const r = 100;
  return text.slice(Math.max(0, pos - r), Math.min(text.length, pos + len + r));
}

/** True when a comma separates the author run `name` from the year in `match`. */
function commaBeforeYear(match: string, name: string): boolean {
  const i = match.indexOf(name);
  return i >= 0 && /^\s*,/.test(match.slice(i + name.length));
}

function parseYear(s: string): { year: string; suffix?: string } {
  const m = s.match(/^(\d{4})([a-z])?$/i);
  if (m) return { year: m[1], suffix: m[2]?.toLowerCase() };
  const special = readSpecialYear(s);
  if (special) return special;
  return { year: s };
}

function classify(authors: ParsedCitationAuthor[]): CitationType {
  if (authors.some(a => a.isEtAl)) return 'et_al';
  if (authors.length === 1 && authors[0].isOrganization) return 'group';
  if (authors.length === 1) return 'single';
  if (authors.length === 2) return 'two_authors';
  return 'et_al';
}

/** Words that are commonly false-positive narrative matches */
const COMMON_WORDS = new Set([
  'the', 'this', 'that', 'these', 'those', 'their', 'there', 'where', 'when',
  'while', 'which', 'what', 'with', 'from', 'into', 'upon', 'about', 'after',
  'before', 'between', 'through', 'during', 'without', 'within', 'among',
  'along', 'across', 'behind', 'beyond', 'under', 'over', 'above', 'below',
  'around', 'toward', 'towards', 'against', 'throughout', 'despite',
  'figure', 'table', 'section', 'chapter', 'study', 'research', 'analysis',
  'results', 'method', 'discussion', 'conclusion', 'introduction', 'abstract',
  'however', 'therefore', 'furthermore', 'moreover', 'nevertheless',
  'although', 'whereas', 'because', 'since', 'unless', 'until',
  'also', 'like', 'unlike', 'see', 'following', 'including', 'notably',
  'specifically', 'particularly', 'especially', 'given', 'except',
  // narrative lead-in: guards the prefix-leak the page-locator tolerance exposes,
  // e.g. "According to Barr's (2009, 44)" mis-keying the citation to "according"
  'according',
]);

/**
 * A word that is never a surname. The capitalised "See" is the surname See when it stands alone
 * as the name ("See et al. 2011", "See and Petty (2013)", "(See 2011)"); a lead-in "See" before
 * another name is stripped before this check runs (corpus check before 0.7.91: the Harvard
 * reader dropped every citation of See).
 */
const isCommonWord = (w: string): boolean => w !== 'See' && COMMON_WORDS.has(w.toLowerCase());

// ── shared surname fragments (composed into every matcher below; DRY) ─────
// A surname mis-captured at its LEFT boundary keys the citation to the wrong
// author, so it matches neither the gold nor its reference (bjps_1 H2, cycle 2).
// The previous sub-pattern only spanned a multi-token surname joined by a
// LOWERCASE particle ("Smith van Berg"), so three real surname shapes fell
// through to the LAST token: a CAPITALIZED particle ("El Soufi",
// "Van Staalduinen"), a bare double surname ("Santos Silva"), and a hyphen-cap
// compound ("Rhodes-Purdy"). The fragments below capture all three. Define once,
// compose with `new RegExp` — the fragment repeats ~11× across the matchers.

/** A single surname token, including hyphen-cap compounds ("Rhodes-Purdy"). The
 *  char class no longer carries the hyphen (it stopped at the uppercase after
 *  it); an explicit compound group crosses into the capitalized continuation. */
// 0.7.91: an O'/D' prefix ("O'Leary", "D'Amico") and one inner capital ("McCullough",
// "DeLong"); before, the narrative patterns read "Leary" / "Amico" and missed the others.
const CORE = String.raw`[A-ZÀ-Ÿ](?:'[A-ZÀ-Ÿ])?[a-zßà-ÿā-ž']+(?:[A-ZÀ-Ÿ][a-zßà-ÿā-ž']+)?(?:-[A-Za-zÀ-ÿ][a-zà-ÿā-ž']*)*`;

/** Inter-token separator WITHIN a multi-token surname: horizontal whitespace
 *  plus at most a SINGLE line break (a line-wrapped name, e.g. "Colantone and\n
 *  Stanig"). It deliberately does NOT cross a blank line (`\n\n`). A flattened
 *  table stacks a column heading above the citation, separated by a blank line
 *  ("Import exposure\n\nColantone and Stanig (2018b)"); a plain `\s+` lets the
 *  multi-token surname swallow the heading and key the citation on it
 *  ("importex" instead of "colanton"). Anchoring the surname span at the
 *  blank-line boundary keeps the heading out (bjps_1 H2-C). */
const SEP = String.raw`(?:[^\S\r\n]+(?:\r?\n[^\S\r\n]*)?|\r?\n[^\S\r\n]*)`;

/** Capitalized nobiliary / compound-surname prefixes ("El Soufi",
 *  "Van Staalduinen", "Santos Silva", "De Vries"). A WHITELIST is required: a
 *  bare cap+cap extension would absorb a preceding capitalized sentence word
 *  ("As Smith and Jones" → first author "As Smith"), regressing every narrative
 *  citation that opens a sentence. Lowercase particles ("Smith van Berg") are
 *  handled separately by the infix branch in SURNAME, so this list is only the
 *  Title-cased prefixes that directly precede a capitalized surname. */
const CAP_PARTICLE = String.raw`(?:El|Van|Von|De|Del|Della|Den|Der|Des|Di|Da|Das|Dos|Du|La|Le|Lo|Las|Los|San|Santa|Santos|Saint|St|Mac|Mc|Ten|Ter|Vander|Vanden|Ver|Oude)`;

/** Lowercase nobiliary particles joining a surname ("Smith van Berg"). The infix
 *  MUST be a known particle, never any lowercase word: `[a-z]+` would absorb a
 *  capitalized lead-in's connector ("According to Barr's" captured as one surname
 *  starting at "According", then dropped by COMMON_WORDS — or worse, keyed on the
 *  lead-in in `narrativeTwo`, which has no such guard). Mirrors the worker's
 *  pre-detection particle list. */
const LC_PARTICLE = String.raw`(?:van|von|de|del|della|den|der|des|di|da|das|do|dos|du|la|le|lo|las|los|el|al|y|e|ten|ter)`;

/** One author's full surname: an optional capitalized particle, the core token,
 *  and an optional lowercase-PARTICLE infix ("Smith van Berg"). Covers
 *  particle-led ("El Soufi"), double ("Santos Silva"), hyphen-cap
 *  ("Rhodes-Purdy", via CORE) and lowercase-infix surnames. Every extension is
 *  optional and backtracks, so a bare "De" / "Della" still parses as a plain
 *  single surname when not followed by a capitalized token. */
/** Lowercase particles that may OPEN a surname ("van Dijk", "de la Cruz"). Narrower than
 *  LC_PARTICLE: no English-looking words ("do", "e", "y", "al", "el", "la", "le"). */
const LEAD_LC_PARTICLE = String.raw`(?:van|von|de|der|den|del|della|di|da|du|dos|das|ten|ter)`;
// The tail after the core: one or two lowercase particles and a second core ("Smith van Berg",
// "Garcia de la Cruz", "Costa e Silva"), or a second core after a hyphen into a particle
// ("Kordes-de Vaal": CORE already took "Kordes-de"). One reading per name in both detectors and
// the reference parser (d-b25c80, d-c173ca, d-ea2175).
const SURNAME_TAIL = (core: string): string =>
  String.raw`(?:(?:${SEP}${LC_PARTICLE}){1,2}${SEP}${core}|(?<=-${LC_PARTICLE})${SEP}${core})?`;
const SURNAME = String.raw`(?:(?:${CAP_PARTICLE}|${LEAD_LC_PARTICLE})${SEP}(?:${LC_PARTICLE}${SEP})?)?${CORE}${SURNAME_TAIL(CORE)}`;

/** A name RUN: a surname optionally joined to 1–2 more surnames by `and`/`&`
 *  ONLY. Used by the single-author matchers so their span COINCIDES with the
 *  earlier-added two-/three-author span and is position-deduped — otherwise a
 *  contained second surname ("Silva" inside "Barros and Santos Silva") survives
 *  as a spurious single. Joining on `and`/`&` (never a bare space) is what keeps
 *  a leading sentence word ("As Smith and Jones") from being swallowed. */
const NAME_RUN = String.raw`${SURNAME}(?:${SEP}(?:&|and)${SEP}${SURNAME}){0,2}`;

/**
 * Forms of CORE, SURNAME and NAME_RUN for the case-insensitive (`i`) paren patterns below.
 * Under `i` the inner-capital part of CORE and the "'X" prefix match any letter, so a word
 * could be split many ways, and a paren holding a comma list of plain words made the matcher
 * try every split of every word: ten times slower per word, a hang on a long list (0.7.91
 * pre-release corpus check). Under `i`, `[a-z']+` already reads "McCullough" and "O'Leary",
 * so these forms match the same names with one way to read each word. The particle lists are
 * made disjoint for the same reason ("Van" and "van" both match "van" under `i`).
 * Case-sensitive patterns keep CORE and SURNAME.
 */
const CORE_CI = String.raw`[A-ZÀ-Ÿ][a-zßà-ÿā-ž']+(?:-[A-Za-zÀ-ÿ][a-zà-ÿā-ž']*)*`;
/** CAP_PARTICLE minus the words LEAD_LC_PARTICLE already has (case-insensitively). */
const CAP_ONLY_PARTICLE_CI = String.raw`(?:El|Des|La|Le|Lo|Las|Los|San|Santa|Santos|Saint|St|Mac|Mc|Vander|Vanden|Ver|Oude)`;
/** One leading particle only: a second ("van der Berg") is read by the infix branch, as in
 *  0.7.90, and allowing both gave every "van der X" two readings (exponential in a long list). */
const SURNAME_CI = String.raw`(?:(?:${CAP_ONLY_PARTICLE_CI}|${LEAD_LC_PARTICLE})${SEP})?${CORE_CI}(?:${SEP}${LC_PARTICLE}${SEP}${CORE_CI})?`;
const NAME_RUN_CI = String.raw`${SURNAME_CI}(?:${SEP}(?:&|and)${SEP}${SURNAME_CI}){0,2}`;

/** Year with optional letter suffix or n.d. — a CAPTURE group. */
const YEAR = String.raw`(\d{4}[a-z]?|${UNDATED}|${IN_PRESS})`;

/** What may stand between the author(s) and the year: a space, or a comma. A paper
 *  routed here because most of its citations drop the comma still writes some with
 *  it ("(Lee, 2001; Smith and Jones 2008)"), and every one of those was dropped:
 *  the patterns took only a space (SaneCite report follow-up, 2026-11-18). */
const YSEP = String.raw`(?:\s*,\s*|\s+)`;

/** Optional trailing page locator after the year, e.g. ", 513" / ", S5" /
 *  ", 43-5" / ", p. 15" / ", pp. 15-20". Harvard frequently omits the p./pp.
 *  prefix, which every year-anchored pattern previously rejected — so any
 *  in-text citation carrying a bare page was missed entirely (bjps_1 H2 cycle 1).
 *  Non-capturing. */
const PAGE = String.raw`(?:\s*,\s*(?:pp?\.\s*)?[A-Z]?\d+(?:\s*[–\-]\s*\d+)?)?`;
/** Later years of a narrative year list, captured: ", 2001, 2003b". */
const MORE_YEARS = String.raw`((?:\s*,\s*(?:1[89]|20)\d{2}[a-z]?(?=\s*[,);\[]))*)`;

// ── Harvard parenthetical patterns (no comma before year) ────────────────
const HARVARD_PATTERNS = {
  // (Smith 2020) / (Santos Silva 2020a) / (Smith n.d.) — NAME_RUN so a paren
  // two-/three-author span is captured as one span and deduped against it.
  single: new RegExp(String.raw`\(\s*(${NAME_RUN_CI})${YSEP}${YEAR}${PAGE}\s*\)`, 'gi'),

  // (Smith & Jones 2020) / (Barros and Santos Silva 2020) / (Kurer and Van Staalduinen 2022)
  twoAuthor: new RegExp(String.raw`\(\s*(${SURNAME_CI})\s+(?:&|and)\s+(${SURNAME_CI})${YSEP}${YEAR}${PAGE}\s*\)`, 'gi'),

  // (Author, Author, and Author Year) — ASA 3+ author style
  threeAuthor: new RegExp(String.raw`\(\s*(${SURNAME_CI}(?:,\s+${SURNAME_CI})*),?\s+(?:and|&)\s+(${SURNAME_CI})${YSEP}${YEAR}${PAGE}\s*\)`, 'gi'),

  // (Smith et al. 2020) / (Rhodes-Purdy et al. 2020)
  etAl: new RegExp(String.raw`\(\s*(${CORE_CI})(?:\s*,?\s+et\s*\.?\s*al\.?|\s*,\s*et\s*\.?\s*al\.?|${GLUED_ET_AL})${YSEP}${YEAR}${PAGE}\s*\)`, 'gi'),

  // (Smith 2020, p. 15) or (Smith 2020, pp. 15-20)
  singleWithPage: new RegExp(String.raw`\(\s*(${SURNAME_CI})\s+(\d{4}[a-z]?)\s*,\s*(pp?\.\s*[\d–\-]+)\s*\)`, 'gi'),

  // Multiple in one: (Smith 2020; Jones 2019)
  multiple: /\(\s*([^)]+;\s*[^)]+)\s*\)/g,
};

// ── parenthetical member parser (0.7.91) ──────────────────────────────

/** A year in a year list: a plausible publication year, or "in press" / "n.d.". A 4-digit
 *  number outside 1800-2039 after a year is a page ("(Smith 2010, 1234)"), not a year. */
const LIST_YEAR = String.raw`(?:(?:1[89]\d{2}|20[0-3]\d)[a-z]?|${UNDATED}|${IN_PRESS})`;

/** A page locator after the year list: ", 513", ", S5", ", p. 15", ", pp. 15-20", ": 211". */
const MEMBER_PAGE = String.raw`(?:\s*[,:]\s*(?:pp?\.\s*)?[A-Z]?\d+(?:\s*[–\-]\s*\d+)?)?`;

/** Trailing prose after the citation: "… 2009 and references therein", "… 2018 for an example". */
const MEMBER_TRAILER = String.raw`(?:[\s,]+[a-z][^]*)?`;

/** Organisation author run: "R Core Team", "Gene Ontology Consortium",
 *  "Centers for Disease Control and Prevention". Two to seven capitalised tokens. */
const ORG_RUN = String.raw`[A-Z][A-Za-z'\-]*(?:\s+(?:(?:of|for|the|and|on|in)\s+)?[A-Z][A-Za-z'\-]*){1,6}`;

/** A surname token for the member shapes, which run case-sensitively: one inner capital
 *  is allowed ("McCullough", "DeLong", "O'Sullivan"), as the case-insensitive single-pattern
 *  passes allowed by accident. Two characters at least, so a lone "A" is not a name. */
const MEMBER_CORE = String.raw`[A-ZÀ-Ÿ](?:[a-zßà-ÿā-ž']+(?:[A-ZÀ-Ÿ][a-zßà-ÿā-ž']+)?|['’][A-ZÀ-Ÿ][a-zßà-ÿā-ž']+)(?:-[A-Za-zÀ-ÿ][a-zà-ÿā-ž']*)*`;
// Up to two leading particles, either case: "van Dijk", "De Groot", "de la Cruz".
const MEMBER_SURNAME = String.raw`(?:(?:${CAP_PARTICLE}|${LC_PARTICLE})${SEP}){0,2}${MEMBER_CORE}${SURNAME_TAIL(MEMBER_CORE)}`;

const NAME_SHAPES: Array<{ re: RegExp; etAl: boolean; org: boolean }> = [
  // "Department of Health, Education, and Welfare 1979": an organisation whose name holds a
  // comma list; tried first, or the surname shapes read only "Department" (0.7.95).
  { re: new RegExp(`^(${COMMA_LIST_ORG})`, 'u'), etAl: false, org: true },
  // "Tao, Tamura, Kumar, et al. 2020"
  { re: new RegExp(String.raw`^(${MEMBER_SURNAME}(?:,\s*${MEMBER_SURNAME})+),?\s+et\s*\.?\s*al\.?`), etAl: true, org: false },
  // "Smith et al. 2020"
  { re: new RegExp(String.raw`^(${MEMBER_SURNAME})(?:\s*,?\s+et\s*\.?\s*al\.?|\s*,\s*et\s*\.?\s*al\.?|${GLUED_ET_AL})`), etAl: true, org: false },
  // "Smith 2020", "Smith and Jones 2020", "Smith, Jones, and Lee 2020"
  { re: new RegExp(String.raw`^(${MEMBER_SURNAME}(?:,\s*${MEMBER_SURNAME})*(?:,?${SEP}(?:&|and)${SEP}${MEMBER_SURNAME})?)`), etAl: false, org: false },
  // "R Core Team 2020"
  { re: new RegExp(String.raw`^(${ORG_RUN})`), etAl: false, org: true },
  // "WHO 2020", "WHO, 2020" — an acronym author (the single-pattern passes accepted these
  // before 0.7.91 too, through their case-insensitive surname class).
  { re: /^([A-Z]{2,}[a-z]?)(?![A-Za-z])/, etAl: false, org: true },
];

interface MemberCitation {
  authors: ParsedCitationAuthor[];
  year: string;
  suffix?: string;
  /** Offsets inside the member text. */
  start: number;
  end: number;
  /** "Freud 1923, as cited in Birch 2020": the original work, kept aside as in detectCitations. */
  original?: { author: string; year: string };
  /** "p. 15", "pp. 15-20", "211": the page locator, on the member's last year. */
  pageNumbers?: string;
}

/** Split a parenthetical's inner text into members, keeping each member's offset. A ';'
 *  always separates; a ',' separates only right after a year and before a capitalised
 *  name ("Vogt 1986, Weidenmüller et al. 2002"), never before a page ("2010, S5"). */
function splitMembers(inner: string): Array<{ text: string; offset: number }> {
  const out: Array<{ text: string; offset: number }> = [];
  const re = new RegExp(String.raw`;|(?<=(?:\d{4}[a-z]?|${UNDATED}|${IN_PRESS}))\s*,\s*(?:and\s+)?(?=\p{Lu}\p{Ll})`, 'gu');
  let last = 0;
  let mm: RegExpExecArray | null;
  while ((mm = re.exec(inner)) !== null) {
    out.push({ text: inner.slice(last, mm.index), offset: last });
    last = mm.index + mm[0].length;
  }
  out.push({ text: inner.slice(last), offset: last });
  return out;
}

/**
 * Read one member: "e.g., Kern and Radford 2013, 2014", "MAPLE: Takami 2019",
 * "see Chen et al. 2018 for an example", "Lee, 2001", "Bedeian 2009a: 211".
 * Returns one citation per year. The first year's span runs from the first author to that
 * year; each further year's span is the year alone, so a span never covers a sibling work
 * (debt d-3c8828).
 */
/** Capitalised words and no comma: the head of a two-word surname ("Levy " in "Levy Karin"). */
const COMPOUND_SURNAME_HEAD = /^(?:\p{Lu}[\p{L}'’-]*\s+)+$/u;

function parseMember(raw: string): MemberCitation[] {
  // Secondary source: the citation is the work it is cited in (debt d-b04d28 class).
  const sec = /^(.*?\S)[\s,]+(?:as\s+)?cited\s+in\s+(.+)$/is.exec(raw);
  if (sec) {
    const inner = parseMember(sec[2]);
    if (!inner.length) return [];
    const off = raw.length - sec[2].length;
    const orig = /^\s*(.*?)[\s,]+((?:1[89]|20)\d{2}[a-z]?)(?:\s*,\s*(?:1[89]|20)\d{2}[a-z]?)*\s*$/s.exec(sec[1]);
    // Lead-in words and a label before the original ("see MAPLE: Freud") are not its author.
    const origAuthor = orig
      ? orig[1].replace(/^[^\p{Lu}]*/u, '').replace(/^[\p{L}\d][\p{L}\d\-]*(?:\s+[\p{L}\d][\p{L}\d\-]*){0,2}\s*:\s+(?=\p{Lu})/u, '').trim()
      : '';
    const original = orig ? { author: origAuthor, year: orig[2] } : undefined;
    // Every year of the cited work's year list is kept ("as cited in Birch 2020, 2021").
    return inner.map((c, k) => ({
      ...c,
      start: k === 0 ? raw.length - raw.trimStart().length : off + c.start,
      end: off + c.end,
      original,
    }));
  }
  const lead = raw.length - raw.trimStart().length;
  let body = raw.trim();
  let offset = lead;
  const strip = (re: RegExp): void => {
    const mm = re.exec(body);
    if (mm && mm.index === 0 && mm[0].length < body.length) {
      offset += mm[0].length;
      body = body.slice(mm[0].length);
    }
  };
  const stripLeadIn = (): void => {
    const n = leadInLength(body);
    if (n > 0 && n < body.length) { offset += n; body = body.slice(n); }
  };
  const beforeLeadIn = body;
  stripLeadIn();
  stripLeadIn(); // a lead-in can stack: "but see e.g. Lee 2001"
  countSeeDecision(beforeLeadIn, body);
  strip(/^(?:and|in)\s+(?=\p{Lu})/u);
  // Initials before the first surname ("S. Lee & Feeley 2018", "M. D. Lee 2013"), as the APA
  // reader takes them; the initials are read back from the text afterwards (0.7.94).
  strip(/^(?:\p{Lu}\.\s*){1,3}(?=\p{Lu}\p{Ll})/u);
  const tryParse = (b: string, off: number): MemberCitation[] => {
    for (const shape of NAME_SHAPES) {
      const nm = shape.re.exec(b);
      if (!nm) continue;
      const afterName = b.slice(nm[0].length);
      const ym = new RegExp(
        String.raw`^(\s*,\s*|\s+)(${LIST_YEAR}(?:\s*,\s*${LIST_YEAR})*)(${MEMBER_PAGE})${MEMBER_TRAILER}$`,
        'i',
      ).exec(afterName);
      if (!ym) continue;
      const names = shape.org ? [nm[1]] : nm[1].split(/,?\s+(?:and|&)\s+|\s*,\s*/).filter((x) => x.trim());
      const first = names[0].trim();
      const firstWord = first.split(/\s+/)[0];
      if (rejectIf(isMonthName(firstWord), 'month-name') || rejectIf(isCommonWord(firstWord), 'common-word')) continue;
      if (shape.org && rejectIf(!orgLeadAllowed(firstWord), 'org-lead')) continue;
      const comma = /,/.test(ym[1]);
      const yearTokens = ym[2].split(/\s*,\s*/);
      if (!comma && names.length === 1 && !shape.etAl && rejectIf(isNonAuthorBeforeBareYear(first, yearTokens[0]), 'non-author-before-year')) continue;
      const authors = names.map((n) => createAuthor(n));
      if (shape.org) authors[0].isOrganization = true;
      if (shape.etAl) authors.push(createAuthor('et al.', true));
      const out: MemberCitation[] = [];
      let cursor = nm[0].length + ym[1].length;
      yearTokens.forEach((tok, k) => {
        const at = b.indexOf(tok, cursor);
        cursor = at + tok.length;
        const { year, suffix } = parseYear(tok.replace(/\s+/g, ' '));
        out.push({ authors, year, suffix, start: off + (k === 0 ? 0 : at), end: off + at + tok.length });
      });
      const page = ym[3].replace(/^\s*[,:]\s*/, '').trim();
      if (page && out.length) out[out.length - 1].pageNumbers = page;
      return out;
    }
    return [];
  };
  const direct = tryParse(body, offset);
  if (direct.length) return direct;
  // A label before a colon: "MAPLE: Takami 2019", "groopM: Imelfort et al. 2014".
  const label = /^[\p{L}\d][\p{L}\d\-]*(?:\s+[\p{L}\d][\p{L}\d\-]*){0,2}\s*:\s+(?=\p{Lu})/u.exec(body);
  if (label) {
    const labelled = tryParse(body.slice(label[0].length), offset + label[0].length);
    if (labelled.length) return labelled;
  }
  // Prose before the author list that no lead-in list names: "reviewed by Katju 2012",
  // "package geomorph, Adams and Otarola-Castillo 2013", "as discussed above: Shine 1989"
  // (d-dd6437). The first cut after which the rest reads as a citation, when what it cuts off is
  // prose: names the surname grammar does not read ("Ridderinkhof, vanderMolen, Band & Bashore")
  // are not cut down to the last authors. Capitalised words with no comma before the name are a
  // two-word surname ("Levy Karin et al. 2020"): the member is read from its last word and the
  // two-word-surname pass gives the name back its head.
  const cut = proseLeadInCut(body, (rest) => tryParse(rest, 0).length > 0);
  const prefix = cut > 0 ? body.slice(0, cut) : '';
  if (cut > 0 && (hasProseWord(prefix) || COMPOUND_SURNAME_HEAD.test(prefix))) return tryParse(body.slice(cut), offset + cut);
  return [];
}

// ── main detection ──────────────────────────────────────────────────────

export function detectHarvardCitations(rawText: string, rejects?: AuthorYearRejectCounts): DetectedCitation[] {
  return withRejectSink(rejects, () => detectHarvard(rawText));
}

function detectHarvard(rawText: string): DetectedCitation[] {
  // Length-preserving: running headers blanked (d-5a4c1a), typography folded.
  const text = maskCitationShapes(foldNameTypography(maskRepeatedPageLines(rawText)));
  const citations: DetectedCitation[] = [];
  const processedPositions = new Set<string>();

  function add(c: DetectedCitation): void {
    // A narrative member of a ';' list inside its parenthesis spans itself ("Lee (2001" in
    // "Lee (2001; Kim, 2005)"), as in the APA reader.
    if (c.citationStyle === 'narrative') {
      const end = narrativeMemberEnd(text, c.position.start, c.position.end);
      if (end !== c.position.end) {
        c.position = { start: c.position.start, end };
        c.raw = text.slice(c.position.start, end);
        c.normalized = c.raw.replace(/\s+/g, ' ').trim();
      }
    }
    // A narrative author and its "(year)" a paragraph apart are two table cells (d-d195a6).
    if (c.citationStyle === 'narrative' && rejectIf(isSplitTableCellCitation(text, c.position.start, c.position.end), 'table-cell:narrative')) return;
    const tail = maskedTailEnd(text, rawText, c.position.end, c.position.start);
    if (tail !== c.position.end && c.raw === text.slice(c.position.start, c.position.end)) {
      c.position = { start: c.position.start, end: tail };
      c.raw = text.slice(c.position.start, tail);
    }
    // `raw` is the caller's own text, never the folded copy (consult 2026-12-02, finding 3).
    if (c.raw === text.slice(c.position.start, c.position.end)) c.raw = rawText.slice(c.position.start, c.position.end);
    const k = `${c.position.start}-${c.position.end}`;
    if (!processedPositions.has(k)) {
      processedPositions.add(k);
      citations.push(c);
    } else {
      countReject('duplicate:position');
    }
  }

  let m: RegExpExecArray | null;

  // ── Parenthetical members (runs first) ──
  // Every parenthetical holding a year is split into its members (';' and, in this no-comma
  // style, ', ' after a year: "(Vogt 1986, Weidenmüller et al. 2002)"), and each member is
  // read by parseMember: lead-in, label colon, year list, page locator and trailing prose
  // handled in one place. A paren that yields a citation here is skipped by the
  // single-pattern passes below, so it is never emitted twice at a different span.
  const handledParens = new Set<number>();
  const PAREN = new RegExp(String.raw`\(([^()]*?(?:\d{4}[a-z]?|${UNDATED}|${IN_PRESS})[^()]*)\)`, 'gi');
  while ((m = PAREN.exec(text)) !== null) {
    const innerStart = m.index + 1;
    let emitted = 0;
    // Inside a paren a blank line is a page or column break, not a table-cell boundary: the
    // member is read with its whitespace flattened (same length, so offsets hold), as the
    // single-pattern passes of earlier releases read "(Förster, Liberman, &\n\nHiggins 2005)".
    const pieces = splitMembers(m[1]);
    const found = pieces.flatMap((piece) => parseMember(piece.text.replace(/\s/g, ' ')).map((c) => ({ piece, c })));
    // A paren holding ONE member with ONE citation spans the whole paren, "(Reyna 2004)", as the
    // APA detector and earlier releases do; members of a list span themselves.
    // Only when the paren is nothing but the citation (with a lead-in, label or page locator):
    // "(n = 40, Lee 2001)" or "(Lee 2001, but see chapter 3)" span the member alone (consult
    // 2026-12-03, round 2 finding 6).
    const bare = (): boolean => {
      const { piece, c } = found[0];
      const before = piece.text.slice(0, c.start).trim();
      const after = piece.text.slice(c.end).trim();
      // What parseMember strips: up to two lead-ins, then "and"/"in" or a label colon.
      let rest = before + ' ';
      for (let k = 0; k < 2; k++) {
        rest = rest.slice(leadInLength(rest));
      }
      rest = rest.trim();
      const leadOk = rest === ''
        || /^(?:[\p{L}\d][\p{L}\d\-]*(?:\s+[\p{L}\d][\p{L}\d\-]*){0,2}\s*:|and|in)$/iu.test(rest);
      const tailOk = after === '' || new RegExp(String.raw`^${MEMBER_PAGE}$`).test(', ' + after.replace(/^[,:]\s*/, ''));
      return leadOk && tailOk;
    };
    const whole = pieces.length === 1 && found.length === 1 && bare();
    for (const { piece, c } of found) {
      {
        const start = whole ? m.index : innerStart + piece.offset + c.start;
        const end = whole ? m.index + m[0].length : innerStart + piece.offset + c.end;
        add({
          raw: text.slice(start, end),
          normalized: text.slice(start, end).replace(/\s+/g, ' ').trim(),
          type: c.original ? 'secondary' : classify(c.authors),
          citationStyle: 'parenthetical',
          authors: c.authors,
          year: c.year,
          yearSuffix: c.suffix,
          position: { start, end },
          context: extractContext(text, start, end - start),
          ...(c.original ? { originalAuthor: c.original.author, originalYear: c.original.year } : {}),
          ...(c.pageNumbers ? { pageNumbers: c.pageNumbers } : {}),
        });
        emitted++;
      }
    }
    if (emitted > 0) handledParens.add(m.index);
  }

  // ── Et al. ──
  HARVARD_PATTERNS.etAl.lastIndex = 0;
  while ((m = HARVARD_PATTERNS.etAl.exec(text)) !== null) {
    if (rejectIf(handledParens.has(m.index), 'duplicate:paren')) continue;
    const { year, suffix } = parseYear(m[2]);
    add({
      raw: m[0],
      normalized: m[0].replace(/\s+/g, ' ').trim(),
      type: 'et_al',
      citationStyle: 'parenthetical',
      authors: [createAuthor(m[1]), createAuthor('et al.', true)],
      year,
      yearSuffix: suffix,
      position: { start: m.index, end: m.index + m[0].length },
      context: extractContext(text, m.index, m[0].length),
    });
  }

  // ── Three+ authors (ASA style: Author, Author, and Author Year) ──
  HARVARD_PATTERNS.threeAuthor.lastIndex = 0;
  while ((m = HARVARD_PATTERNS.threeAuthor.exec(text)) !== null) {
    if (rejectIf(handledParens.has(m.index), 'duplicate:paren')) continue;
    const { year, suffix } = parseYear(m[3]);
    // Parse all comma-separated authors + the last "and" author
    const authorList = m[1].split(/,\s+/).map(a => createAuthor(a.trim()));
    authorList.push(createAuthor(m[2]));
    add({
      raw: m[0],
      normalized: m[0].replace(/\s+/g, ' ').trim(),
      type: 'two_authors', // Use two_authors type for matching compatibility
      citationStyle: 'parenthetical',
      authors: authorList,
      year,
      yearSuffix: suffix,
      position: { start: m.index, end: m.index + m[0].length },
      context: extractContext(text, m.index, m[0].length),
    });
  }

  // ── Two authors ──
  HARVARD_PATTERNS.twoAuthor.lastIndex = 0;
  while ((m = HARVARD_PATTERNS.twoAuthor.exec(text)) !== null) {
    if (rejectIf(handledParens.has(m.index), 'duplicate:paren')) continue;
    const { year, suffix } = parseYear(m[3]);
    add({
      raw: m[0],
      normalized: m[0].replace(/\s+/g, ' ').trim(),
      type: 'two_authors',
      citationStyle: 'parenthetical',
      authors: [createAuthor(m[1]), createAuthor(m[2])],
      year,
      yearSuffix: suffix,
      position: { start: m.index, end: m.index + m[0].length },
      context: extractContext(text, m.index, m[0].length),
    });
  }

  // ── Single with page ──
  HARVARD_PATTERNS.singleWithPage.lastIndex = 0;
  while ((m = HARVARD_PATTERNS.singleWithPage.exec(text)) !== null) {
    if (rejectIf(handledParens.has(m.index), 'duplicate:paren')) continue;
    const { year, suffix } = parseYear(m[2]);
    add({
      raw: m[0],
      normalized: m[0].replace(/\s+/g, ' ').trim(),
      type: 'single',
      citationStyle: 'parenthetical',
      authors: [createAuthor(m[1])],
      year,
      yearSuffix: suffix,
      pageNumbers: m[3],
      position: { start: m.index, end: m.index + m[0].length },
      context: extractContext(text, m.index, m[0].length),
    });
  }

  // ── Single ──
  HARVARD_PATTERNS.single.lastIndex = 0;
  while ((m = HARVARD_PATTERNS.single.exec(text)) !== null) {
    if (rejectIf(handledParens.has(m.index), 'duplicate:paren')) continue;
    // "(Image 1750)", "(Since 2008)", "(June 2008)" are not citations. Only the no-comma
    // form asks, as in detectCitations: "(May, 2008)" with a comma is an author named May.
    if (!commaBeforeYear(m[0], m[1]) && rejectIf(isNonAuthorBeforeBareYear(m[1], m[2]), 'non-author-before-year')) continue;
    const { year, suffix } = parseYear(m[2]);
    const authors = [createAuthor(m[1])];
    add({
      raw: m[0],
      normalized: m[0].replace(/\s+/g, ' ').trim(),
      type: classify(authors),
      citationStyle: 'parenthetical',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: m.index, end: m.index + m[0].length },
      context: extractContext(text, m.index, m[0].length),
    });
  }

  // ── Narrative citations (identical to APA) ──
  // Smith (2020), Smith and Jones (2020), Smith et al. (2020)
  // These are shared across APA and Harvard — reuse the same patterns.
  // Order matters: more specific patterns first (et al., two-author) before single.

  // One citation per year of a narrative year list ("Ross (1999, 2001)"), as for a paren
  // ("(Lee, 2001, 2003)"): the first from the author to its year, each later one its year
  // alone. Before 0.7.94 the second year was read as a page and lost.
  // An organisation named with "and" ("Centers for Disease Control and Prevention (2020)") is
  // one author, or two organisations ("… Commission and Association of …"), never the two
  // people "Control" and "Prevention" the two-author pattern below reads (0.7.94).
  // A narrative organisation without "and" ("World Health Organization (2020)") likewise (0.7.95).
  // So is one whose name holds a comma list ("Department of Health, Education, and Welfare"),
  // narrative or in a parenthesis, where it was dropped (commaListOrganisations, 0.7.95).
  const commaOrgs = commaListOrganisations(text);
  for (const o of commaOrgs.filter((x) => !x.narrative)) {
    const { year, suffix } = parseYear(o.yearToken);
    add({
      raw: text.slice(o.start, o.end),
      normalized: text.slice(o.start, o.end).replace(/\s+/g, ' ').trim(),
      type: 'group_full',
      citationStyle: 'parenthetical',
      authors: [{ ...createAuthor(o.name), isOrganization: true }],
      year,
      yearSuffix: suffix,
      position: { start: o.start, end: o.end },
      context: extractContext(text, o.start, o.end - o.start),
    });
  }
  const orgSpans = [
    ...commaOrgs.filter((x) => x.narrative).map((x) => ({ start: x.start, end: x.end, names: [x.name], yearToken: x.yearToken })),
    ...narrativeOrganisationsWithAnd(text), ...narrativeOrganisations(text),
  ];
  for (const o of orgSpans) {
    const authors = o.names.map((n) => ({ ...createAuthor(n), isOrganization: true }));
    const { year, suffix } = parseYear(o.yearToken);
    add({
      raw: text.slice(o.start, o.end),
      normalized: text.slice(o.start, o.end).replace(/\s+/g, ' ').trim(),
      type: authors.length === 2 ? 'two_authors' : 'group_full',
      citationStyle: 'narrative',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: o.start, end: o.end },
      context: extractContext(text, o.start, o.end - o.start),
    });
  }
  const addNarrative = (mm: RegExpExecArray, authors: ParsedCitationAuthor[], type: CitationType, first: string, more: string | undefined): void => {
    if (rejectIf(orgSpans.some((o) => mm.index >= o.start && mm.index < o.end), 'duplicate:org-span')) return;
    const years = [first, ...(more ?? '').split(',').map((y) => y.trim()).filter(Boolean)];
    let from = mm[0].indexOf('(');
    for (const [k, y] of years.entries()) {
      const at = mm[0].indexOf(y, from);
      from = at + y.length;
      const start = mm.index + (k === 0 || years.length === 1 ? 0 : at);
      const end = years.length === 1 ? mm.index + mm[0].length : mm.index + at + y.length;
      const { year, suffix } = parseYear(y);
      add({
        raw: text.slice(start, end),
        normalized: text.slice(start, end).replace(/\s+/g, ' ').trim(),
        type,
        citationStyle: 'narrative',
        authors,
        year,
        yearSuffix: suffix,
        position: { start, end },
        context: extractContext(text, mm.index, mm[0].length),
      });
    }
  };

  // A narrative list of three or more names, or of names before "et al." ("Foster, Haltiwanger,
  // and Krizan (2001)", "Bartoš, Maier, Wagenmakers, et al. (2022)"): keyed on the first name, as
  // in the APA reader. Before 0.7.95 the single and two-author passes below read only its last
  // one or two names (d-ac0fd7). A sentence connector leading the list is dropped; a list of two
  // names before "et al." with no comma is read only when the first is no prose word.
  const listSpans: Array<{ start: number; end: number }> = [];
  const inListSpan = (at: number): boolean => listSpans.some((sp) => at >= sp.start && at < sp.end);
  const narrativeList = new RegExp(
    String.raw`${NAME_START}(${SURNAME}(?:,${SEP}${SURNAME}){1,5})(?:,?${SEP}(?:and|&)${SEP}(${SURNAME})|(,?${SEP}et\s*\.?\s*al\.?))${SEP}\(${YEAR}${MORE_YEARS}${NARRATIVE_TAIL}\)`,
    'g',
  );
  while ((m = narrativeList.exec(text)) !== null) {
    if (rejectIf(orgSpans.some((o) => m!.index >= o.start && m!.index < o.end), 'duplicate:org-span')) continue;
    const names = m[1].split(/\s*,\s*/).map((x) => x.trim()).filter(Boolean);
    let dropped = 0;
    while (names.length && (isSentenceConnector(names[0]) || isListLeadFunctionWord(text, m.index + m[0].indexOf(names[0]), names[0]) || isCommonWord(names[0]) ||
      isProsePlaceAt(text, m.index + m[0].indexOf(names[0]), names[0]))) { names.shift(); dropped++; }
    const etAl = !!m[3];
    // Two names are a list only after a dropped lead word ("Also, Werth, and Strack"): "Smith and
    // Lee (2001)" is the two-author pass's.
    if (rejectIf(names.length === 0 || (names.length + (etAl ? 0 : 1) < (dropped ? 2 : 3) && !(etAl && names.length === 2)), 'list:too-short')) continue;
    if (etAl && names.length === 2 && !/,\s*et\s*\.?\s*al/.test(m[3]) && rejectIf(isProseBeforeEtAl(text, m.index, names[0]), 'list:prose-before-et-al')) continue;
    if (rejectIf(isMonthName(names[0]), 'month-name')) continue;
    const at = dropped ? m.index + m[0].indexOf(names[0]) : m.index;
    const authors = [...names.map((n) => createAuthor(n)), etAl ? createAuthor('et al.', true) : createAuthor(m[2])];
    const shifted = { ...m, index: at, 0: m[0].slice(at - m.index) } as unknown as RegExpExecArray;
    listSpans.push({ start: m.index, end: m.index + m[0].length });
    addNarrative(shifted, authors, etAl ? 'et_al' : classify(authors), m[4], m[5]);
  }

  // Et al. narrative
  const narrativeEtAl = new RegExp(String.raw`${NAME_START}(${SURNAME})(?:\s+et\s*\.?\s*al\.?|${GLUED_ET_AL})\s+\(${YEAR}${MORE_YEARS}${NARRATIVE_TAIL}\)`, 'g');
  while ((m = narrativeEtAl.exec(text)) !== null) {
    if (rejectIf(inListSpan(m.index), 'duplicate:list-span')) continue;
    if (rejectIf(isCommonWord(m[1]), 'common-word')) continue;
    // A sentence connector is no author, unless it is also a surname ("Later et al. (2001)"), as
    // in the APA reader (d-2dcc18).
    if (rejectIf(isSentenceConnector(m[1]) && !isSurnameConnector(m[1]), 'sentence-connector')) continue;
    addNarrative(m, [createAuthor(m[1]), createAuthor('et al.', true)], 'et_al', m[2], m[3]);
  }

  // Two author narrative, joined by "and" or "&". Before 0.7.95 "Kim & Lee (2010)" fell to the
  // single pass and was read as one author, "kim & lee"; the APA reader read two (d-2fdcd2).
  const narrativeTwo = new RegExp(String.raw`${NAME_START}(${SURNAME})\s+(?:and|&)\s+(${SURNAME})\s+\(${YEAR}${MORE_YEARS}${NARRATIVE_TAIL}\)`, 'g');
  while ((m = narrativeTwo.exec(text)) !== null) {
    if (rejectIf(inListSpan(m.index), 'duplicate:list-span')) continue;
    if (rejectIf(isCommonWord(m[1]), 'common-word')) continue;
    if (rejectIf(isSentenceConnector(m[1]) && !isSurnameConnector(m[1]), 'sentence-connector')) continue;
    addNarrative(m, [createAuthor(m[1]), createAuthor(m[2])], 'two_authors', m[3], m[4]);
  }

  // Single narrative (last — least specific)
  const narrativeSingle = new RegExp(String.raw`${NAME_START}(${NAME_RUN})\s+\(${YEAR}${MORE_YEARS}${NARRATIVE_TAIL}\)`, 'g');
  while ((m = narrativeSingle.exec(text)) !== null) {
    if (rejectIf(inListSpan(m.index), 'duplicate:list-span')) continue;
    // Check both the full captured name and its first word (for "Also like Kalmijn" → "also")
    const firstWord = m[1].split(/\s+/)[0].toLowerCase();
    if (m[1] !== 'See' && (rejectIf(COMMON_WORDS.has(m[1].toLowerCase()), 'common-word') || rejectIf(COMMON_WORDS.has(firstWord), 'common-word'))) {
      // A common word joined to a particle surname ("Furthermore de la Cruz (2001)"): the
      // surname after it is retried on its own.
      // Only before a particle: "See and Petty (2013)" is the two-author citation, not Petty.
      if (new RegExp(String.raw`^\S+${SEP}${LEAD_LC_PARTICLE}${SEP}`).test(m[1])) {
        narrativeSingle.lastIndex = m.index + m[0].search(/\s/) + 1;
      }
      continue;
    }
    // A lone connector before a year is prose ("Then (2001) argued"), as in the APA reader.
    if (rejectIf(isSentenceConnector(m[1]), 'sentence-connector')) continue;
    // A run joined by "and" that overlaps a reading already made ("Jones and Smith and Brown
    // (2019)", where the two-author pass read "Smith and Brown") would add a second reading of the
    // same citation, one "author" named "jones and smith and brown"; the APA reader reads only
    // "Smith and Brown" (0.7.95).
    const runEnd = m.index + m[0].length;
    if (rejectIf(/\s(?:and|&)\s/.test(m[1]) && citations.some((c) => m!.index < c.position.end && c.position.start < runEnd), 'duplicate:overlap')) continue;
    addNarrative(m, [createAuthor(m[1])], 'single', m[2], m[3]);
  }

  // "Pirtle et al., 2019" with no parenthesis at all, where no citation is read yet (d-dd6437).
  for (const b of bareEtAlCitations(text)) {
    if (citations.some((c) => b.start < c.position.end && c.position.start < b.end)) continue;
    if (rejectIf(isCommonWord(b.surname) || isMonthName(b.surname), 'common-word')) continue;
    const { year, suffix } = parseYear(b.year);
    add({
      raw: text.slice(b.start, b.end),
      normalized: text.slice(b.start, b.end).replace(/\s+/g, ' ').trim(),
      type: 'et_al',
      citationStyle: 'narrative',
      authors: [createAuthor(b.surname), createAuthor('et al.', true)],
      year,
      yearSuffix: suffix,
      position: { start: b.start, end: b.end },
      context: extractContext(text, b.start, b.end - b.start),
    });
  }

  // A neighbouring cell's word between a table row's authors and its year (d-d195a6).
  for (const c of citations) {
    if (c.citationStyle !== 'narrative' || c.authors?.length !== 1 || c.authors[0].isEtAl) continue;
    const row = interleavedTableRowAuthors(text, c.position.start, c.position.end);
    if (!row) continue;
    c.authors = [...row.names.map((n) => createAuthor(n)), ...(row.etAl ? [createAuthor('et al.', true)] : [])];
    c.type = row.etAl ? 'et_al' : 'two_authors';
    c.position = { start: row.start, end: c.position.end };
    c.raw = rawText.slice(row.start, c.position.end);
    c.normalized = c.raw.replace(/\s+/g, ' ').trim();
    c.context = extractContext(rawText, row.start, c.position.end - row.start);
  }

  // A sentence word joined to a surname through a particle is not part of the name (d-e69ee0).
  for (const c of citations) {
    const a0 = c.authors?.[0];
    if (!a0 || a0.isEtAl || !c.raw.startsWith(a0.raw)) continue;
    const t = trimSentenceWordBeforeParticle(a0.raw);
    if (!t) continue;
    c.authors[0] = createAuthor(t.name);
    c.position = { start: c.position.start + t.offset, end: c.position.end };
    c.raw = c.raw.slice(t.offset);
    c.normalized = c.raw.replace(/\s+/g, ' ').trim();
  }

  // Two organisations joined by "and" in a parenthesis are two authors, as in the APA reader.
  for (const c of citations) {
    if (c.authors?.length !== 1 || !/\sand\s/.test(c.authors[0].raw)) continue;
    const two = splitTwoOrganisations(c.authors[0].raw);
    if (!two) continue;
    c.authors = two.map((n) => ({ ...createAuthor(n), isOrganization: true }));
    c.type = 'two_authors';
  }

  // Two capitalised words before a parenthetical member's year are one surname, unless the
  // first leads in, as in the APA reader (d-a9a9c5, d-6d2d13).
  for (const c of citations) {
    const a0 = c.authors?.[0];
    if (c.citationStyle !== 'parenthetical' || !a0 || a0.isEtAl) continue;
    const two = twoWordSurname(text, c.position.start, a0.raw, c.authors.length === 1);
    if (!two) continue;
    // A group or a construct before the authors is the example the citation illustrates, as in
    // the APA reader.
    if (isProseHeadName(two.name) && c.authors.length >= 2 && !c.authors[1].isEtAl) {
      const at = text.indexOf(c.authors[1].raw, c.position.start);
      if (at < 0) continue;
      c.authors = c.authors.slice(1);
      c.position = { start: at, end: c.position.end };
      c.raw = rawText.slice(at, c.position.end);
      c.normalized = c.raw.replace(/\s+/g, ' ').trim();
      c.type = classify(c.authors);
      continue;
    }
    c.authors[0] = createAuthor(two.name);
    // The parenthesis's only citation spans the parenthesis, as in the APA reader ("(Levy Karin
    // et al. 2020)", not "Levy Karin et al. 2020").
    const open = /\(\s*$/.exec(rawText.slice(Math.max(0, two.start - 4), two.start));
    const close = /^\s*\)/.exec(rawText.slice(c.position.end));
    const start = open && close ? two.start - open[0].length : two.start;
    const end = open && close ? c.position.end + close[0].length : c.position.end;
    c.position = { start, end };
    c.raw = rawText.slice(start, end);
    c.normalized = c.raw.replace(/\s+/g, ' ').trim();
    c.type = classify(c.authors);
  }

  // The initials written with the first author ("Wang C. et al.", "C. Wang"), from the caller's
  // text: two first authors with one surname are told apart by them (APA 8.20).
  for (const c of citations) {
    const a0 = c.authors?.[0];
    if (!a0 || a0.isEtAl || a0.isOrganization) continue;
    const from = Math.max(0, c.position.start - 12);
    const ini = firstAuthorInitials(rawText.slice(from, c.position.end), a0.raw);
    if (ini) a0.initials = ini;
  }

  // A catalogue entry whose index number is glued to its first author ("Sources: 3Aguinis and
  // Vandenberg (2014)") is no citation, as in the APA reader; before 0.7.95 this reader kept its
  // last author ("Vandenberg (2014)").
  for (let k = citations.length - 1; k >= 0; k--) {
    if (rejectIf(isDigitGluedSourceIndex(text, citations[k]), 'digit-glued-index')) citations.splice(k, 1);
    else if (rejectIf(isPresentationVenue(text, citations[k]), 'presentation-venue')) citations.splice(k, 1);
  }

  // "World Health Organization (2020, p. 4)": keyed on the whole organisation, as in the APA reader.
  rekeyQualifiedOrganisations(text, citations);

  // a citation list whose "(" the text extraction lost (d-b0bc17)
  for (const c of citations) trimRestoredOpen(c);
  citations.sort((a, b) => a.position.start - b.position.start);
  // A year-list member's raw is the whole list as written, never a bare "2001".
  yearListRaw(citations, rawText, { normalized: true });
  return citations;
}
