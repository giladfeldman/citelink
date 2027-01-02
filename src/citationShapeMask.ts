/**
 * Citation shapes both author-year detectors read the same way, 0.7.94 (debt d-dd6437).
 *
 * `maskCitationShapes` rewrites a few written forms of an ordinary citation into the form the
 * detectors' patterns already read. It is length-preserving: every offset into the masked copy
 * indexes the caller's text, and both detectors hand back `raw` from the caller's text.
 *   - an initial between the surname and "et al." ("Wang C. et al.") is blanked;
 *   - "et al.." with a doubled period loses the second period;
 *   - an abbreviation in a nested parenthesis inside a citation parenthesis
 *     ("(World Health Organization (WHO), 2020)") is blanked;
 *   - a year range of one to three years closing a citation ("(Okonkwo, 2019–2020)") reads as
 *     its first year (d-6b7aa8);
 *   - a citation in square brackets ("[Schelkunov et al. 2015]") and a bracketed year after
 *     "et al." ("Roco et al. [2015]") become parentheses.
 *
 * `proseLeadInCut` finds where an author list starts after prose the fixed lead-in lists do not
 * name ("reviewed by", "package geomorph,", "as discussed above:").
 *
 * `bareEtAlCitations` finds "Name et al., year" written with no parenthesis at all.
 */
import { MONTH_NAMES } from './dateForms.js';
import type { DetectedCitation } from './citationDetector.js';

const YEAR = String.raw`(?:1[89]|20)\d{2}[a-z]?`;

const blank = (s: string): string => s.replace(/[^\r\n]/g, ' ');

// One line end. A "\r" is one only when no "\n" follows: else a pattern backtracked into a CRLF
// and read its "\r" and its "\n" as two line ends, a blank line (0.7.95 corpus diff).
const LINE_END = String.raw`(?:\r\n|\r(?!\n)|[\n\v\f\u0085\u2028])`;
/**
 * One character of a note after a narrative citation's year ("Lee (2001, p. 5)", "(2001,
 * Experiment 3)"): never a parenthesis, bracket or ';', never the start of a blank line or of a
 * new sentence. A note that ran on over those took the next paragraph or "(see x" into the
 * citation (release review 2026-12-05, d-a48063, d-e6aade).
 */
// The blank-line look-ahead starts with spaces that are no line end, so a "\s*" cannot take the
// "\r" of one CRLF and leave its "\n" to read as a second line end.
export const NOTE = String.raw`(?:(?![^\S\r\n\v\f\u0085\u2028\u2029]*${LINE_END}[^\S\r\n]*${LINE_END})(?!(?<!\b(?:pp?|cf|vol|ch|chap|no|fig|figs|eq|exp|sec|para|ed|eds|trans|n|nn|e\.g|i\.e))[.!?]\s+[A-Z])[^()\[\];\u2029])`;
/**
 * What may close a narrative citation's parenthesis after its year or year list: a note (",
 * p. 5", ": 153"), a bracketed note, then the rest of a ';' list ("Lee (2001; Kim, 2005)").
 * Group-free, so it adds no capture group to a caller's pattern.
 */
// A note may hold a short parenthesis with no year ("PNAS, 110 (33), 13684"), and runs up to 300
// characters: a description or a quoted definition ("(1977, "the influence of a global evaluation
// ...," p. 250)") is longer than 80, and with the earlier cap the citation was lost (corpus diff
// 2026-12-06). The blank-line and sentence-end stops bound a note that never closes.
const NOTE_PAREN = String.raw`\((?![^()]*\b(?:1[89]|20)\d{2}\b)[^()\[\];\r\n ]{1,40}\)`;
export const NARRATIVE_TAIL = String.raw`(?:\s*,(?!\s*(?:1[89]|20)\d{2}[a-z]?\s*[,);\[])\s*(?:${NOTE}|${NOTE_PAREN}){1,300}|\s*:\s*\d(?:${NOTE}|${NOTE_PAREN}){0,300})?(?:\s*\[[^\[\]\u2029]{1,80}\])?(?:\s*;[^()\[\]\u2029]{1,300}?)?\s*`;

/** The end of a narrative citation in `text` whose span runs [start, end): cut before a ';' that
 *  opens the next member inside its parenthesis, so the member spans itself, as in a ';' list. */
export function narrativeMemberEnd(text: string, start: number, end: number): number {
  const s = text.slice(start, end);
  const open = s.indexOf('(');
  const semi = open < 0 ? -1 : s.indexOf(';', open);
  if (semi < 0) return end;
  return start + s.slice(0, semi).replace(/\s+$/, '').length;
}

/** One printed initial. Romanised Cyrillic and Greek names have some of two letters ("Yu. V. Smirnov"). */
const ONE_INITIAL = String.raw`(?:\p{Lu}|Yu|Ya|Ye|Yo|Ju|Ja|Iu|Ia|Zh|Kh|Ch|Sh|Ts|Th|Ph)\.`;
const PRINTED_INITIALS = String.raw`${ONE_INITIAL}(?:\s*[-\u2010\u2011]?${ONE_INITIAL}){0,3}`;

