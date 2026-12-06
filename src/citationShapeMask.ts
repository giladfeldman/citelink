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

const YEAR = String.raw`(?:1[89]|20)\d{2}[a-z]?`;

const blank = (s: string): string => s.replace(/[^\r\n]/g, ' ');

const LINE_END = String.raw`(?:\r\n|[\r\n\v\f\u0085\u2028])`;
/**
 * One character of a note after a narrative citation's year ("Lee (2001, p. 5)", "(2001,
 * Experiment 3)"): never a parenthesis, bracket or ';', never the start of a blank line or of a
 * new sentence. A note that ran on over those took the next paragraph or "(see x" into the
 * citation (release review 2026-12-05, d-a48063, d-e6aade).
 */
export const NOTE = String.raw`(?:(?!\s*${LINE_END}[^\S\r\n]*${LINE_END})(?!(?<!\b(?:pp?|cf|vol|ch|chap|no|fig|figs|eq|exp|sec|para|ed|eds|trans|n|nn|e\.g|i\.e))[.!?]\s+[A-Z])[^()\[\];\u2029])`;
/**
 * What may close a narrative citation's parenthesis after its year or year list: a note (",
 * p. 5", ": 153"), a bracketed note, then the rest of a ';' list ("Lee (2001; Kim, 2005)").
 * Group-free, so it adds no capture group to a caller's pattern.
 */
export const NARRATIVE_TAIL = String.raw`(?:\s*,(?!\s*(?:1[89]|20)\d{2}[a-z]?\s*[,);\[])\s*${NOTE}{1,80}|\s*:\s*\d${NOTE}{0,60})?(?:\s*\[[^\[\]\u2029]{1,80}\])?(?:\s*;[^()\[\]\u2029]{1,300}?)?\s*`;

/** The end of a narrative citation in `text` whose span runs [start, end): cut before a ';' that
 *  opens the next member inside its parenthesis, so the member spans itself, as in a ';' list. */
export function narrativeMemberEnd(text: string, start: number, end: number): number {
  const s = text.slice(start, end);
  const open = s.indexOf('(');
  const semi = open < 0 ? -1 : s.indexOf(';', open);
  if (semi < 0) return end;
  return start + s.slice(0, semi).replace(/\s+$/, '').length;
}