const INITIAL_BEFORE_ET_AL = new RegExp(String.raw`(?<=\p{Lu}[\p{Ll}'\u2019-]+)(\s+)(${PRINTED_INITIALS})(?=\s+et\s*al\b)`, 'gu');
const DOUBLED_AL_PERIOD = /(\bet\s*al\.)\.(?!\.)/g;
const NESTED_ABBREVIATION = new RegExp(
  String.raw`(?=\s\()(?<=\([^()\n]*\p{L})\s\(\p{Lu}{2,}\p{Ll}?s?\)(?=[^()]*\b${YEAR}\b[^()]*\))`,
  'gu',
);
// One wrapped line inside the brackets is allowed ("[Evans, Hawkins, & Brown,\n2017]"), a blank line not.
// A page or other locator after the year ("[Koch, 2020, p. 5]"), and a surname that opens with
// an apostrophe ("[O'Brien, 2015]") or a lowercase particle ("[van der Berg, 2020]") (d-b5b615).
const BRACKET_LOCATOR = String.raw`(?:,\s*(?:pp?\.|paras?\.|chaps?\.|ch\.|sec\.|fig\.)\s*[\p{L}\d–-]{1,12})?`;
const BRACKET_OPENER = String.raw`(?:\p{Lu}[\p{Ll}'’]|(?:(?:van|von|de|der|den|du|da|di|le|la|ten|ter|del|della|dos|das)\s+)+\p{Lu})`;
const BRACKETED_CITATION = new RegExp(String.raw`\[(${BRACKET_OPENER}(?:[^\[\]()\n]|\r?\n(?![ \t]*\r?\n)){0,100}?\b${YEAR}${BRACKET_LOCATOR})\](,?)`, 'gu');
const BRACKETED_YEAR_AFTER_ET_AL = new RegExp(String.raw`(?=\[)(?<=\bet\s*al\.?\s*)\[(${YEAR}${BRACKET_LOCATOR})\](,?)`, 'gu');
// A bracketed year after any other word ("Lee [2016]", "Lee and Kim [2016]"): read as a
// parenthesised year, and the narrative readers decide whether the word before it is a name
// ("Table [2020]" stays no citation, as "Table (2020)" does).
const NUMBERED_BRACKET = /\[\d{1,3}(?:\s*[,–-]\s*\d{1,3})*\]/;
const BRACKETED_YEAR_AFTER_WORD = new RegExp(String.raw`(?<=[\p{L}'’]\s{1,2})\[(${YEAR}${BRACKET_LOCATOR})\](,?)`, 'gu');

/** A year range closing a citation: "(Okonkwo, 2019–2020)", "Okonkwo (2019–20)",
 *  "(Okonkwo 2019-2020; Lee, 2001)". */
const YEAR_RANGE_IN_CITATION = /(?=1[89]|20)(?<=(?:\p{L}|\.|,)\s*|\(\s*)((?:1[89]|20)\d{2})([–—-])((?:1[89]|20)\d{2}|\d{2})(?=\s*[);])/gu;

/** The range's tail blanked, so it reads as its first year (the year the reference parser keys
 *  a ranged entry on), when it spans one to three years. A wider span is a period or a
 *  lifespan ("Mozart (1756–1791)"), not a work, and is left as written. */
function maskYearRange(m: string, y1: string, dash: string, y2: string): string {
  const end = y2.length === 2 ? Number(y1.slice(0, 2) + y2) : Number(y2);
  const span = end - Number(y1);
  return span >= 1 && span <= 3 ? y1 + blank(dash + y2) : m;
}

/**
 * True when `at` lies inside a parenthesis opened earlier in the same paragraph. A bracketed
 * citation there becomes one more list member (its brackets read as ";"), not a nested
 * parenthesis: "(for an example [SpAM; Koch et al., 2020], see Hout, 2013; Lee, 2016)" kept
 * only Koch when the brackets became "(" and ")" (0.7.94 corpus diff).
 */
function insideOpenParen(s: string, at: number): boolean {
  let depth = 0;
  let line = -1;
  for (let i = at - 1; i >= 0 && at - i <= PAREN_WINDOW; i--) {
    const ch = s[i];
    if (LINE_TERMINATOR.test(ch)) {
      if (ch === '\u2029' || (line >= 0 && isParagraphBreak(s.slice(i, line + 1)))) return false;
      if (!(ch === '\r' && s[i + 1] === '\n')) line = i;
    } else if (ch === ')') {
      depth++;
    } else if (ch === '(') {
      if (depth === 0) return true;
      depth--;
    }
  }
  return false;
}

/** How far the two scans look for their parenthesis: a paragraph break ends them sooner. Was 600
 *  characters, which lost a member of a longer parenthesis (d-49918d). */
const PAREN_WINDOW = 2000;
const LINE_TERMINATOR = /[\r\n\v\f\u0085\u2028\u2029]/;

/**
 * An enumerator inside a parenthesis ("(three groups: a) controls, b) Koch, 2020; Lee, 2016)",
 * "((a) Koch, 2001; (b) Lee, 2003)", "i)", "1)"), after its opening "(", a list separator or "and". Its ")"
 * closed the parenthesis in both readers, which then read no member after it (d-71dbbb); the mask
 * blanks the enumerator, so the members read as one list. Only where an earlier "(" is still open,
 * a later ")" still closes it, and that parenthesis holds two enumerators or more, as a list does:
 * "(as in (Smith, 2001, 12) and more)" keeps the bracket after its locator (consult 2026-12-06).
 */
// Each look-behind below sits behind a look-ahead for its token's first character: tried at every
// position, a look-behind over "[ \t]*" or "\s*" rescanned a whole run of spaces from each space in
// it (400 pages with blank lines of spaces took 2.3 s against 0.5 s in 0.7.94). Same matches.
const ENUMERATOR = /(?=[(a-z\d])(?<=(?:[(:;,&]|\band|\bor)[ \t]*)(?:\((?:[a-z]|[ivx]{2,4}|\d{1,2})\)|(?:[a-z]|[ivx]{2,4}|\d{1,2})\))(?=[ \t])/g;

const ENUMERATOR_AT = /^\((?:[a-z]|[ivx]{2,4}|\d{1,2})\)(?=[ \t])/;
const ENUMERATOR_CLOSE_END = /(?:[(:;,&]|\band|\bor)[ \t]*(?:[a-z]|[ivx]{2,4}|\d{1,2})\)$/;
const PARAGRAPH_SEPARATOR = String.fromCharCode(0x2029);

/** Whether the ")" at `i` is an enumerator's: one to four characters after "(", a list separator
 *  or "and", and a space after it. "(n = 5)" is a closing bracket. */
function isEnumeratorClose(s: string, i: number): boolean {
  return /[ \t]/.test(s[i + 1] ?? '') && ENUMERATOR_CLOSE_END.test(s.slice(Math.max(0, i - 10), i + 1));
}

/** Whether the "(" at `i` may open an enumerator "(b)": "(", a list separator or "and" before it.
 *  In "(a) controls, b) ..." the "(" is the parenthesis itself. */
function enumeratorOpens(s: string, i: number): boolean {
  return /(?:[(:;,&]|\band|\bor)[ \t]*$/.test(s.slice(Math.max(0, i - 8), i));
}

/** The ")" after `from` that closes the parenthesis open there, before a paragraph break, or -1;
 *  an enumerator closes nothing. */
function closerAfter(s: string, from: number): number {
  let depth = 0;
  let line = -1;
  for (let i = from; i < s.length && i - from <= PAREN_WINDOW; i++) {
    const ch = s[i];
    if (LINE_TERMINATOR.test(ch)) {
      if (ch === PARAGRAPH_SEPARATOR || (line >= 0 && isParagraphBreak(s.slice(line, i + 1)))) return -1;
      if (!(ch === '\n' && s[i - 1] === '\r')) line = i;
    } else if (ch === '(') {
      const own = enumeratorOpens(s, i) ? ENUMERATOR_AT.exec(s.slice(i, i + 8)) : null;
      if (own) i += own[0].length - 1;
      else depth++;
    } else if (ch === ')') {
      if (isEnumeratorClose(s, i)) continue;
      if (depth === 0) return i;
      depth--;
    }
  }
  return -1;
}

/** Blank an enumerator inside a parenthesis that holds a list of them. */
function blankEnumerator(m: string, at: number, s: string): string {
  const open = openerBefore(s, at);
  const close = open < 0 ? -1 : closerAfter(s, at + m.length);
  if (close < 0) return m;
  return (s.slice(open, close).match(ENUMERATOR)?.length ?? 0) >= 2 ? blank(m) : m;
}

const YEAR_AT = new RegExp(String.raw`^(?<![\d\p{L}])${YEAR}(?![\d\p{L}])`, 'u');

/**
 * True when another citation year follows `from` before the enclosing parenthesis closes, outside
 * any square brackets, and that parenthesis does close in the same paragraph. Only then does a
 * bracketed citation have members after it to lose; a lone bracket keeps reading as its own
 * parenthesis ("(unintentional [Riegl, 1903/1996])", "(e.g., Scale [Lipkus et al., 2001])"), as
 * before 0.7.94. A stray "(" that never closes is no list ("As noted ( see [Koch, 2020], Lee,
 * 2016 and more": the readers disagreed, d-49918d).
 */
function citationYearFollows(s: string, from: number): boolean {
  let depth = 0;
  let bracket = 0;
  let year = false;
  let line = -1;
  for (let i = from; i < s.length && i - from <= PAREN_WINDOW; i++) {
    const ch = s[i];
    if (LINE_TERMINATOR.test(ch)) {
      if (ch === '\u2029' || (line >= 0 && isParagraphBreak(s.slice(line, i + 1)))) return false;
      if (!(ch === '\n' && s[i - 1] === '\r')) line = i;
    } else if (ch === '[') bracket++;
    else if (ch === ']') bracket = Math.max(0, bracket - 1);
    else if (ch === '(') depth++;
    else if (ch === ')') {
      if (depth === 0) return year;
      depth--;
    } else if (!year && bracket === 0 && /\d/.test(ch) && !/[\d\p{L}]/u.test(s[i - 1] ?? '') && YEAR_AT.test(s.slice(i, i + 6))) year = true;
  }
  return false;
}

/** A bracketed citation becomes one more list member only inside an open parenthesis that has
 *  another citation after it. A comma right after the bracket is blanked in that form, so the next
 *  member does not open with it ("(see [Koch, 2020], Lee, 2016)" kept only Koch). */
const asListMember = (s: string, at: number, len: number): boolean =>
  insideOpenParen(s, at) && citationYearFollows(s, at + len);

/** Line and space characters JavaScript's `\s` does not match, one for one: NEL (U+0085) is a
 *  line terminator, a zero-width space or joiner is a space. Length-preserving. */
export function foldInvisibleWhitespace(text: string): string {
  return /[\u0085\u200b-\u200d\u2060]/.test(text) ? text.replace(/\u0085/g, '\n').replace(/[\u200b-\u200d\u2060]/g, ' ') : text;
}

/** A footnote number glued between a word or a sentence's end and the name that follows it
 *  ("shown previously.12Smith et al. (2020)", "cited3Lee and Kim (2001)"): blanked, so the name
 *  opens a word again. Only before a capitalised word that a space or a comma ends, and only
 *  after a lowercase letter or a sentence's closing punctuation, so "CO2", "COVID-19", "Figure
 *  2A" and a catalogue's index after a space or comma ("Sources: 3Aguinis and Vandenberg (2014),
 *  7Aram ...") keep their digits. Length-preserving (d-aa0e94). */
const GLUED_NOTE_DIGITS = /(?<=[\p{Ll}.:!?)\]"”’])\d{1,3}(?=\p{Lu}[\p{Ll}'’-]+(?:[^\S\r\n]|,))/gu;
/** The same number opening a footnote at a line's start ("5Gornick, Munzi et al. (2009) noted that
 *  …"): only when a sentence goes on after the citation's year, so a catalogue's index at a line
 *  start ("3Aguinis and Vandenberg (2014), 7Aram …") keeps its digits (0.7.96). */
const GLUED_NOTE_DIGITS_AT_LINE_START =
  /(?<=(?:^|\n)[^\S\r\n]*)\d{1,3}(?=\p{Lu}[\p{Ll}'’-]+[^()\n]{0,80}?\((?:1[89]|20)\d{2}[a-z]?\)[^\S\r\n]+(?!(?:and|or)\b)\p{Ll}{2,}\s+\p{Ll}{2,})/gu;

/** "et al." glued to its surname with no space ("Schwartzetal.,1997"), after a surname of two or
 *  more letters and only with its full stop, so a surname such as "Vetal" stays a name (d-98f418). */
export const GLUED_ET_AL = String.raw`(?<=[a-z]{2})etal\.`;

/**
 * A reprint year "original/republished" ("(Riegl, 1903/1996)", "Freud (1900/1953)"): read as the
 * republished year, the year its reference is listed under ("Riegl, A. (1996). ... (Original work
 * published 1903)"), with the original blanked before it. Length-preserving: "1903/1996" becomes
 * five spaces and "1996", so a locator or a closing bracket still follows the year directly; right
 * after "(" it becomes "1996" and five spaces, where a narrative year must open its parenthesis. Before 0.7.95 the APA reader keyed the original year, which matches no
 * reference, alone, and read neither year as a ';' member; the Harvard reader read none (d-98f418).
 */
const REPRINT_YEAR = /(?<=[(,;\s])((?:1[5-9]|20)\d{2})\/((?:1[89]|20)\d{2}[a-z]?)(?=\s*(?:[,;)\]]|$))/g;
const reprintYear = (_m: string, y1: string, y2: string, at: number, str: string): string =>
  str[at - 1] === '(' ? y2 + ' '.repeat(y1.length + 1) : ' '.repeat(y1.length + 1) + y2;

/** One member of a citation list: surnames ("Lee", "Lee and Kim", "Lee, Kim, & Park", "Lee et
 *  al."), then the year with or without a comma. */
const LOST_OPEN_MEMBER = String.raw`\p{Lu}[\p{L}'’-]+(?:(?:,[^\S\n]*|[^\S\n]+(?:and|&)[^\S\n]+|,[^\S\n]*(?:and|&)[^\S\n]+)\p{Lu}[\p{L}'’-]+)*(?:[^\S\n]+et[^\S\n]+al\.?)?,?[^\S\n]*(?:19|20)\d{2}[a-z]?`;
/**
 * A citation list whose opening "(" the text extraction lost ("as was shown Lee, 2020) and",
 * "shown Lee, 2020; Smith et al., 2019)"): a ")" that nothing opened in the paragraph, right after
 * a year, with one or more members before it after a space. Before 0.7.95 only an "et al." member
 * was read, as a narrative citation; "Lee, 2020" and "Lee and Kim, 2010" were lost in both readers
 * (d-b0bc17). The space before the first member becomes "(" in the mask (length-preserving).
 */
const LOST_OPEN_LIST = new RegExp(String.raw`(?<=[\p{L}\d,.:;])[ \t](${LOST_OPEN_MEMBER}(?:;\s*${LOST_OPEN_MEMBER})*)\)`, 'gu');
function restoreLostOpen(text: string): string {
  if (!text.includes(')')) return text;
  return text.replace(LOST_OPEN_LIST, (m: string, list: string, at: number, s: string) =>
    insideOpenParen(s, at) || unclosedOpenBefore(s, at) ? m : `(${list})`);
}

/**
 * Whether a "(" within PAREN_WINDOW characters before `at` is still open there. Stricter than
 * insideOpenParen, for the restore only: it does not stop at a paragraph break (a blank line of
 * spaces or a zero-width space can sit inside a real parenthesis) and an enumerator's ")" ("a)",
 * "b)") closes nothing. A "(" is restored only where no earlier one may be the opener.
 */
function unclosedOpenBefore(s: string, at: number): boolean {
  return openerBefore(s, at) >= 0;
}

/** The "(" before `at` still open there, within PAREN_WINDOW characters, or -1 (see unclosedOpenBefore).
 *  Was 600, shorter than the scan that read the list: past it a list continued after a page of body text
 *  had a "(" restored inside it, which cut off a member (corpus diff 2026-12-06). */
function openerBefore(s: string, at: number): number {
  let depth = 0;
  for (let i = at - 1; i >= Math.max(0, at - PAREN_WINDOW); i--) {
    const ch = s[i];
    if (ch === ')') {
      if (isEnumeratorClose(s, i)) {
        if (s[i - 2] === '(' && enumeratorOpens(s, i - 2)) i -= 2;
        continue;
      }
      depth++;
    } else if (ch === '(') {
      if (depth === 0) return i;
      depth--;
    }
  }
  return -1;
}

/** A citation the restored "(" opened starts at its first name, not at the space the mask wrote
 *  the "(" over: its raw is "Lee, 2020)", as written. */
export function trimRestoredOpen(c: { raw: string; position: { start: number; end: number } }): void {
  const lead = c.raw.match(/^[ \t]+/)?.[0].length ?? 0;
  if (lead) {
    c.raw = c.raw.slice(lead);
    c.position.start += lead;
  }
}

/** A space or one line break between "(" and a year ("Roese and Hur (\n1997)", "(  2001)"): the
 *  "(" moves next to the year, length-preserving. Both readers read the year right after its "(",
 *  so before 0.7.95 none read it, also in 0.7.94 (corpus diff 2026-12-06). */
const SPACE_AFTER_OPEN_BEFORE_YEAR = /\((?=[ \t\r\n])([ \t]*(?:\r\n|\r|\n)?[ \t]*)(?=(?:1[89]|20)\d{2}[a-z]?\s*[),;])/g;

export function maskCitationShapes(input: string): string {
  const folded = foldInvisibleWhitespace(input);
  const glued = /\d\p{Lu}/u.test(folded) ? folded.replace(GLUED_NOTE_DIGITS, blank).replace(GLUED_NOTE_DIGITS_AT_LINE_START, blank) : folded;
  const reprinted = glued.includes('/') ? glued.replace(REPRINT_YEAR, reprintYear) : glued;
  const restored = restoreLostOpen(reprinted);
  const text = restored.includes('(') ? restored.replace(SPACE_AFTER_OPEN_BEFORE_YEAR, '$1(') : restored;
  if (!/et\s*al|\(|\[/.test(text)) return text;
  // A text that cites by bracketed numbers ("Study [2]") keeps a bracketed year after a word as
  // it is: there "Model [2015]" is no author-year citation.
  const numbered = NUMBERED_BRACKET.test(text);
  return (text.includes(')') ? text.replace(ENUMERATOR, blankEnumerator) : text)
    .replace(YEAR_RANGE_IN_CITATION, maskYearRange)
    .replace(INITIAL_BEFORE_ET_AL, (_m, ws: string, ini: string) => ws + blank(ini))
    .replace(DOUBLED_AL_PERIOD, '$1 ')
    .replace(NESTED_ABBREVIATION, blank)
    .replace(BRACKETED_CITATION, (m: string, inner: string, comma: string, at: number, s: string) =>
      asListMember(s, at, m.length) ? `;${inner};${blank(comma)}` : `(${inner})${comma}`)
    .replace(BRACKETED_YEAR_AFTER_ET_AL, (m: string, y: string, comma: string, at: number, s: string) =>
      asListMember(s, at, m.length) ? `,${y};${blank(comma)}` : `(${y})${comma}`)
    .replace(BRACKETED_YEAR_AFTER_WORD, (m: string, y: string, comma: string, at: number, s: string) =>
      numbered ? m : asListMember(s, at, m.length) ? `,${y};${blank(comma)}` : `(${y})${comma}`);
}

/** The end of a citation moved over characters the mask blanked right after it, so its raw is
 *  the whole member as written ("Okonkwo et al., 2019-2020", not "…, 2019"). */
export function maskedTailEnd(masked: string, raw: string, end: number, start = -1): number {
  let e = end;
  while (e < masked.length && masked[e] === ' ' && raw[e] !== ' ' && raw[e] !== '\n') e++;
  // A list member whose bracketed year the mask rewrote ("(see Lee [2016], Kim, 2018)"): its raw
  // closes the bracket it opened ("Lee [2016]", not "Lee [2016").
  if (start >= 0 && raw[e] === ']' && masked[e] !== ']') {
    const r = raw.slice(start, e);
    if ((r.match(/\[/g) ?? []).length > (r.match(/\]/g) ?? []).length) e++;
  }
  return e;
}

/**
 * True when `t` crosses a paragraph: a paragraph separator (U+2029), or a blank line: a line
 * terminator (CRLF, LF, CR, VT, FF, NEL, U+2028), then only non-terminator whitespace, then another
 * terminator (a line of spaces, tabs, no-break spaces or zero-width spaces is blank; a line
 * holding a comma is not).
 */
export function isParagraphBreak(t: string): boolean {
  return t.includes('\u2029') || /(?:\r\n|\r(?!\n)|[\n\v\f\u0085\u2028])(?:[^\S\r\n\v\f\u0085\u2028]|[\u200b-\u200d\u2060])*(?:\r\n|\r(?!\n)|[\n\v\f\u0085\u2028])/.test(t);
}

/**
 * Every member of one year list ("Ross (1999, 2001)", "(Lee, 2001, 2003)") gets the list as
 * written for its `raw`; positions stay per member. A member's own slice is "Ross (1999" or a
 * bare "2001", which a caller shows to a reader as the citation ("Citation \"2001\" has no
 * matching reference"). Members are one list when they share their authors, only a comma
 * separates them, and each later member is its year alone (no capital letter). A narrative list
 * takes its closing parenthesis. With `normalized`, that field becomes the list too (the Harvard
 * reader's `normalized` is its raw with spaces collapsed; the APA reader already writes the list).
 */
export function yearListRaw(
  citations: Array<{ raw: string; normalized?: string; position: { start: number; end: number }; authors?: Array<{ normalized: string; isEtAl?: boolean }> }>,
  rawText: string,
  opts: { normalized?: boolean } = {},
): void {
  const key = (c: (typeof citations)[number]) => (c.authors ?? []).map((a) => `${a.normalized}${a.isEtAl ? '+' : ''}`).join('|');
  const sorted = [...citations].sort((a, b) => a.position.start - b.position.start);
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (
      j + 1 < sorted.length &&
      key(sorted[i]) !== '' && key(sorted[j + 1]) === key(sorted[i]) &&
      sorted[j + 1].position.start >= sorted[j].position.end &&
      // A reprint member's original year lies in the gap ("Freud (1900/1953, 1915/1957)", d-98f418).
      /^\s*,\s*(?:(?:1[5-9]|20)\d{2}\/)?$/.test(foldInvisibleWhitespace(rawText.slice(sorted[j].position.end, sorted[j + 1].position.start))) &&
      !isParagraphBreak(rawText.slice(sorted[j].position.end, sorted[j + 1].position.start)) &&
      !/\p{Lu}/u.test(rawText.slice(sorted[j + 1].position.start, sorted[j + 1].position.end))
    ) j++;
    if (j > i) {
      const start = sorted[i].position.start;
      let end = sorted[j].position.end;
      const span = rawText.slice(start, end);
      // An open parenthesis takes its closing one, over a locator ("Lee (2001, 2003, p. 5)") or a
      // bracketed note, within 80 characters, no blank line on the way. A ';' ends the list: the
      // member after it is a citation of its own ("Lee (2001, 2003; Kim 2005)").
      if ((span.match(/\(/g) ?? []).length > (span.match(/\)/g) ?? []).length) {
        const close = new RegExp(String.raw`^(?:\s*[,:]${NOTE}+)?(?:\s*\[[^\[\]]{1,80}\])?\s*\)`).exec(rawText.slice(end, end + 181));
        if (close && !isParagraphBreak(close[0])) end += close[0].length;
      }
      const raw = rawText.slice(start, end);
      for (let k = i; k <= j; k++) {
        sorted[k].raw = raw;
        if (opts.normalized) sorted[k].normalized = raw.replace(/\s+/g, ' ').trim();
      }
    }
    i = j + 1;
  }
}

/** Places where an author list may begin after prose: after a lowercase word, a sentence end, a
 *  comma or a colon, before a capitalised word or a lowercase surname particle. A sentence end
 *  is one when a footnote or a page end sits inside a list: "(Dolls, Doerrenberg," then a footnote
 *  ending "this paper." and a page break before "Peichl & Stichnoth, 2018; ...)" lost the member. */
const CUT_POINT =
  /(?:\p{Ll}+(?:(?<!(?:^|\P{L})(?:vs|v|resp|al|ed|eds|trans|transl|repr|orig|ibid|op|cit|loc)(?=\.))[.!?])?|[,:])\s+(?=\p{Lu}|(?:van|von|de|der|den|del|della|di|da|du|dos|das|ten|ter)\s)/gu;
// An abbreviation that stands between two names or after an author ("Smith vs. Jones, 2001",
// "Smith resp. Jones", "Smith et al. Jones", "Smith ed. Jones") ends no sentence: read as one, the
// name before it was cut off and the citation keyed on the name after (consult 2026-12-06). One that
// introduces the author after it ("cf. Smith, 2005", "esp. Smith") is a cut point, as before.

/**
 * The offset in `s` of the first cut point after which `isCitation` accepts the rest, or -1.
 * Callers try it only when `s` itself does not read as a citation.
 */
export function proseLeadInCut(s: string, isCitation: (rest: string) => boolean): number {
  CUT_POINT.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = CUT_POINT.exec(s)) !== null) {
    const at = m.index + m[0].length;
    if (at >= s.length) break;
    if (isCitation(s.slice(at))) return at;
  }
  return -1;
}

const INITIALS_AFTER = new RegExp(String.raw`^\s+(${PRINTED_INITIALS})(?=\s+et\s*al\b)`, 'u');
const INITIALS_BEFORE = new RegExp(String.raw`(?:^|[\s(;,])(${PRINTED_INITIALS}\s*)$`, 'u');

/** What no sentence or phrase ends with before a lone letter: after it, "C." is a name's initial. Lowercase "but", "that" or "if" are not here ("not vitamin C but D."). */
const LEADS_TO_NAME = /(?:^|[\s(\[;])(?:By|[Ss]ee|But|While|Whereas|When|Although|Though|Because|As|In|For|With|From|After|Before|Since|Following|Like|Unlike|Per|And|Yet|If|Where|Also|Compare|Contra|Contrast)$/;
/** "by" leads to a name only after what a person does; a cause or an order does not ("mediated by D.", "followed by B."). */
const AUTHORED_BY = /(?:^|\s)(?:shown|reported|found|described|proposed|suggested|developed|introduced|demonstrated|argued|noted|observed|presented|published|conducted|written|studied|reviewed|confirmed|stud(?:y|ies)|work|papers?|articles?|reviews?|research|analys[ie]s|meta-analys[ie]s|reports?|books?|chapters?|experiments?|findings?|results|those|that|proposal)(?:\s+(?:before|previously|earlier|first|originally|recently|later|also|both))?\s+by$/;
/** A comma after one of these opens a sentence; after another word the letter can be a place's ("Cambridge, U.K."). */
const INTRODUCES = /(?:^|\s)(?:However|Moreover|Furthermore|Additionally|Similarly|Likewise|Conversely|Accordingly|Indeed|Nevertheless|Nonetheless|Instead|Thus|Hence|Specifically|Notably|Recently|Previously|Earlier|Later|Subsequently|First|Second|Third|Next|Then|Finally|(?:For|In|By)\s(?:example|instance|contrast|addition|comparison)),$/;
/** Abbreviations that take a letter after them: "App. A.", "Fig. B.", "A vs. B." */
const LABEL_ABBREVIATION = /(?:^|[\s(])(?:e\.g|i\.e|resp|cf|etc|incl|viz|approx|app|figs?|tabs?|sect?|expt?|suppl?|vit|hep|gr|pt|vol|no|eq|ch|vs|v|cat|sub|spp?|var|mt|st)\.$/i;

/** The capitalised word before a letter, on its line or at the end of the line above; no blank line between ("General Discussion\n\nC. Smith"). */
const WORD_BEFORE = /(?:^|[^\p{L}\p{M}\u2010\u2011-])(\p{Lu}[\p{L}\p{M}'\u2019]*\p{Ll}[\p{M}'\u2019]*(?:[-\u2010\u2011]\p{Lu}[\p{L}\p{M}'\u2019]*\p{Ll}[\p{M}'\u2019]*)*)(?=\s)[^\S\n]*(?:\n[^\S\n]*)?$/u;
/** Capitalised words before a name that no list of sentence openers holds. */
const NO_GIVEN_NAME = /^(?:Contra|Versus|Yesterday|General|Discussion|Results?|Methods?|Introduction|Conclusions?|Background|Abstract|Findings|Limitations|Summary|Overview)$/;
/** The word before the initials when it can be a given name: "Tanya L. Smith" is T. L. Smith, no "L. Smith". */
function givenNameBefore(before: string): string | undefined {
  const word = WORD_BEFORE.exec(before)?.[1];
  return !word || isLeadWord(word) || LEADS_TO_NAME.test(word) || NO_GIVEN_NAME.test(word) ? undefined : word;
}
/** A name and "and" before the initials: the last name of a longer list ("Jones, Price, & C. Smith, 2015"), not the
 *  entry's first author. After a year, ")" or ";" the "and" joins another citation ("(Doe, 2019; and C. Smith, 2020)"). */
const LIST_BEFORE = /(?:^|[^\p{L}\p{M}\p{N}])\p{Lu}[\p{L}\p{M}.'\u2019\u2010\u2011-]*,?\s+(?:&|and)\s*$/u;

/**
 * True when the initials that follow `before` can only belong to the name after them. A letter
 * with a full stop is as often the end of the sentence or phrase before ("vitamin D.", "hepatitis
 * B.", "Appendix A.", "in the U.S."), and the words alone do not tell "a dose of D. Smith (2020)"
 * from "the work of D. Smith (2020)". So only a place where no sentence can end counts: inside the
 * citation's own parenthesis, at the start of a text, paragraph or sentence, and after a word that
 * leads to a name ("by"). Anywhere else the answer is no, and the initials only rank references.
 */
function initialsAreClear(before: string, initials: string, inParenthesis: boolean): boolean {
  if (LIST_BEFORE.test(before)) return false;
  if (/^\p{Lu}\.[-\u2010\u2011]\p{Lu}\.\s*$/u.test(initials)) return true; // "J.-P." ends no sentence
  if (inParenthesis && before.lastIndexOf('(') > before.lastIndexOf(')')) return true;
  if (/(?:^|\n[^\S\n]*\n)\s*$/.test(before)) return true;
  const text = before.trimEnd();
  if (/[!?([][\u201D\u2019"']?$/.test(text)) return true;
  if (/\.[)\]\u201D\u2019"']?$/.test(text)) return !LABEL_ABBREVIATION.test(text);
  if (text.endsWith(',')) return INTRODUCES.test(text);
  return LEADS_TO_NAME.test(text) || AUTHORED_BY.test(text);
}

/**
 * Sets `initials` on each cited person from the caller's text: written after the surname and before
 * "et al." ("Wang C. et al.") or before the surname ("C. Wang", "M. D. Lee", "J.-P. Lee", "B. Jones
 * & C. Smith"). Each is read at that author's own place, so a namesake cited just before ("(A. Li,
 * 2019; C. Li, 2020)") neither lends nor hides one.
 */
export function readInitials(text: string, citation: Pick<DetectedCitation, 'authors' | 'position' | 'citationStyle'>): void {
  const { start, end } = citation.position;
  let from = start;
  for (const author of citation.authors ?? []) {
    if (author.isEtAl || author.isOrganization || !author.raw) continue;
    const at = text.indexOf(author.raw, from);
    if (at < 0 || at >= end) continue;
    const next = at + author.raw.length;
    const after = INITIALS_AFTER.exec(text.slice(next, end));
    // the first author's initials can stand before the citation's own start; a later one's cannot
    const lead = text.slice(from === start ? Math.max(0, at - 200) : from, at);
    const before = after ? null : INITIALS_BEFORE.exec(lead);
    const found = after ?? before;
    if (found) {
      author.initials = found[1].replace(/\s+/g, '');
      const ahead = before ? lead.slice(0, lead.length - before[1].length) : '';
      const givenName = before ? givenNameBefore(ahead) : undefined;
      if (givenName) author.givenName = givenName;
      if (before && (givenName || (from === start && !initialsAreClear(ahead, before[1], citation.citationStyle === 'parenthetical')))) {
        author.initialsUncertain = true;
      }
    }
    from = next;
  }
}

/** Lowercase words an organisation name holds ("Centers for Disease Control and Prevention"). */
const ORG_CONNECTOR = /^(?:of|for|and|the|on|in|at|to|de|des|du|la|le|van|von|der|den|y|e|et|al)$/;

/** A capitalised particle that a lowercase surname can follow ("De keersmaecker"). */
const CAPITAL_PARTICLE = /^(?:De|Van|Von|Der|Den|Del|Della|Di|Da|Du|Le|La|Ten|Ter)$/;

/**
 * True when the text before a cut holds a prose word, not only names and connectors. A lowercase
 * token is a name, not prose, when it carries a capital ("vanderMolen", "de-Wit"), follows a
 * capitalised particle ("De keersmaecker"), or stands alone between commas after a capitalised
 * name ("Gaertner, luzzini, Witt": a name whose capital was lost). 0.7.94 corpus diff: these
 * four shapes dropped a whole list member.
 */
export function hasProseWord(prefix: string): boolean {
  // A count or statistic ("n = 40,", "p < .05,") is no name either (0.7.95: the Harvard reader
  // lost "(n = 40, Lee 2001)").
  if (/[\d=<>%]/.test(prefix)) return true;
  const segments = prefix.split(',').map((s) => s.trim()).filter(Boolean);
  for (let i = 0; i < segments.length; i++) {
    const words = segments[i].split(/\s+/);
    for (let j = 0; j < words.length; j++) {
      const w = words[j].replace(/^[^\p{L}]+|[^\p{L}-]+$/gu, '');
      if (!/^\p{Ll}[\p{Ll}-]+/u.test(w) || ORG_CONNECTOR.test(w)) continue;
      if (/\p{Lu}/u.test(w)) continue;
      if (j > 0 && CAPITAL_PARTICLE.test(words[j - 1])) continue;
      if (words.length === 1 && i > 0 && /^\p{Lu}/u.test(segments[i - 1])) continue;
      return true;
    }
  }
  return false;
}

const BARE_ET_AL = new RegExp(
  String.raw`(?<![\p{L}\-'’])(\p{Lu}[\p{Ll}'’]+(?:-\p{Lu}?[\p{Ll}'’]+)*)\s+et\s*al\.?,\s*(${YEAR})(?![\d\p{L}])`,
  'gu',
);

/** "Pirtle et al., 2019" in running text with no parenthesis around it. */
export function bareEtAlCitations(text: string): Array<{ start: number; end: number; surname: string; year: string }> {
  const out: Array<{ start: number; end: number; surname: string; year: string }> = [];
  BARE_ET_AL.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = BARE_ET_AL.exec(text)) !== null) {
    out.push({ start: m.index, end: m.index + m[0].length, surname: m[1], year: m[2] });
  }
  return out;
}

// Sentence-initial connectors and adverbs. The 2026-05-26 cycle-1 spot check
// audit surfaced four distinct hallucinations of this class across three
// reference papers — citelink parsed sentence-initial "Also,", "Furthermore,",
// "Therefore,", "Recently," as first author when followed by a real
// narrative citation ("Also, Werth and Strack (2003)" matched
// multiAuthorAndNarrative with first author = "Also"). Filtering the captured
// first author against this set drops the spurious detection AND lets
// downstream patterns (twoAuthorNarrative, etAlNarrative) pick up the real
// citation that follows. Conservative blocklist — only words that (a) appear
// at sentence-start in academic prose AND (b) are not credible surnames in
// the reference-list context. Matched case-insensitively, trailing period
// tolerated.
export const SENTENCE_CONNECTORS = new Set([
  // additive
  'also', 'additionally', 'furthermore', 'moreover', 'besides', 'likewise', 'similarly',
  // adversative
  'however', 'nevertheless', 'nonetheless', 'conversely', 'instead', 'otherwise', 'yet', 'still',
  // causal
  'therefore', 'thus', 'hence', 'consequently', 'accordingly',
  // temporal / sequential
  'recently', 'previously', 'currently', 'subsequently', 'finally', 'initially',
  'originally', 'eventually', 'meanwhile', 'first', 'second', 'third', 'lastly',
  'then', 'later', 'today', 'here',
  // emphasis
  'importantly', 'notably', 'interestingly', 'specifically', 'indeed', 'clearly',
  'obviously', 'certainly', 'particularly', 'especially', 'crucially', 'critically',
  // generalising
  'overall', 'generally', 'typically', 'usually', 'often',
  // alternative
  'alternatively',
]);

/** Connectors that are also surnames: right before "et al." or "and Name" with no comma, and
 *  after "and", they are the author ("Overall et al. (2003)", "Overall and Fletcher (2003)",
 *  "Smith and Then (2001)"). 0.7.94; Then, Yet, Later and Here added in 0.7.95 (d-2dcc18). */
const SURNAME_CONNECTORS = new Set(['overall', 'still', 'then', 'yet', 'later', 'here']);
export function isSurnameConnector(str: string): boolean {
  return SURNAME_CONNECTORS.has(str.trim().toLowerCase());
}

/** True if the captured "first author" is actually a sentence-initial connector. */
export function isSentenceConnector(str: string): boolean {
  return SENTENCE_CONNECTORS.has(str.trim().toLowerCase().replace(/\.$/, ''));
}

/** Capitalised words that lead into a citation inside its parenthesis and are no part of a name
 *  ("(Recent Smith 2020)", "(Classic Lee, 2001)"). */
const LEAD_WORDS = new Set([
  'recent', 'early', 'earlier', 'previous', 'prior', 'classic', 'seminal', 'original', 'current',
  'other', 'similar', 'related', 'some', 'many', 'several', 'see', 'cf', 'eg', 'ie', 'but',
  'and', 'or', 'as', 'for', 'in', 'on', 'by', 'of', 'to', 'at', 'from', 'with', 'via', 'per',
  'the', 'this', 'that', 'these', 'those', 'their', 'our', 'its', 'figure', 'fig', 'table',
  'section', 'chapter', 'study', 'studies', 'experiment', 'review', 'reviews', 'meta', 'data',
  'reviewed', 'adapted', 'modified', 'reprinted', 'translated', 'cited', 'quoted', 'published',
  // 0.7.95 consult: prose before a name in a parenthesis, read into a two-word surname
  // ("(Compare Lee, 2001)", "(Source Lee 2001)"); no word here is a common surname ("Box" is).
  'compare', 'contrast', 'source', 'sources', 'note', 'notes', 'following', 'using', 'appendix',
  'panel', 'supplementary', 'supporting', 'based', 'described', 'discussed', 'reported',
  'summarized', 'summarised', 'updated', 'latest', 'unpublished', 'forthcoming', 'additional',
]);

const MONTH_WORD = new RegExp(String.raw`^(?:${MONTH_NAMES})$`);

/** Function words that never open a name list ("In, Smith and Lee (2001)"): the subset of the
 *  lead words that is no surname, so dropping one before a comma-list cannot lose an author. */
const FUNCTION_LEAD_WORDS = new Set([
  'see', 'cf', 'eg', 'ie', 'but', 'and', 'or', 'as', 'for', 'in', 'on', 'by', 'of', 'at',
  'from', 'with', 'via', 'per', 'the', 'this', 'that', 'these', 'those', 'their', 'our', 'its',
]);

/** True when `w` is a function word that leads into a name list, never a name. */
export function isFunctionLeadWord(w: string): boolean {
  return FUNCTION_LEAD_WORDS.has(w.trim().toLowerCase().replace(/\.$/, ''));
}

/**
 * The function word at the head of a narrative name list, at `at` in `text`, as prose. The
 * capitalised surname See opening a comma list is an author: "See, Petty, and Fabrigar (2008)"
 * (corpus diff 2026-12-06: 0.7.95 dropped See; the parenthesis path keeps it, d-23524a).
 */
export function isListLeadFunctionWord(text: string, at: number, w: string): boolean {
  if (!isFunctionLeadWord(w)) return false;
  return !(w.trim() === 'See' && /^See\s*,\s*\p{Lu}[\p{L}'’-]+\s*,/u.test(text.slice(at, at + 60)));
}

/** True when `w` is a lead-in word, not a name. */
export function isLeadWord(w: string): boolean {
  const l = w.toLowerCase().replace(/\.$/, '');
  return LEAD_WORDS.has(l) || SENTENCE_CONNECTORS.has(l);
}

/**
 * A first "author" of two or more words that names a group or a construct, not a person: a plural
 * people noun ("Southern Italians", "Asian Americans") or a term with a lowercase hyphen part or an
 * "-ism" noun ("Left-wing Authoritarianism"). Inside a parenthesis it is the example a citation
 * illustrates: "(e.g., Southern Italians, Latrofa et al., 2009)" cites Latrofa (corpus diff
 * 2026-12-06). A two-word surname ("Dores Cruz, Thielmann et al.") is none of these.
 */
export function isProseHeadName(name: string): boolean {
  const words = name.trim().split(/\s+/);
  if (words.length < 2) return false;
  const last = words[words.length - 1];
  return /\p{Ll}(?:ians|eans|cans|isms?)$/u.test(last) || words.some((w) => /^\p{Lu}\p{Ll}*-\p{Ll}/u.test(w));
}

/**
 * The first author of a parenthetical member read as a two-word surname, the same way in both
 * readers (d-a9a9c5, d-6d2d13). Two capitalised words before the year with no comma or "and"
 * between them are one surname ("(Levy Karin et al. 2020)": levy karin, not karin), unless the
 * first is a lead-in word ("(Recent Smith 2020)": smith). `start` is the citation's start in
 * `text`, `first` its first author as written; `alone` that it is the member's only author, the
 * one case where a line break may fall inside the name. Returns the new start and name, or null.
 */
export function twoWordSurname(text: string, start: number, first: string, alone = false): { start: number; name: string } | null {
  const words = first.trim().split(/\s+/);
  // A lead word read into the name: drop it ("Recent Smith" -> "Smith").
  if (words.length === 2 && /^\p{Lu}\p{Ll}/u.test(words[0]) && (isLeadWord(words[0]) || MONTH_WORD.test(words[0]))) {
    const at = text.indexOf(words[1], start);
    return { start: text.slice(start, at).trimStart().startsWith('(') ? start : at, name: words[1] };
  }
  if (words.length !== 1 || !text.startsWith(first, start)) return null;
  // A capitalised word right before the name, after the parenthesis or a ';': its head. One line
  // break may fall before the head or inside the name, as in PDF text ("(European\nUnion, 2009",
  // "2005;\r\nSchmid Mast, 2002"; corpus diff 2026-12-06: the APA reader kept only "Union"). A
  // blank line may not: "Blakeslee\n\nShapiro, Lu et al." is two names a page break brought together.
  const before = /(?:^|[(;])(?:[^\S\r\n]*(?:see|cf\.|e\.g\.,?|i\.e\.,?|also|and|but))*[^\S\r\n]*(?:\r?\n[^\S\r\n]*)?(\p{Lu}\p{Ll}[\p{L}'’-]*)(?:[^\S\r\n]+|[^\S\r\n]*\r?\n[^\S\r\n]*)$/u.exec(text.slice(Math.max(0, start - 40), start));
  if (!before || isLeadWord(before[1]) || MONTH_WORD.test(before[1])) return null;
  if (!alone && before[0].includes('\n')) return null;
  return { start: start - before[0].length + before[0].lastIndexOf(before[1]), name: `${before[1]} ${first}` };
}