const INITIAL_BEFORE_ET_AL = /(?<=\p{Lu}[\p{Ll}'’-]+)(\s+)(\p{Lu}\.(?:\s?\p{Lu}\.)?)(?=\s+et\s*al\b)/gu;
const DOUBLED_AL_PERIOD = /(\bet\s*al\.)\.(?!\.)/g;
const NESTED_ABBREVIATION = new RegExp(
  String.raw`(?<=\([^()\n]*\p{L})\s\(\p{Lu}{2,}\p{Ll}?s?\)(?=[^()]*\b${YEAR}\b[^()]*\))`,
  'gu',
);
// One wrapped line inside the brackets is allowed ("[Evans, Hawkins, & Brown,\n2017]"), a blank line not.
const BRACKETED_CITATION = new RegExp(String.raw`\[(\p{Lu}\p{Ll}(?:[^\[\]()\n]|\r?\n(?![ \t]*\r?\n)){0,100}?\b${YEAR})\](,?)`, 'gu');
const BRACKETED_YEAR_AFTER_ET_AL = new RegExp(String.raw`(?<=\bet\s*al\.?\s*)\[(${YEAR})\](,?)`, 'g');

/** A year range closing a citation: "(Okonkwo, 2019–2020)", "Okonkwo (2019–20)",
 *  "(Okonkwo 2019-2020; Lee, 2001)". */
const YEAR_RANGE_IN_CITATION = /(?<=(?:\p{L}|\.|,)\s*|\(\s*)((?:1[89]|20)\d{2})([–—-])((?:1[89]|20)\d{2}|\d{2})(?=\s*[);])/gu;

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
  for (let i = at - 1; i >= 0 && at - i <= 600; i--) {
    const ch = s[i];
    if (ch === ')') depth++;
    else if (ch === '(') { if (depth === 0) return true; depth--; }
    else if (ch === '\n' && /\n[ \t]*\r?$/.test(s.slice(Math.max(0, i - 3), i))) return false;
  }
  return false;
}

const YEAR_AT = new RegExp(String.raw`^(?<![\d\p{L}])${YEAR}(?![\d\p{L}])`, 'u');

/**
 * True when another citation year follows `from` before the enclosing parenthesis closes, outside
 * any square brackets. Only then does a bracketed citation have members after it to lose; a lone
 * bracket keeps reading as its own parenthesis ("(unintentional [Riegl, 1903/1996])",
 * "(e.g., Scale [Lipkus et al., 2001])"), as before 0.7.94.
 */
function citationYearFollows(s: string, from: number): boolean {
  let depth = 0;
  let bracket = 0;
  for (let i = from; i < s.length && i - from <= 600; i++) {
    const ch = s[i];
    if (ch === '[') bracket++;
    else if (ch === ']') bracket = Math.max(0, bracket - 1);
    else if (ch === '(') depth++;
    else if (ch === ')') { if (depth === 0) return false; depth--; }
    else if (ch === '\n' && /^\r?\n[ \t]*\r?\n/.test(s.slice(i, i + 4))) return false;
    else if (bracket === 0 && /\d/.test(ch) && !/[\d\p{L}]/u.test(s[i - 1] ?? '') && YEAR_AT.test(s.slice(i, i + 6))) return true;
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

export function maskCitationShapes(input: string): string {
  const text = foldInvisibleWhitespace(input);
  if (!/et\s*al|\(|\[/.test(text)) return text;
  return text
    .replace(YEAR_RANGE_IN_CITATION, maskYearRange)
    .replace(INITIAL_BEFORE_ET_AL, (_m, ws: string, ini: string) => ws + blank(ini))
    .replace(DOUBLED_AL_PERIOD, '$1 ')
    .replace(NESTED_ABBREVIATION, blank)
    .replace(BRACKETED_CITATION, (m: string, inner: string, comma: string, at: number, s: string) =>
      asListMember(s, at, m.length) ? `;${inner};${blank(comma)}` : `(${inner})${comma}`)
    .replace(BRACKETED_YEAR_AFTER_ET_AL, (m: string, y: string, comma: string, at: number, s: string) =>
      asListMember(s, at, m.length) ? `,${y};${blank(comma)}` : `(${y})${comma}`);
}

/** The end of a citation moved over characters the mask blanked right after it, so its raw is
 *  the whole member as written ("Okonkwo et al., 2019-2020", not "…, 2019"). */
export function maskedTailEnd(masked: string, raw: string, end: number): number {
  let e = end;
  while (e < masked.length && masked[e] === ' ' && raw[e] !== ' ' && raw[e] !== '\n') e++;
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
      /^\s*,\s*$/.test(foldInvisibleWhitespace(rawText.slice(sorted[j].position.end, sorted[j + 1].position.start))) &&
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

/** Places where an author list may begin after prose: after a lowercase word, a comma or a
 *  colon, before a capitalised word or a lowercase surname particle. */
const CUT_POINT = /(?:\p{Ll}+|[,:])\s+(?=\p{Lu}|(?:van|von|de|der|den|del|della|di|da|du|dos|das|ten|ter)\s)/gu;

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

/**
 * The initials written with the first author in the caller's text: after the surname and before
 * "et al." ("Wang C. et al.") or before the surname ("C. Wang", "M. D. Lee"). `span` is the
 * citation's text; `surname` its first author as written. Undefined when none is written.
 */
export function firstAuthorInitials(span: string, surname: string): string | undefined {
  const at = span.indexOf(surname);
  if (at < 0 || !surname) return undefined;
  const after = /^\s+(\p{Lu}\.(?:\s?\p{Lu}\.)?)(?=\s+et\s*al\b)/u.exec(span.slice(at + surname.length));
  if (after) return after[1].replace(/\s+/g, '');
  const before = /(?:^|[\s(;,])((?:\p{Lu}\.\s*){1,3})$/u.exec(span.slice(0, at));
  if (before) return before[1].replace(/\s+/g, '');
  return undefined;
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
]);

/** Function words that never open a name list ("In, Smith and Lee (2001)"): the subset of the
 *  lead words that is no surname, so dropping one before a comma-list cannot lose an author. */
const FUNCTION_LEAD_WORDS = new Set([
  'see', 'cf', 'eg', 'ie', 'but', 'and', 'or', 'as', 'for', 'in', 'on', 'by', 'of', 'to', 'at',
  'from', 'with', 'via', 'per', 'the', 'this', 'that', 'these', 'those', 'their', 'our', 'its',
]);

/** True when `w` is a function word that leads into a name list, never a name. */
export function isFunctionLeadWord(w: string): boolean {
  return FUNCTION_LEAD_WORDS.has(w.trim().toLowerCase().replace(/\.$/, ''));
}

/** True when `w` is a lead-in word, not a name. */
export function isLeadWord(w: string): boolean {
  const l = w.toLowerCase().replace(/\.$/, '');
  return LEAD_WORDS.has(l) || SENTENCE_CONNECTORS.has(l);
}

/**
 * The first author of a parenthetical member read as a two-word surname, the same way in both
 * readers (d-a9a9c5, d-6d2d13). Two capitalised words before the year with no comma or "and"
 * between them are one surname ("(Levy Karin et al. 2020)": levy karin, not karin), unless the
 * first is a lead-in word ("(Recent Smith 2020)": smith). `start` is the citation's start in
 * `text`, `first` its first author as written. Returns the new start and name, or null.
 */
export function twoWordSurname(text: string, start: number, first: string): { start: number; name: string } | null {
  const words = first.trim().split(/\s+/);
  // A lead word read into the name: drop it ("Recent Smith" -> "Smith").
  if (words.length === 2 && /^\p{Lu}\p{Ll}/u.test(words[0]) && isLeadWord(words[0])) {
    const at = text.indexOf(words[1], start);
    return { start: text.slice(start, at).trimStart().startsWith('(') ? start : at, name: words[1] };
  }
  if (words.length !== 1 || !text.startsWith(first, start)) return null;
  // A capitalised word right before the name, after the parenthesis or a ';': its head.
  const before = /(?:^|[(;])(?:[^\S\r\n]*(?:see|cf\.|e\.g\.,?|i\.e\.,?|also|and|but))*[^\S\r\n]*(\p{Lu}\p{Ll}[\p{L}'’-]*)[^\S\r\n]+$/u.exec(text.slice(Math.max(0, start - 40), start));
  if (!before || isLeadWord(before[1]) || /^(?:January|February|March|April|May|June|July|August|September|October|November|December)$/.test(before[1])) return null;
  return { start: start - before[0].length + before[0].indexOf(before[1]), name: `${before[1]} ${first}` };
}
