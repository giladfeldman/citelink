/**
 * Citation Detection Module - APA 7 Style
 * Comprehensive detection of in-text citations with type classification
 * 
 * Supports:
 * - Single author citations (parenthetical and narrative)
 * - Two author citations (with & or "and")
 * - Et al. citations (3+ authors)
 * - Group/organization authors (with abbreviations)
 * - Secondary sources ("as cited in")
 * - Multiple citations in one parenthesis
 * - Possessive forms
 * - Page numbers
 * - Year suffixes (2020a, 2020b)
 * - Special dates (n.d., in press)
 */

import { countReject, countSeeDecision, rejectIf, withRejectSink, type AuthorYearRejectCounts } from './rejectCounts.js';
import { NAME_START } from './nameStart.js';
import { trimSentenceWordBeforeParticle } from './sentenceWordParticle.js';
import { interleavedTableRowAuthors } from './tableCellInterleave.js';
import { MONTH_NAMES, MONTH_ABBREVIATIONS, UNDATED, IN_PRESS, readSpecialYear } from './dateForms.js';
import { EDITORIAL_ROLE_WORDS, PART_LABEL_WORDS } from './editorialRoles.js';
import { bareEtAlCitations, trimRestoredOpen, readInitials, hasProseWord, maskCitationShapes, GLUED_ET_AL, isListLeadFunctionWord, isLeadWord, isProseHeadName, isSentenceConnector, isSurnameConnector, maskedTailEnd, NARRATIVE_TAIL, SENTENCE_CONNECTORS, narrativeMemberEnd, proseLeadInCut, twoWordSurname, yearListRaw } from './citationShapeMask.js';

export type { AuthorYearRejectCounts };

// Citation type classification
export type CitationType =
  | 'single'        // (Smith, 2020)
  | 'two_authors'   // (Smith & Jones, 2020)
  | 'et_al'         // (Smith et al., 2020)
  | 'group'         // (WHO, 2020) - abbreviation
  | 'group_full'    // (World Health Organization, 2020)
  | 'secondary'     // (Freud, 1923, as cited in Smith, 2020)
  | 'multiple'      // (Smith, 2020; Jones, 2019)
  | 'numeric'       // [1], [1,2], [1-3]
  | 'doi';          // a listed reference cited by its DOI alone (detectDoiCitations)

export interface ParsedCitationAuthor {
  raw: string;              // Original text: "Smith"
  normalized: string;       // Lowercase, no accents: "smith"
  isEtAl: boolean;          // true if this is "et al."
  isOrganization: boolean;  // true if detected as org
  abbreviation?: string;    // "WHO" if organization
  /** Initials written with the name in the text ("C." in "Wang C. et al." or "C. Wang"),
   *  which tell apart two authors with one surname (APA 8.20). Since 0.7.94 on the first
   *  author, since 0.7.99 on every one. */
  initials?: string;
  /** True when `initials` may not be this author's first ones: they can end the sentence before
   *  ("… of vitamin D. Smith (2020) found"), or follow a given name ("Tanya L. Smith"). They then
   *  only rank references, and never keep a link from being `matched`. */
  initialsUncertain?: boolean;
  /** The capitalised word printed before `initials`, which can be the given name ("Tanya" in
   *  "Tanya L. Smith"). The matcher prefers the reference that fits both. Since 0.7.99. */
  givenName?: string;
}

export interface DetectedCitation {
  raw: string;                    // Original text: "(Smith et al., 2020)"
  normalized: string;             // Cleaned version
  type: CitationType;             // Classification
  citationStyle: 'parenthetical' | 'narrative';
  authors: ParsedCitationAuthor[];
  year: string;                   // "2020"
  yearSuffix?: string;            // "a" if year is "2020a"
  pageNumbers?: string;           // "pp. 15-20"
  position: {
    start: number;
    end: number;
  };
  context: string;
  // For secondary sources
  originalAuthor?: string;
  originalYear?: string;
  // For a citation of type 'doi': the DOI as written, without a trailing mark
  doi?: string;
  // For backward compatibility
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [key: string]: any;
}

// Common organization abbreviations for detection
const ORGANIZATION_ABBREVIATIONS: Record<string, string[]> = {
  'WHO': ['World Health Organization'],
  'APA': ['American Psychological Association', 'American Psychiatric Association'],
  'CDC': ['Centers for Disease Control and Prevention'],
  'NIH': ['National Institutes of Health'],
  'UNESCO': ['United Nations Educational, Scientific and Cultural Organization'],
  'UNICEF': ['United Nations Children\'s Fund', 'United Nations International Children\'s Emergency Fund'],
  'NASA': ['National Aeronautics and Space Administration'],
  'FDA': ['Food and Drug Administration'],
  'EPA': ['Environmental Protection Agency'],
  'NIMH': ['National Institute of Mental Health'],
  'NIST': ['National Institute of Standards and Technology'],
  'NSF': ['National Science Foundation'],
  'EU': ['European Union'],
  'UN': ['United Nations'],
  'OECD': ['Organisation for Economic Co-operation and Development'],
  'IMF': ['International Monetary Fund'],
  'WTO': ['World Trade Organization'],
  // Statistical-software org authors cited as the tool acronym ("JASP Team" → cited
  // in-text as "JASP (2023)"). (regression testing cycle 7, collabra — R-0177.)
  'JASP': ['JASP Team'],
};

// Surname-particle whitelist. The optional middle group in author-capture
// patterns is meant to accept compound surnames like "Van der Berg" / "De la
// Cruz" / "Von Restorff", NOT arbitrary sentence prefixes. A bare `[a-z]+`
// previously matched "Replication of Fischhoff (1975)" as one three-word
// author, simultaneously inventing spurious citations and missing the real
// "Fischhoff (1975)". The fix restricts the middle word to known surname
// particles (Dutch/German/French/Italian/Spanish/Portuguese/Scandinavian/
// Semitic). Match is case-insensitive so "Van Der Berg" works too.
// Case-insensitive on the first letter so "Van Knippenberg" / "De Bruin" /
// "Von Restorff" (capital-initial particle, common in narrative reference
// lists) match alongside the lowercase canonical forms ("van der", "de la",
// "von"). The lowercase ASCII characters after the leading letter are
// strict — particles are too short to risk further variation.
// The Dutch contracted-article forms "van't" / "van's" (and bare "'t" / "'s",
// the elided "het"/"des") are listed FIRST so the alternation prefers the
// longer contracted form over bare "van". They match an apostrophe directly
// (no whitespace), which a `${PARTICLE}\s+` consumer would otherwise reject.
// Cycle 25 — "van't Veer".
// The Welsh patronymics "ap"/"ab" ("son of") are real surname particles —
// "Ap Cenydd", "Ab Owen". Without them the citation detector keyed
// "(Headleand, Jackson, Williams, Priday, Teahan, & Ap Cenydd, 2016)" on the
// bare last token "Cenydd" and DROPPED the five preceding authors, so the
// citation never matched its reference (whose positional `Lastname, Initials`
// parse had kept "Ap Cenydd" whole all along — the asymmetry was the bug).
// regression testing 2026-08-04, R-0177 Sonnet audit on annals_1.
const SURNAME_PARTICLE =
  "(?:[Vv]an['’]t|[Vv]an['’]s|['’]t|['’]s|[Dd]e|[Dd]el|[Dd]ella|[Dd]ello|[Dd]er|[Dd]en|[Dd]es|[Dd]i|[Dd]u|[Dd]a|[Dd]al|[Dd]alla|[Dd]ei|[Dd]egli|[Dd]elle|[Dd]os|[Dd]as|[Ee]l|[Aa]f|[Aa]v|[Ll]a|[Ll]e|[Ll]os|[Ll]as|[Tt]en|[Tt]er|[Vv]an|[Vv]on|[Yy]|[Zz]u|[Zz]ur|[Vv]om|[Aa]l|[Aa]p|[Aa]b|[Bb]en|[Bb]in|[Ii]bn|[Aa]bu|[Ss]t|[Ss]aint)";
// SURNAME_LASTNAME allows ONE embedded uppercase letter to admit CamelCase
// surnames like McCullough / DeScioli / MacDonald / O'Connor — without
// admitting "FooBarBaz" or two-word phrases. The reference parser got this
// fix in cycle 3 (vancouverMultiAuthorAndConnector); cycle 8 ports it to the
// citation detector after the gate enhancement surfaced 25+ missed
// "McCullough et al." citations in chan_feldman_2025_cogemo.
// Optional generational suffix (Jr / Sr / II / III / IV) after a surname. A
// trailing "Hom Jr" defeated every author-capture pattern that expected a "&",
// ",", or year immediately after the surname, so "(Hom Jr & Van Nuland, 2019)"
// was missed entirely. Baked into SURNAME_LASTNAME (so every pattern — anchored
// bundle fragments included — tolerates it) as a captured-but-stripped tail:
// the suffix is consumed so the pattern keeps matching, then removed from the
// normalized author by createParsedAuthor so the key stays "hom". Cycle 21 (R2).
const GENERATIONAL_SUFFIX = '(?:\\s+(?:Jr|Sr|II|III|IV)\\.?)?';
// The lowercase class includes "ß" (U+00DF) explicitly: the "à-ÿ" range starts
// at U+00E0, one code point above ß, so "Groß" would otherwise truncate to
// "Gro" and the citation be missed. Cycle 23.
const SURNAME_LASTNAME =
  "[A-ZÀ-Ÿ][a-zßà-ÿā-ž'-]+(?:[A-Z][a-zßà-ÿā-ž'-]+)?" + GENERATIONAL_SUFFIX;
// COMPOUND_SURNAME allows 0-2 leading particles ("Van Knippenberg",
// "Von Restorff", "De Bruin", "van der Maas", "de la Cruz") in addition to
// the middle-particle form ("Van der Berg"). Both branches are matched as a
// single unit so multi-author patterns see compound surnames as one unit.
// The {0,2} bound covers up to two stacked particles ("van der", "de la",
// "von der") before the surname; anything beyond two is vanishingly rare.
// A parenthesized PREFERRED-NAME aside may precede a surname inside an author
// list, when an author publishes under a given name that differs from their legal
// first name and the journal prints it parenthesized:
//
//   "(Fox, (Grace) Ahn, Janssen, Yeykelis, Segovia, & Bailenson, 2015)"
//
// Without this, the author-list alternation cannot cross "(Grace)", so the whole
// citation failed to match and was never detected at all (annals_1 cites this
// reference once; the reference parser dropped its first author on the same
// input — see parseAuthorsFromSection).
//
// Deliberately restricted to a single short Capitalized alphabetic token so it
// cannot swallow a nested real citation, an "(e.g., …)" signal phrase, or a year.
// It is NOT anchored to the start of the surname group, so an aside is tolerated
// wherever it appears between authors.
//
// Editorial ROLE words are excluded via a negative lookahead rather than by relying
// on their trailing period, which upstream normalization can drop — a period-less
// "(Ed)" otherwise reads as a preferred name. (The reference-side twin of this
// oversight manufactured a spurious "Aguinis 2004" reference in annals_4; see
// parseAuthorsFromSection.)
// (regression testing 2026-08-04, annals_1 — R-0177 Sonnet audit, Fox 2015.)
// Spelled-out role words are listed alongside the abbreviations — excluding only
// "Ed"/"Eds" leaves the same hazard open for any journal that writes "(Editor)".
// (codex cross-model review 2026-08-04.)
const EDITORIAL_ROLE_WORD = `(?:${EDITORIAL_ROLE_WORDS}|${PART_LABEL_WORDS})`;
const PREFERRED_NAME_ASIDE =
  `(?:\\(\\s*(?!${EDITORIAL_ROLE_WORD}\\s*\\.?\\s*\\))[A-ZÀ-Ÿ][a-zà-ÿā-ž'’-]{1,20}\\s*\\.?\\s*\\)\\s*)?`;
// Title-cased nobiliary / compound-surname prefixes that DIRECTLY precede a
// capitalised surname: "Santos Silva", "Van Fleet", "El Soufi", "De Vries".
// Ported verbatim from harvardCitationDetector.ts, which solved this in cycle 2
// (bjps_1 H2) and whose comment carries the reason a WHITELIST is required rather
// than a bare cap+cap extension: without one, "As Smith and Jones (2019)" captures
// a first author of "As Smith", regressing every narrative citation that opens a
// sentence. That control is asserted in tests/capitalizedSurnameParticle.test.ts.
//
// Why it had to be ported (regression testing cycle 9, 2026-09-02): the SAME
// string parsed two different ways depending on which detector the style dispatch
// had chosen -- detectHarvardCitations returned "Barros + Santos Silva" and
// detectCitations returned "Silva", dropping the first author entirely. One
// library giving two answers for one input is a defect independent of which answer
// is right, and the wrong one is the worse class: a citation attributed to the
// wrong researcher resolves to the wrong reference, or to none.
//
// Lowercase particles ("Smith van Berg") are handled by SURNAME_PARTICLE below;
// this list is only the Title-cased prefixes.
const CAP_SURNAME_PARTICLE =
  '(?:El|Van|Von|De|Del|Della|Den|Der|Des|Di|Da|Das|Dos|Du|La|Le|Lo|Las|Los|San|Santa|Santos|Saint|St|Mac|Mc|Ten|Ter|Vander|Vanden|Ver|Oude)';
// ONE parse per name (d-18b616). The old form "(CAP\s+)?(PARTICLE\s+){0,2}LASTNAME(\s+PARTICLE\s+LASTNAME)?"
// could read "De La Cruz" three ways that end at the same place ("De" in the capitalised slot, "De" in the
// lowercase-list slot, or "De" as the surname with "La Cruz" as the middle form), so a list of n such names
// that then failed to match was retried about 3^n ways (13 names: up to 46 s). Now the two particle lists
// are one alternation with no word in it twice, and the surname may not itself be a particle word followed
// by a capitalised word, so each name has a single reading. A particle-word surname NOT followed by a
// capitalised word still reads as a surname ("Le et al.", "Le & Tran"). (tests/particleSurnameListLinear)
// The guard names "et" and "and" explicitly because several ';'-bundle member matchers run with the
// 'i' flag, where [A-ZÀ-Ÿ] also matches "et" / "and": "(Smith, 1995; Le et al., 2019)" lost its "Le"
// member (JATS item gate, fpsyg.2020.01540). (tests/particleSurnameListLinear)
const CAP_ONLY_SURNAME_PARTICLE = CAP_SURNAME_PARTICLE.slice(3, -1)
  .split('|')
  .filter((w) => !new RegExp(`^${SURNAME_PARTICLE}$`).test(w))
  .join('|');
const ANY_SURNAME_PARTICLE = `(?:${SURNAME_PARTICLE}|${CAP_ONLY_SURNAME_PARTICLE})`;
// The tail after the surname: one or two middle particles and a second surname ("Smith van Berg",
// "Garcia de la Cruz", "Costa e Silva": Portuguese "e" and "do" join only in the middle), or a
// second surname after a hyphen into a particle ("Kordes-de Vaal": SURNAME_LASTNAME already took
// "Kordes-de"). The Harvard detector and the reference parser read these names the same way
// (d-b25c80, d-c173ca, d-ea2175; tests/particleSurnameOneReading0794).
const MIDDLE_SURNAME_PARTICLE = `(?:${SURNAME_PARTICLE}|e|do)`;
const HYPHEN_SURNAME_PARTICLE = '(?:de|del|della|der|den|des|di|du|da|dos|das|la|le|van|von|ten|ter)';
const COMPOUND_SURNAME =
  `${PREFERRED_NAME_ASIDE}(?:${ANY_SURNAME_PARTICLE}\\s+){0,3}(?!${ANY_SURNAME_PARTICLE}\\s+(?!(?:et|and)\\b)[A-ZÀ-Ÿ])${SURNAME_LASTNAME}` +
  `(?:(?:\\s+${MIDDLE_SURNAME_PARTICLE}){1,2}\\s+${SURNAME_LASTNAME}|(?<=-${HYPHEN_SURNAME_PARTICLE})\\s+${SURNAME_LASTNAME})?`;
// Optional signal-phrase prefix inside parens, e.g. "(e.g., Lakens et al.,
// 2018)" or "(see Hoffrage & Pohl, 2003)". cycle 9 stripped this in the
// multi-citation split handler; cycle 14 extends the strip to single-citation
// patterns so a signal-prefixed paren still detects its citation. Trailing
// whitespace consumed so the rest of the pattern keeps using `\s*` for
// the author position.
const SIGNAL_PREFIX =
  '(?:e\\.g\\.,?|i\\.e\\.,?|cf\\.,?|see(?:[\\s,]+(?:also|for\\s+example|e\\.g\\.?))?\\.?,?|as\\s+in|c\\.f\\.,?' +
  // Multi-word review / recency lead-ins observed inside parentheticals (collabra
  // 2026-06-08c, O2): "(most recently, in Mayiwar et al., 2023)" and "(for reviews
  // see Carter et al., 2019; …)". The `for <prose> see` form is generalized to
  // arbitrary short prose so "(for recent reviews, see …)" and "(for criticisms of
  // the challenge, see Huber et al., 2014; …)" strip too (xiao_2021, cycle 6).
  // Bounded to 40 non-comma/semicolon/paren chars so the FP surface stays small.
  '|most\\s+recently,?\\s+in|for\\s+[^,;()]{0,40}?,?\\s*see' +
  // "see <short prose> in <Citation>" / "also see interview in …" — a see-lead-in
  // that points INTO a work, ending in " in" before the author. chen
  // "(Fischhoff, 2007, p. 11; also see interview in Klein, Hegarty, & Fischhoff,
  // 2017)" lost the 2nd citation: the ";"-split segment began with this prose and
  // the existing "see(also)?" branch did not consume the "interview in" tail, so
  // the author position never reached "Klein". Bounded to 30 non-comma/semicolon/
  // paren chars. (regression testing 2026-06-25, chen — R-0177 Sonnet audit.)
  '|(?:also\\s+)?see\\s+[^,;()]{0,30}?\\s+in)\\s+';
// Optional initial(s) prefix on a surname: "S. Lee" / "M. D. Lee" — used to
// disambiguate co-authors who share a surname. Period is REQUIRED after each
// initial (so the pronoun "I" can't accidentally match). 0-3 initials.
// Non-capturing — the surname stays the captured key. Cycle 16.
/**
 * The lead-in a ';'-bundle member or a parenthetical may open with before its first author:
 * "e.g.,", "i.e.", "cf.", "see (also | for example | e.g.)", "as in", "most recently, in",
 * "for <prose>, see", "(also) see <prose> in", and since 0.7.91 "but see", "for example",
 * "for instance", "see for instance", "reviewed in", "outlined in", "adapted from" and a
 * figure or table pointer "Figure 2,". ONE definition for both author-year detectors
 * (debts d-f505e5, d-91bb92): the Harvard ';'-list had no lead-in strip at all, so
 * "(e.g., Lee 2001; …)" lost Lee.
 */
export const BUNDLE_LEAD_IN =
  /^(?:e\.g\.?|i\.e\.?|cf\.?|but\s+see|see(?:[\s,]+(?:also|for\s+(?:example|instance)|e\.g\.?))?|for\s+(?:example|instance)|as in|c\.f\.?|most recently,? in|(?:reviewed|outlined|summari[sz]ed|discussed)\s+in|adapted\s+from|(?:Fig(?:ure)?s?\.?|Tables?)\s+[A-Z]?\d+[a-z]?|for [^,;()]{0,40}?,?\s*see|(?:also\s+)?see\s+[^,;()]{0,30}?\s+in)\s*,?\s+/i;

/**
 * "See" followed by a co-author list, "et al." or a year is the surname See, not the lead-in.
 * After "See, Name" a further name, "& Name" or "et al." must follow: "See, Lee, 2001" is the
 * lead-in "see," before Lee, and "See, Lee & Kim" before Lee and Kim (consult 2026-12-03, round 3,
 * finding 1). Used by the `;`-list readers and the Harvard reader; the lone APA paren matchers
 * strip lead-ins with `SIGNAL_PREFIX` and do not consult it.
 */
const SEE_SURNAME =
  /^See(?:\s*,\s*\p{Lu}[\p{L}'-]+(?:\s*,\s*(?:&\s*|and\s+)?\p{Lu}|\s*,?\s*et\s+al\b)|\s+et\s+al\b|\s*(?:&|and)\s+\p{Lu}|,?\s+(?:1[89]|20)\d{2})/u;

/** `String.replace` callback: strip the lead-in unless the text opens with the surname See. */
const keepSeeSurname = (m: string, _at: number, s: string): string => (SEE_SURNAME.test(s) ? m : '');

/** Up to two stacked lead-ins stripped ("but see e.g. Aron, 2011"), the surname See kept; the
 *  See decision is counted once (`see:lead-in` / `see:surname`). */
function stripBundleLeadIns(s: string): string {
  const out = s.replace(BUNDLE_LEAD_IN, keepSeeSurname).replace(BUNDLE_LEAD_IN, keepSeeSurname);
  countSeeDecision(s, out);
  return out;
}

/**
 * Length of the lead-in at the start of `s` (`BUNDLE_LEAD_IN`), or 0. The surname See is not a
 * lead-in: "See et al., 2011" and "See, Warm, Dember, & Howe, 1997" lost their first author to
 * the strip (corpus check before 0.7.91).
 */
export function leadInLength(s: string): number {
  if (SEE_SURNAME.test(s)) return 0;
  const m = BUNDLE_LEAD_IN.exec(s);
  return m && m.index === 0 ? m[0].length : 0;
}

const INITIAL_PREFIX = '(?:[A-Z]\\.\\s*){0,3}';

// Organizational / multi-word author: a run of 2+ capitalized tokens that are
// NOT joined by a surname particle — "Open Science Collaboration", "R Core
// Team", "Pew Research Center". COMPOUND_SURNAME captures only the LAST token of
// such a run (it expects a single surname optionally extended by a whitelisted
// particle), so the citation was mis-keyed to that last token standalone
// ("(R Core Team, 2019)" -> "team") and dropped entirely inside a ';'-bundle
// ("(...; Open Science Collaboration, 2015)"). This is the APA analog of the
// Harvard multi-token in-text surname work (H2-B, cycle 2). Cycle 4
// (2026-06-17, APA-ORG-AUTHOR).
//
// Whitespace-joined capitalized tokens ONLY — NO lowercase connective ("and",
// "of", "for") is admitted between tokens. This is deliberate: a two-author
// parenthetical written with a lowercase "and" ("Smith and Jones, 2020") must
// NEVER be swallowed as a single org author, and a run stops at the first
// lowercase word so "(See Smith, 2020)" / "(In Tykocinski et al., 2023)" can't
// be glued. The leading-token prose guard (orgLeadAllowed) drops the residual
// "Capitalized prose word + Surname" false positives the [A-Z]-anchor lets
// through.
const ORG_CAP_TOKEN = "[A-Z][\\w.'’\\-]*";
// A lowercase FUNCTION WORD may sit between two capitalised tokens of an
// organisation or journal name: "Journal of Applied Psychology", "National
// Institute of Mental Health", "University of California", "Centers for Disease
// Control". Without this the run stopped dead at the lowercase word and
// singleParenthetical then matched the TRAILING token as an ordinary surname --
// annals_2's "(Journal of Applied Psychology, 2017)" was reported as
// "(Psychology, 2017)", a WRONG author rather than a missing one, which resolves
// to the wrong reference or to none. (regression testing cycle 9, 2026-09-01.)
//
// "and" and "&" are deliberately ABSENT and must stay absent: admitting either
// would let a two-author citation "(Smith and Jones, 2020)" be swallowed whole as
// a single organisation named "Smith and Jones". That is the reason the token run
// was capitalised-only to begin with, and it is still the binding constraint.
//
// The cost, recorded rather than left to be rediscovered: an organisation whose
// name genuinely contains "and" -- "Centers for Disease Control and Prevention" --
// truncates at the "and". That is a better key than its final word and a worse one
// than complete; it is accepted because the alternative breaks every two-author
// citation. Asserted in tests/orgAuthorFunctionWords.test.ts so the trade stays
// visible.
//
// The name still has to START and END on a capitalised token, so ordinary
// parenthetical prose ("(measured at the end of the study, 2020 wave)") cannot
// start a run -- the [A-Z] anchor does that work, and controls assert it.
const ORG_FUNCTION_WORD = '(?:of|for|the|in|on|at|to)';
// The last word may be printed in lower case when it is one of these nouns: "(R Core team, 2023)",
// "(Open Science collaboration, 2015)" (0.7.98; no citation at all before). One word alone in front of it
// must be an acronym or Posit: "(Dutch team, 2010)" is prose. The name must also open an entry (lowerLastWordListed).
const ORG_LOWER_LAST = '(?:team|collaboration|consortium)(?![\\w-])';
const ORG_AUTHOR = `(?:${ORG_CAP_TOKEN}(?:\\s+(?:${ORG_FUNCTION_WORD}\\s+)?${ORG_CAP_TOKEN}){1,5}(?:\\s+${ORG_LOWER_LAST})?|(?:[A-Z]{2,}|Posit)\\s+${ORG_LOWER_LAST})`;
const ORG_ENDS_LOWER = new RegExp(`\\s${ORG_LOWER_LAST}$`);
/** A name whose last word is in lower case ("JASP team") counts only when a dated line opens with it, in either case: a line of the reference list, or of the whole text when no heading marks one. */
function lowerLastWordListed(text: string, name: string): boolean {
  if (!ORG_ENDS_LOWER.test(name)) return true;
  const heading = /(?:^|\n)[^\S\n]*(?:\d{1,2}\.?\s+)?(?:References|REFERENCES|Bibliography|BIBLIOGRAPHY|Works Cited|Literature Cited|LITERATURE CITED)[^\S\n]*:?[^\S\n]*(?=\n)/.exec(text);
  const words = name.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`(?:^|\\n)[^\\S\\n]*(?:\\[?\\d{1,3}[\\].)]?\\s+)?${words.join('\\s+')}[.,]?\\s*\\(?(?:19|20)\\d{2}[a-z]?[^)\\n]{0,14}\\)?[.:,]`, 'i').test(heading ? text.slice(heading.index) : text);
}
// An organisation whose name contains "and" ("Centers for Disease Control and Prevention",
// "European Centre for Disease Prevention and Control"). ORG_AUTHOR above keeps "and" out so a
// two-author citation is never one organisation; this run admits it only when the words BEFORE
// the "and" already name an organisation (ORG_NAME_WORD, checked by the consumer), which no
// "Smith and Jones" does. Without it the organisation was read as two people ("Control and
// Prevention") or dropped from a ';' list (0.7.92).
const ORG_WITH_AND = `${ORG_CAP_TOKEN}(?:\\s+(?:${ORG_FUNCTION_WORD}\\s+)?${ORG_CAP_TOKEN}){0,5}\\s+and\\s+${ORG_CAP_TOKEN}(?:\\s+(?:${ORG_FUNCTION_WORD}\\s+)?${ORG_CAP_TOKEN}){0,4}`;
const ORG_NAME_WORD = /\b(?:Organi[sz]ation|Association|Institutes?|Agency|Foundation|Committee|Council|Department|Bureau|Board|Commission|Cent(?:er|re)s?|Administration|Service|Office|Ministry|Society|Academy|Authority)\b/;
/**
 * The organisation-with-"and" name `name`, or null when it is not one (see ORG_WITH_AND). The run
 * may cross line breaks, so it is refused when it crosses what an organisation name never does: a
 * blank line, a sentence end ("Author. Organisation for …"), a lead token with digits ("BF03196106."),
 * and, for a narrative citation, a heading line ending just before a lone surname
 * ("… Mere Association⏎Carlston and Skowronski (2005)"), unless that line ends with a function word
 * ("Office of⏎Management and Budget (2018)"). It also needs a function word after the
 * organisation noun (below).
 */
/** A company-form abbreviation that ends an organisation's name with a period ("… Inc."). */
const CORPORATE_SUFFIX = /^(?:Inc|Ltd|Co|Corp|Pty|Plc|PLC|LLC|L\.L\.C|GmbH|AG|SA|BV|NV)$/;

/**
 * Two organisations joined by "and", "International Test Commission and Association of Test
 * Publishers": the words before "and" name an organisation (ORG_NAME_WORD) and the words after
 * it open with one. Null for one organisation whose name holds "and" ("Centers for Disease
 * Control and Prevention", "Department of Health and Human Services").
 */
export function splitTwoOrganisations(name: string): [string, string] | null {
  const at = name.search(/\s+and\s+/);
  if (at < 0) return null;
  const before = name.slice(0, at).trim();
  const after = name.slice(at).replace(/^\s+and\s+/, '').trim();
  if (!ORG_NAME_WORD.test(before) || before.split(/\s+/).length < 2) return null;
  if (!new RegExp(`^(?:${ORG_NAME_WORD.source.replace(/^\\b|\\b$/g, '')})\\s+${ORG_FUNCTION_WORD}\\s+\\S`).test(after)) return null;
  return [before, after];
}

/**
 * Narrative organisation-with-"and" citations, "Centers for Disease Control and Prevention
 * (2020)", for the Harvard reader, which read them as the two people "Control" and
 * "Prevention" (0.7.94). Same run and same refusals as the APA narrative pass.
 */
export function narrativeOrganisationsWithAnd(text: string): Array<{ start: number; end: number; names: string[]; yearToken: string }> {
  const out: Array<{ start: number; end: number; names: string[]; yearToken: string }> = [];
  const re = new RegExp(`(?<![\\w.'’-])(${ORG_WITH_AND})\\s*\\(\\s*(${YEAR_TOKEN})\\s*\\)`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const cut = orgTitleLeadCut(m[1]);
    const name = orgWithAndName(m[1].slice(cut), true);
    const nameAt = m.index + m[0].indexOf(m[1]) + cut;
    if (!name) {
      // Retry from the run's second word, as the APA pass does ("As the Food and …" → "Food and
      // …"); from `nameAt` the retry skipped a name the lead cut had moved past (0.7.95).
      countReject('org-and:refused');
      const next = m[1].search(/\s/);
      if (next > 0) re.lastIndex = m.index + m[0].indexOf(m[1]) + next + 1;
      continue;
    }
    out.push({ start: nameAt, end: m.index + m[0].length, names: splitTwoOrganisations(name) ?? [name], yearToken: m[2] });
  }
  return out;
}

/** An organisation noun that no personal name ends in: the last word of a narrative
 *  organisation author, or one followed by "of"/"for"/"on" ("Institute of …"). Narrower than
 *  ORG_NAME_WORD: "Service", "Office" and "Board" are also surnames. */
const ORG_NOUN_STRICT = '(?:Organi[sz]ation|Association|Institutes?|Institution|Agency|Foundation|Committee|Commission|Administration|Ministry|Society|Academy|Authority|Department|Bureau|Cent(?:er|re)s?|Council|Consortium|Federation|Universit(?:y|ies)|Corporation|Laborator(?:y|ies)|Collaboration)';

/** An abbreviation that may stand inside an organisation's name ("St. Jude Children's …",
 *  "Natl. Science Foundation"): its stop is no sentence end (consult 2026-12-06, round 4). */
const ORG_ABBREV = /^(?:St|Ste|Mt|Ft|Natl|Nat|Intl|Int|Univ|Dept|Assoc|Inst|Govt|Amer|Soc|Acad|Admin|Bros)$/;

/** A capitalised prose word before a narrative organisation name ("Based on …", "Recent …",
 *  "As …"). Case-sensitive: "of", "for", "on" inside a name are no lead-in. */
const ORG_PROSE_LEAD = /^(?:Based|Drawing|Relying|Following|Using|According|Citing|Recent|Previous|Prior|Earlier|Early|Current|Latest|Classic|Seminal|Original|Other|Similar|Related|Some|Many|Several|See|Cf|As|In|On|By|From|With|Via|Per|This|That|These|Those|Their|Our|Its|But|And|Or|Both|Each|Unlike|Like|Whereas|While|Although|Thus|Hence|Also|Indeed)$/;

/**
 * Narrative organisation authors without "and": "World Health Organization (2020)", "National
 * Institute of Mental Health (2019)". Before 0.7.95 both readers keyed them on the last word
 * ("Organization (2020)"), because two capitalised words before a narrative year are more often a
 * first name and a surname; a name ending in an organisation noun (ORG_NOUN_STRICT), or holding
 * one before "of"/"for"/"on", is not. Leading words that cannot open an organisation ("As the",
 * "The") are dropped; a run is cut after a sentence end and before a heading line. A run right
 * after "X and" is left alone (an organisation named with "and" whose part before "and" is one
 * word, "Food and Agriculture Organization", stays keyed as before: see orgWithAndName).
 */
export function narrativeOrganisations(text: string): Array<{ start: number; end: number; names: string[]; yearToken: string }> {
  const out: Array<{ start: number; end: number; names: string[]; yearToken: string }> = [];
  const re = new RegExp(`(?<![\\w.'’-])(${ORG_AUTHOR})\\s*\\(\\s*(${YEAR_TOKEN})\\s*\\)`, 'g');
  // A team is an author in running text only as software teams are named ("R Core Team", "JASP team";
  // keyed "Team (2023)" before 0.7.98): "the Dutch Olympic team (2010)" is prose.
  const lastNoun = new RegExp(`(?:^|\\s)(?:${ORG_NOUN_STRICT}|collaboration|consortium|(?:[A-Z]{2,}|Core|Development|Posit)\\s+[Tt]eam)$`);
  const nounOf = new RegExp(`\\b${ORG_NOUN_STRICT}\\s+(?:of|for|on)\\s+\\p{Lu}`, 'u');
  const qualifies = (run: string): boolean => run.split(/\s+/).length >= 2 && (lastNoun.test(run) || nounOf.test(run)) && lowerLastWordListed(text, run);
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    let run = m[1];
    let at = m.index + m[0].indexOf(m[1]);
    const cutTo = (k: number): void => { const rest = run.slice(k).trimStart(); at += run.length - rest.length; run = rest; };
    // After the last sentence end ("… in 2019. World Health Organization (2020)"); initials ("U.S.")
    // and an abbreviation inside a name ("St. Jude …") are no end. One cut, at the last end: a later
    // end's offset is no longer valid once the run is cut (consult 2026-12-06, round 4).
    let sentenceEnd = -1;
    for (const s of run.matchAll(/(\S+)\.\s+/g)) {
      if (!/^(?:[A-Z]\.)*[A-Z]$/.test(s[1]) && !ORG_ABBREV.test(s[1])) sentenceEnd = s.index! + s[0].length;
    }
    if (sentenceEnd >= 0) cutTo(sentenceEnd);
    if (/\n[ \t]*\r?\n/.test(run)) cutTo(run.search(/\n[ \t]*\r?\n[^\n]*$/) + 1);
    // A heading line before the name ("Results⏎World Health Organization (2020)"), or a whole
    // organisation name on the line before another name ("Department of Psychology⏎Smith (2020)":
    // a heading over a person citation).
    // Only a whole line is a heading: a run that starts inside a line is a name wrapped by the
    // line break ("… instigators of the Open⏎Science Collaboration (2012)"; corpus diff 2026-12-06).
    const nl = run.lastIndexOf('\n');
    // A line opening with an article is prose, not a heading ("The World⏎Health Organization").
    const atLineStart = (at === 0 || /\n[ \t]*$/.test(text.slice(Math.max(0, at - 200), at))) && !/^(?:The|An?)\s/.test(run);
    if (nl >= 0 && atLineStart && (qualifies(run.slice(nl + 1).trim()) || qualifies(run.slice(0, nl).trim()))) cutTo(nl + 1);
    // A prose lead-in ("Based on World Health …", "Recent World Health …"): the name starts after
    // it. Two words at least stay after it.
    const words = run.split(/\s+/);
    let leadIn = -1;
    for (let i = 0; i < words.length - 2; i++) if (ORG_PROSE_LEAD.test(words[i])) leadIn = i;
    for (let i = 0; i <= leadIn; i++) cutTo(run.search(/\s/));
    for (;;) {
      const lead = run.split(/\s+/)[0] ?? '';
      if (!lead || (/^\p{Lu}/u.test(lead) && !/^(?:The|An?)$/.test(lead) && orgLeadAllowed(lead))) break;
      const next = run.search(/\s/);
      if (next < 0) { run = ''; break; }
      cutTo(next);
    }
    // "Board", "Office" and "Service" are surnames too, but not after an article: "the Conference
    // Board (2020)", "the Foreign Office (2019)" name an organisation (0.7.96; keyed "Board" before).
    const afterArticle = /(?:^|[^\p{L}])(?:the|The)\s+$/u.test(text.slice(Math.max(0, at - 6), at)) &&
      run.split(/\s+/).length >= 2 && /\s(?:Board|Office|Service)$/.test(run);
    if (!run || /[\d_]/.test(run.split(/\s+/)[0]) || !(qualifies(run) || afterArticle)) {
      if (run) countReject('org-narrative:refused');
      continue;
    }
    // "Australian Bureau of Statistics. (1998)": the stop before the year is a reference-list
    // entry's, as orgWithAndName rules for the names with "and" ("U.S." and "Inc." keep theirs).
    const lastWord = /(\S+)\.$/.exec(run)?.[1] ?? '';
    if (rejectIf(/\.$/.test(run) && !/(?:^|\s)(?:[A-Z]\.)+$/.test(run) && !CORPORATE_SUFFIX.test(lastWord), 'org-narrative:entry')) continue;
    if (rejectIf(/(?:\p{Lu}[\p{L}'’-]*\s+(?:and|&)\s+)$/u.test(text.slice(Math.max(0, at - 40), at)), 'org-narrative:after-and')) continue;
    out.push({ start: at, end: m.index + m[0].length, names: [run.replace(/\s+/g, ' ')], yearToken: m[2] });
  }
  return out;
}

const COMMA_LIST_CAP = "\\p{Lu}[\\p{L}'’-]*";
/** The name pattern of commaListOrganisations (needs the `u` flag); shared with the Harvard
 *  reader's ';'-list member shapes. */
export const COMMA_LIST_ORG = `(?:${COMMA_LIST_CAP}[ \\t]+){0,3}${ORG_NOUN_STRICT}[ \\t]+(?:of|for|on)[ \\t]+(?:the[ \\t]+)?`
  + `${COMMA_LIST_CAP}(?:[ \\t]+${COMMA_LIST_CAP})?(?:,[ \\t]*${COMMA_LIST_CAP}(?:[ \\t]+${COMMA_LIST_CAP})?)+,?[ \\t]+(?:and|&)[ \\t]+${COMMA_LIST_CAP}(?:[ \\t]+${COMMA_LIST_CAP})?`;

/**
 * An organisation whose name holds a comma list after "<organisation noun> of/for/on":
 * "Department of Health, Education, and Welfare". The list is the tail of the name, not three
 * people ("Health", "Education", "Welfare"), which both readers read before 0.7.95 (and the
 * Harvard reader dropped in a parenthesis). Narrative "Name (1979)", APA "(Name, 1979)" and
 * Harvard "(Name 1979)"; `start`/`end` span the citation (with its parenthesis when parenthetical).
 */
export function commaListOrganisations(text: string): Array<{ start: number; end: number; name: string; yearToken: string; narrative: boolean }> {
  const out: Array<{ start: number; end: number; name: string; yearToken: string; narrative: boolean }> = [];
  const cap = COMMA_LIST_CAP;
  const name = COMMA_LIST_ORG;
  const forms: Array<[RegExp, boolean]> = [
    [new RegExp(`(?<![\\p{L}.'’-])(${name})[ \\t]*\\([ \\t]*(${YEAR_TOKEN})[ \\t]*\\)`, 'gu'), true],
    [new RegExp(`\\([ \\t]*(${name}),?[ \\t]+(${YEAR_TOKEN})[ \\t]*\\)`, 'gu'), false],
  ];
  for (const [re, narrative] of forms) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      let nm = m[1];
      let start = narrative ? m.index + m[0].indexOf(m[1]) : m.index;
      const lead = nm.split(/\s+/)[0];
      if (/^(?:The|An?)$/.test(lead) || !orgLeadAllowed(lead)) {
        const rest = nm.slice(nm.search(/\s/)).trimStart();
        if (narrative) start += nm.length - rest.length;
        nm = rest;
      }
      if (rejectIf(!new RegExp(`^(?:${cap}[ \\t]+){0,3}${ORG_NOUN_STRICT}\\s`, 'u').test(nm), 'org-comma-list:lead')) continue;
      out.push({ start, end: m.index + m[0].length, name: nm.replace(/\s+/g, ' '), yearToken: m[2], narrative });
    }
  }
  return out;
}

/**
 * Narrative organisation citations with a page or a second year after the year ("World Health
 * Organization (2020, p. 4)", "… (2020a, 2020b)"). The organisation passes read only "Name (2020)",
 * so the readers keyed these on the name's last words ("Organization"; "Control" and "Prevention").
 * Each such citation, and each later year of the same parenthesis with the same author, is re-keyed
 * on the whole organisation; the first one's span starts at the name (consult 2026-12-06, round 4).
 * Positions are offsets in `text`.
 */
export function rekeyQualifiedOrganisations(text: string, citations: DetectedCitation[]): void {
  const qualified = new RegExp(`\\(([ \\t]*${YEAR_TOKEN})[ \\t]*[,;][^()\\n]{1,80}\\)`, 'g');
  const masked = text.replace(qualified, (all: string, y: string) => `(${y})${' '.repeat(all.length - y.length - 2)}`);
  if (masked === text) return;
  const spans: Array<{ start: number; end: number; names: string[] }> = [
    ...narrativeOrganisations(masked),
    ...narrativeOrganisationsWithAnd(masked),
    ...commaListOrganisations(masked).filter((o) => o.narrative).map((o) => ({ start: o.start, end: o.end, names: [o.name] })),
  ];
  const key = (c: DetectedCitation): string => c.authors.map((a) => a.normalized).join(';');
  for (const o of spans) {
    const open = masked.lastIndexOf('(', o.end - 1);
    if (open < o.start || masked.slice(open, o.end) === text.slice(open, o.end)) continue;
    const close = text.indexOf(')', open);
    const first = citations.find((c) => c.citationStyle === 'narrative' && c.position.start >= o.start && c.position.start < open);
    if (!first) continue;
    const authors = o.names.map((n) => ({ ...createParsedAuthor(n), isOrganization: true }));
    const old = key(first);
    if (old === authors.map((a) => a.normalized).join(';')) continue;
    for (const c of citations) {
      if (c !== first && !(c.position.start > open && c.position.start < close && key(c) === old)) continue;
      c.authors = authors.map((a) => ({ ...a }));
      c.type = 'group_full';
      if (c === first) {
        c.position = { start: o.start, end: c.position.end };
        c.raw = text.slice(o.start, c.position.end);
        c.normalized = normalizeCitation(c.raw);
      }
    }
  }
}

/** The organisation author(s) of an organisation-with-"and" run: two when it joins two
 *  organisations (splitTwoOrganisations), else one. */
function organisationAuthors(name: string): ParsedCitationAuthor[] {
  return (splitTwoOrganisations(name) ?? [name]).map((n) => {
    const a = createParsedAuthor(n);
    a.isOrganization = true;
    return a;
  });
}

/**
 * Where a narrative organisation's name starts inside the run `run`: at its first organisation
 * noun when a word before that noun is a title's gerund or a lead word ("Reducing Avoidance
 * Centers for Disease Control and Prevention (2011)": the run's head is the end of a title), else
 * at 0. An organisation name opens with an adjective or a place, never a gerund (d-42f706).
 * Its own article is no lead word: "The President's Council of Advisors ..." and "The North
 * American Society of ..." keep their head (corpus diff 2026-12-06).
 */
export function orgTitleLeadCut(run: string): number {
  const noun = run.search(ORG_NAME_WORD);
  if (noun <= 0) return 0;
  const head = run.slice(0, noun).trim().split(/\s+/).filter((w) => !/^(?:The|An?)$/.test(w));
  return head.some((w) => /^\p{Lu}\p{Ll}+ing$/u.test(w) || (/^\p{Lu}/u.test(w) && isLeadWord(w))) ? noun : 0;
}

function orgWithAndName(name: string, narrative = false): string | null {
  let t = name.trim();
  // A trailing period is the entry's own full stop ("… and Prevention. (2020)."); "U.S." keeps it.
  // A narrative citation never has it: "… and Prevention. (2020)" is a reference-list entry, which
  // v0.7.91 did not detect either (corpus diff, 0.7.92 QA). A company form ("… Inc.") keeps it.
  const lastWord = /(\S+)\.$/.exec(t)?.[1] ?? '';
  if (/\.$/.test(t) && !/(?:^|\s)(?:[A-Z]\.)+$/.test(t) && !CORPORATE_SUFFIX.test(lastWord)) {
    if (narrative) return null;
    t = t.slice(0, -1);
  }
  if (/\n[ \t]*\r?\n/.test(t)) return null;
  for (const m of t.matchAll(/(\S+)\.\s/g)) if (!/^(?:[A-Z]\.)*[A-Z]$/.test(m[1]) && !CORPORATE_SUFFIX.test(m[1]) && !ORG_ABBREV.test(m[1])) return null;
  const lead = t.split(/\s+/)[0] ?? '';
  if (/[\d_]/.test(lead)) return null;
  const before = t.slice(0, t.search(/\s+and\s+/));
  const after = t.slice(t.search(/\s+and\s+/)).replace(/^\s+and\s+/, '');
  if (narrative) {
    const lines = before.split(/\r?\n/);
    if (lines.length > 1 && lines[lines.length - 1].trim().split(/\s+/).length === 1
      && !new RegExp(`\\b${ORG_FUNCTION_WORD}$`).test(lines[lines.length - 2].trim())) return null;
  }
  if (splitTwoOrganisations(t)) return orgLeadAllowed(lead) ? t : null;
  // The organisation noun after "and" closing a name of two words or more before it:
  // "Substance Abuse and Mental Health Services Administration" (d-15992a). One word before "and"
  // is enough when the words after it, two or more, end in an organisation noun no surname ends
  // in (ORG_NOUN_STRICT): "Food and Agriculture Organization", "Food and Drug Administration"
  // (0.7.95; before, keyed "Organization" alone and dropped from a ';' list). The rare person
  // co-authoring with an organisation ("Smith and Social Security Administration") is read as one
  // organisation, no worse than the last word it was keyed on before.
  const beforeWords = before.trim().split(/\s+/).length;
  if (!ORG_NAME_WORD.test(before) && (beforeWords >= 2
    ? new RegExp(`(?:${ORG_NAME_WORD.source})$`).test(after.trim())
    : after.trim().split(/\s+/).length >= 2 && new RegExp(`(?:^|\\s)${ORG_NOUN_STRICT}$`).test(after.trim()))) {
    return orgLeadAllowed(lead) ? t : null;
  }
  // The organisation noun must be followed, before "and", by a function word ("Centers for …",
  // "Department of …"): a noun followed only by capitalised words may be a person's surname
  // ("Social Service Smith and Jones (2020)"; consult 2026-12-03, Sonnet, reproduced).
  const nounAt = before.search(ORG_NAME_WORD);
  if (nounAt < 0 || !new RegExp(`\\s${ORG_FUNCTION_WORD}\\s`).test(before.slice(nounAt))) return null;
  return orgLeadAllowed(lead) ? t : null;
}

// A trailing in-paren QUALIFIER after the year of a NARRATIVE citation. Two
// forms, because two style families write the page locator differently:
//   APA           "Teple (1949, p. 153)", "Slovic and Fischhoff (1977, Experiment 3)"
//   AOM / Chicago "Teple (1949: 153)", "Keltner et al. (2003: 268-269)"
// Every narrative pattern anchors on the closing paren immediately after the
// year, so an untolerated qualifier does not degrade the match - it destroys it.
//
// Measured 2026-09-01 across the 18-paper iterate corpus (regression testing
// cycle 9): the colon form was detected by NONE of the five narrative patterns,
// and 11 of the 83 remaining in-text recall misses are exactly this shape, in
// amj_1, annals_2 and annals_3 - 13% of all remaining recall loss from one gap.
//
// Worse, and this one is a WRONG VALUE rather than a missing one:
// mixedListEtAlNarrative and multiAuthorAndNarrative carried NO tolerance at all,
// not even the APA comma form the other three had. So "Ferris, Liden, Munyon,
// Summers, Basik, and Buckley (2009, p. 1397)" fell through to singleNarrative and
// was mis-keyed to the LAST author - reported as Buckley (2009). A citation
// attributed to the wrong first author resolves to the wrong reference, or to
// none, so an honest manuscript is accused of an unmatched citation.
//
// The colon branch requires a DIGIT after the colon, mirroring the rule already
// used by the ';'-bundle splitter, so a real "Author: Title" or an institutional
// "ACRONYM: Name" cannot be swallowed. tests/narrativeColonPageLocator.test.ts
// asserts that control alongside the APA-comma and bare-year controls.
// A qualifier is a PAGE or a NOTE - never a YEAR LIST. The comma branch refuses
// a qualifier that opens with a bare year followed by ',' or ')', because that is
// the multi-year shape "(2018, 2019, 2020)" that sameAuthorMultiYearNarrative
// owns, emitting one citation per year at its own narrow window. Without the
// refusal, the narrative pattern matches the whole list as ONE citation whose span
// strictly CONTAINS those siblings, and the de-overlap pass then drops every
// sibling - turning three citations into one. (Caught by
// tests/multiAuthorMultiYearNarrative.test.ts the moment the qualifier reached
// multiAuthorAndNarrative; it is the same containment hazard the emitAllBundleYears
// comment describes, reached from the other direction.)
// 0.7.95: the note is NARRATIVE_TAIL (citationShapeMask), shared with the Harvard reader. It
// stops at a blank line, a sentence end, an inner bracket or ';', and takes the rest of a ';'
// list ("Lee (2001; Kim, 2005)"), whose members addCitation cuts off the narrative span.
const NARRATIVE_QUALIFIER = NARRATIVE_TAIL;

// The YEAR slot of a citation. Three forms, and all three are load-bearing:
//   1999 / 1999a   an ordinary year, optionally lettered when one author has
//                  several works in it
//   n.d. / n.d.a   an UNDATED source - the lettered form is standard APA and AOM
//                  when one author has several undated works, exactly as 2019a is
//                  for dated ones
//   in press       accepted, not published yet
//
// This module's header has advertised "Special dates (n.d., in press)" since it
// was written. Measured 2026-09-01 across 8 citation shapes (regression testing
// cycle 9): "in press" was detected in exactly ONE of them, and "n.d.a"/"n.d.b" in
// NONE. A citation the library claims to support and silently does not detect is a
// recall loss with a documentation claim on top of it - the header comment was not
// evidence, and is not evidence now either; tests/nonNumericYearParity.test.ts is.
//
// Corpus incidence: 5 "in press" citations across annals_2 and annals_4, 2
// "n.d.a"/"n.d.b" in annals_3, every one of them scored as a recall miss.
//
// Used ONLY by the patterns that already admitted n.d. The bare-year forms that
// carry no comma before the year ("(Smith 2020)") and the multi-year lists keep a
// numeric-only year on purpose: a two-word "in press" there would let ordinary
// prose - "(as noted in press releases)" - pose as a citation.
const YEAR_TOKEN = String.raw`\d{4}[a-z]?|${UNDATED}|${IN_PRESS}`;

// Connectors for the ';'-bundle member matchers in detectCitations. A member of
// "(Lee, 2001; Smith and Jones, 2008)" was dropped: those matchers took only "&"
// between authors and only ", " before the year, while the same citation on its
// own was found (SaneCite report, 2026-11-17). They now take "&" or "and"
// (optionally after a comma) and a comma or a plain space before a numeric year,
// the forms the standalone patterns already accept.
const BUNDLE_AND = '(?:\\s*&\\s*|\\s+and\\s+)';
const BUNDLE_YEAR_SEP = '(?:\\s*,\\s*|\\s+(?=\\d{4}))';

/**
 * A label before a colon ("MAPLE: Takami, 2019", "groopM: Imelfort et al., 2014") names a tool,
 * not the author. When what follows the label is a person-author citation, return that rest;
 * otherwise null, so "KNAW: Royal Dutch Academy …, 2018" stays an acronym-colon organisation.
 * One test for a ';'-bundle member and a lone parenthesis (d-dd6437, d-5ab615). Case-sensitive.
 */
const LABEL_BEFORE_COLON = /^[\p{L}\d][\p{L}\d\-]*(?:\s+[\p{L}\d][\p{L}\d\-]*){0,2}\s*:\s+(?=\p{Lu})/u;
// A person author list: one name, a comma list, a closing "& Name" / "and Name", or "et al."
// ("Vikodak: Nagpal, Haque, & Mande, 2016" has three; d-dd6437).
const PERSON_AUTHOR_LIST =
  String.raw`${INITIAL_PREFIX}${COMPOUND_SURNAME}(?:\s*,\s*${INITIAL_PREFIX}${COMPOUND_SURNAME})*(?:\s*,?\s+et\s*\.?\s*al\.?|\s*,?${BUNDLE_AND}${INITIAL_PREFIX}${COMPOUND_SURNAME})?`;
const LABELLED_PERSON_REST = new RegExp(
  String.raw`^${PERSON_AUTHOR_LIST}\s*,\s*(?:${YEAR_TOKEN})(?:\s*,\s*\d{4}[a-z]?)*$`,
);
/** A ';'-bundle member that is nothing but a person citation, the year after a comma or a space. */
const PERSON_MEMBER = new RegExp(
  String.raw`^${PERSON_AUTHOR_LIST}${BUNDLE_YEAR_SEP}(?:${YEAR_TOKEN})(?:\s*,\s*\d{4}[a-z]?)*$`,
);
/** A member after prose no lead-in list names reads as a citation from the cut on (d-dd6437). */
function isPersonMember(rest: string): boolean {
  if (!PERSON_MEMBER.test(rest)) return false;
  const first = rest.split(/[\s,&]/)[0];
  return !COMMON_NON_AUTHOR_WORDS.has(first.toLowerCase()) && !isMonthName(first) && !isSentenceConnector(first);
}
function labelledPersonRest(citeText: string): string | null {
  const label = LABEL_BEFORE_COLON.exec(citeText);
  if (!label) return null;
  const rest = citeText.slice(label[0].length);
  return LABELLED_PERSON_REST.test(rest) ? rest : null;
}

// Comprehensive APA 7 citation patterns
const CITATION_PATTERNS = {
  // ============ PARENTHETICAL PATTERNS ============
  
  // Single author: (Smith, 2020) or (Smith, 2020a) or (Smith, n.d.) or (Smith, in press)
  // Optional leading signal-phrase prefix ("e.g.,", "see", "cf.", etc.)
  // Optional leading initial(s) ("S. Lee, 2020").
  singleParenthetical: new RegExp(
    `\\(\\s*(?:${SIGNAL_PREFIX})?${INITIAL_PREFIX}(${COMPOUND_SURNAME})\\s*,\\s*(${YEAR_TOKEN})\\s*\\)`,
    'gi',
  ),

  // Organizational / multi-word author parenthetical: (R Core Team, 2019),
  // (Open Science Collaboration, 2015). 2-6 whitespace-joined capitalized tokens
  // followed by ", year". NO `i` flag — the [A-Z] anchor in ORG_CAP_TOKEN must
  // hold so lowercase prose can't lead the run. The leading-token prose guard
  // (orgLeadAllowed) in the consumer drops "Capitalized-prose-word + Surname"
  // residue. Runs AFTER singleParenthetical so a single/compound surname is
  // always preferred. Cycle 4 (APA-ORG-AUTHOR).
  orgMultiWordParenthetical: new RegExp(
    `\\(\\s*(?:${SIGNAL_PREFIX})?(${ORG_AUTHOR})\\s*,\\s*(${YEAR_TOKEN})\\s*\\)`,
    'g',
  ),

  // Single with page: (Smith, 2020, p. 15) or (Smith, 2020, pp. 15-20)
  singleWithPage: new RegExp(
    `\\(\\s*${INITIAL_PREFIX}(${SURNAME_LASTNAME})\\s*,\\s*(\\d{4}[a-z]?)\\s*,\\s*(pp?\\.\\s*[\\d–\\-]+)\\s*\\)`,
    'gi',
  ),
  
  // Two authors parenthetical: (Smith & Jones, 2020) - uses ampersand.
  // Optional initial prefix on each surname for disambiguation (S. Lee &
  // Feeley, 2018 / M. D. Lee & Wagenmakers, 2013).
  twoAuthorParenthetical: new RegExp(
    `\\(\\s*(?:${SIGNAL_PREFIX})?${INITIAL_PREFIX}(${COMPOUND_SURNAME})\\s*&\\s*${INITIAL_PREFIX}(${COMPOUND_SURNAME})\\s*,\\s*(${YEAR_TOKEN})\\s*\\)`,
    'gi',
  ),
  
  // Two authors with page: (Smith & Jones, 2020, p. 15)
  twoAuthorWithPage: new RegExp(
    `\\(\\s*${INITIAL_PREFIX}(${SURNAME_LASTNAME})\\s*&\\s*${INITIAL_PREFIX}(${SURNAME_LASTNAME})\\s*,\\s*(\\d{4}[a-z]?)\\s*,\\s*(pp?\\.\\s*[\\d–\\-]+)\\s*\\)`,
    'gi',
  ),
  
  // Multi-author parenthetical (3-6 authors): "(Hoffrage, Hertwig, & Gigerenzer,
  // 2000)", "(Bosco, Aguinis, Field, Pierce, & Dalton, 2016)". APA 6 / many
  // psychology papers list all authors instead of using "et al."; APA 7 mandates
  // et al. for 3+. The classifyCitation helper collapses 3+ authors → et_al
  // automatically; this pattern just needs to capture them.
  multiAuthorParenthetical: new RegExp(
    `\\(\\s*(${COMPOUND_SURNAME}(?:,\\s+${COMPOUND_SURNAME}){1,5})\\s*,?\\s*&\\s*(${COMPOUND_SURNAME})\\s*,\\s*(${YEAR_TOKEN})\\s*\\)`,
    'g',
  ),

  // Mixed-list with trailing et al. (APA 7 same-year disambiguator):
  // "(Bartoš, Maier, Wagenmakers, et al., 2022)", "(Maier, Bartoš, et al.,
  // 2022)". Used when two refs share first author + year and need 2+ named
  // authors before collapsing the rest to et al.
  // The `g` flag without `i` is intentional — case-insensitive matching would
  // let the [A-Z] requirement collapse and accept lowercase first letters
  // ("reanalysis, Bartoš, …" — the first \b match position is at "r"
  // unless capitalization is strictly enforced).
  mixedListEtAlParenthetical: new RegExp(
    `\\(\\s*(${COMPOUND_SURNAME}(?:,\\s+${COMPOUND_SURNAME}){1,5})\\s*,?\\s+et\\s*\\.?\\s*al\\.?\\s*,?\\s*(${YEAR_TOKEN})\\s*\\)`,
    'g',
  ),

  // Mixed-list narrative form: "Bartoš, Maier, Wagenmakers, et al. (2022)".
  // Same disambiguator pattern but with the year in trailing parens rather
  // than the whole thing in parens.
  mixedListEtAlNarrative: new RegExp(
    `${NAME_START}(${COMPOUND_SURNAME}(?:,\\s+${COMPOUND_SURNAME}){1,5})\\s*,?\\s+et\\s*\\.?\\s*al\\.?\\s+\\((${YEAR_TOKEN})${NARRATIVE_QUALIFIER}\\)`,
    'g',
  ),

  // Multi-author narrative with "and" (APA 6 / older style): "Hart, Lane, and
  // Chinn (2018)", "Arkes, Wortmann, Saville, and Harkness (1981)". 2-5
  // named authors with "and" before the last. classifyCitation collapses
  // 3+ authors → 'et_al'. Cycle 15. Without `i` flag — same reason as
  // mixedListEtAlNarrative (cycle 13): `\b` would otherwise start matches
  // at lowercase words preceding the real author list.
  multiAuthorAndNarrative: new RegExp(
    `${NAME_START}(${COMPOUND_SURNAME}(?:,\\s+${COMPOUND_SURNAME}){1,5})\\s*,?\\s+(?:and|&)\\s+(${COMPOUND_SURNAME})\\s+\\((${YEAR_TOKEN})${NARRATIVE_QUALIFIER}\\)`,
    'g',
  ),

  // Et al. parenthetical: (Smith et al., 2020) - handles common errors
  // Handles: et al., et al, et. al., etal., Et Al., ET AL.
  // Optional leading signal-phrase prefix (cycle 14).
  etAlParenthetical: new RegExp(
    `\\(\\s*(?:${SIGNAL_PREFIX})?(${SURNAME_LASTNAME})\\s*,?\\s+et\\s*\\.?\\s*al\\.?\\s*,?\\s*(${YEAR_TOKEN})\\s*\\)`,
    'gi',
  ),

  // ============ HARVARD NO-COMMA PATTERNS (B34) ============
  // Some Harvard / British style guides drop the comma between author and year:
  //   (Smith 2020), (Smith and Jones 2020), (Smith et al. 2020)
  // These patterns require the parens to wrap ONLY the citation (no leading
  // text, no trailing extras besides optional whitespace) so we don't over-
  // match constructions like "(see Figure 2020)" or "(model 2020 baseline)".

  // Single author Harvard no-comma: (Smith 2020) or (Smith 2020a)
  // ALSO accidentally matches "(January 2023)" / "(April 2023)" date references —
  // the consumer filters via isMonthName() before adding the detection.
  singleParentheticalHarvardNoComma: new RegExp(
    `\\(\\s*(${COMPOUND_SURNAME})\\s+(\\d{4}[a-z]?)\\s*\\)`,
    'g',
  ),

  // Two authors Harvard no-comma (uses "and" or "&"): (Smith and Jones 2020) /
  // (Smith & Jones 2020) — the ampersand no-comma form is also valid Harvard.
  twoAuthorParentheticalHarvardNoComma: new RegExp(
    `\\(\\s*(${SURNAME_LASTNAME})\\s+(?:and|&)\\s+(${SURNAME_LASTNAME})\\s+(\\d{4}[a-z]?)\\s*\\)`,
    'g',
  ),

  // Three to six authors, Harvard no-comma: (Smith, Brown, & Jones 2020) /
  // (Smith, Brown and Jones 2020). The two-author and single no-comma forms were
  // found and this one alone was not (SaneCite report follow-up, 2026-11-18).
  multiAuthorParentheticalHarvardNoComma: new RegExp(
    `\\(\\s*(${COMPOUND_SURNAME}(?:,\\s+${COMPOUND_SURNAME}){1,5})\\s*,?\\s*(?:&|\\band)\\s+(${COMPOUND_SURNAME})\\s+(\\d{4}[a-z]?)\\s*\\)`,
    'g',
  ),

  // Et al. Harvard no-comma: (Smith et al. 2020)
  etAlParentheticalHarvardNoComma: new RegExp(
    `\\(\\s*(${SURNAME_LASTNAME})\\s+et\\s*\\.?\\s*al\\.?\\s+(\\d{4}[a-z]?)\\s*\\)`,
    'gi',
  ),

  // Et al. with page: (Smith et al., 2020, p. 15)
  etAlWithPage: new RegExp(
    `\\(\\s*(${SURNAME_LASTNAME})\\s+et\\s*\\.?\\s*al\\.?\\s*,\\s*(\\d{4}[a-z]?)\\s*,\\s*(pp?\\.\\s*[\\d–\\-]+)\\s*\\)`,
    'gi',
  ),
  
  // ============ NARRATIVE PATTERNS ============
  
  // Single author narrative: Smith (2020). A trailing in-paren qualifier after the
  // year — "Smith (2020, p. 12)", "Slovic and Fischhoff (1977, Experiment 3)" — is
  // optional and ignored (same `(?:,\s*[^)]+)?` tolerance the et-al narrative already
  // has; without it the closing-paren anchor fails and the citation is missed).
  // (regression testing cycle 7, chen — R-0177 Sonnet deep audit.)
  singleNarrative: new RegExp(
    `${NAME_START}(${COMPOUND_SURNAME})\\s+\\((${YEAR_TOKEN})${NARRATIVE_QUALIFIER}\\)`,
    'g',
  ),

  // Two authors narrative: Smith and Jones (2020) - uses "and". Trailing in-paren
  // qualifier after the year is optional and ignored (see singleNarrative).
  // Two-author narrative: "Smith and Jones (2020)" / "Wang & Benbasat (2007)".
  // The connector accepts BOTH "and" and "&" — the ampersand form is common in
  // narrative citations too, and the parenthetical patterns (twoAuthorParenthetical)
  // already accept `&`. Before this, only literal "and" matched, so "Wang &
  // Benbasat (2007)" fell through to singleNarrative and was mis-keyed to the LAST
  // author ("Benbasat") instead of first-author "Wang" (regression testing cycle
  // 9, annals_1 — a Glikson & Woolley trust-in-AI review that uses "&" narratively
  // throughout: Möhlmann & Zalmanson, Wang & Benbasat, Komiak & Benbasat, …).
  twoAuthorNarrative: new RegExp(
    `${NAME_START}(${COMPOUND_SURNAME})\\s+(?:and|&)\\s+(${COMPOUND_SURNAME})\\s+\\((${YEAR_TOKEN})${NARRATIVE_QUALIFIER}\\)`,
    'g',
  ),
  
  // Et al. narrative: Smith et al. (2020). Optional trailing page or note inside
  // the parens: "Brandt et al. (2014, p. 218)", "Smith et al. (2020, Experiment 3)".
  // First author is COMPOUND_SURNAME (not plain SURNAME_LASTNAME) so a multi-word
  // PARTICLE surname is captured whole: "de Visser et al. (2017)", "Ben Mimoun et
  // al. (2012)", "Von Der Pütten et al. (2010)". Before this, SURNAME_LASTNAME
  // dropped the particle and keyed the citation on the last name-part ("visser",
  // "mimoun", "putten"), so it never matched its reference (regression testing
  // cycle 9, annals_1 — Dutch/Arabic/German particle surnames throughout).
  etAlNarrative: new RegExp(
    `${NAME_START}(${COMPOUND_SURNAME})(?:\\s+et\\s*\\.?\\s*al\\.?|${GLUED_ET_AL})\\s+\\((${YEAR_TOKEN})${NARRATIVE_QUALIFIER}\\)`,
    'g',
  ),

  // Same-author multi-year NARRATIVE: "McCullough et al. (1997, 1998)", "Bishop
  // (2019, 2020)", "Werth and Strack (2001, 2003)". The narrative analog of
  // `sameAuthorMultiYear` (which handles the PARENTHETICAL "(Bishop, 2019, 2020)").
  // The et-al / single / two-author narrative patterns each accept an OPTIONAL
  // trailing in-paren qualifier (`(?:,\s*[^)]+)?`) that ignores "(1997, p. 12)" /
  // "(2020, Experiment 3)" — but that same tolerance SWALLOWS a genuine second
  // YEAR ("(1997, 1998)"), emitting only the first year and dropping the rest
  // (regression testing cycle 7 TC-I, chan McCullough — R-0177 Sonnet audit).
  // This pattern fires FIRST on a PURE year-list (2+ comma-separated years, no
  // page/note token), emitting one citation per year at a distinct position
  // window (mirroring the parenthetical loop). group 1 = first surname; group 2 =
  // the connector (` et al.` / ` and <Surname>` / empty); group 3 = the year list.
  // A non-year qualifier (`p. 12`, `Experiment 3`) does NOT match group 3, so the
  // existing single/two/et-al narrative loops keep owning the qualifier case.
  // group 1 = the leading author list (one surname, OR a comma-separated run of
  //   2+ surnames — "de Melo, Marsella" — for the explicit multi-author form).
  // group 2 = the connector: " et al." | " and/&  <LastSurname>" (with an optional
  //   Oxford comma before the connector, "…, & Gratch") | empty.
  // group 3 = the pure year list (2+ years).
  // TC-MULTIYEAR-NARRATIVE-MULTIAUTHOR (regression testing 2026-07-04): before,
  // group 1 was a SINGLE surname, so "de Melo, Marsella, & Gratch (2016, 2017)" did
  // not match at "de Melo" (the ", Marsella, &…" tail was neither an et-al nor an
  // "and <Surname>" connector) and instead matched at the LAST author "Gratch",
  // mis-keying both year siblings to gratch. group 1 now admits the comma list and
  // the handler splits it, so the citation keys on the FIRST author (de melo).
  sameAuthorMultiYearNarrative: new RegExp(
    `${NAME_START}(${COMPOUND_SURNAME}(?:\\s*,\\s*${COMPOUND_SURNAME})*)` +
      `(\\s+et\\s*\\.?\\s*al\\.?|\\s*,?\\s*(?:and|&)\\s+${COMPOUND_SURNAME})?` +
      `\\s+\\(((?:\\d{4}[a-z]?)(?:\\s*,\\s*\\d{4}[a-z]?)+)${NARRATIVE_TAIL}\\)`,
    'g',
  ),

  // UNPARENTHESIZED multi-author narrative with a bare comma-year, followed by a
  // reporting verb:
  //
  //   "In a meta-analysis of 32 studies, Fox, (Grace) Ahn, Janssen, Yeykelis,
  //    Segovia, & Bailenson, 2015 found that when avatars were presented…"
  //
  // The year carries NO parentheses, so every narrative pattern above (which anchor
  // on `\(year\)`) misses it and the citation was never detected at all — annals_1,
  // R-0177 Sonnet audit (the "Fox" finding), regression testing 2026-08-04.
  //
  // DELIBERATELY TIGHT, because "Surname, YYYY" in running prose is overwhelmingly
  // NOT a citation. Measured over the 18-paper corpus body text (reference lists
  // excluded): a loose `Surname, YYYY` rule fires 42 times to catch this ONE real
  // citation — ~2% precision, matching country-year pairs ("Poland, 2015"), date
  // ranges ("Italy, 1992-"), and multi-line parenthetical spillover. This pattern
  // instead requires ALL of:
  //   1. an explicit list of >=3 comma-separated capitalized surnames,
  //   2. a final "& Surname" connector (the multi-author shape),
  //   3. a bare `, YYYY`, and
  //   4. an immediately-following REPORTING VERB.
  // With those four, it scores 1 hit / 1 true positive / 0 false positives on the
  // same corpus. If this ever needs loosening, re-measure precision first — the
  // over-detection risk here is far larger than the recall gain.
  bareYearMultiAuthorNarrative: new RegExp(
    `${NAME_START}(${COMPOUND_SURNAME}(?:\\s*,\\s*${COMPOUND_SURNAME}){1,})\\s*,\\s*&\\s*(${COMPOUND_SURNAME})` +
      `\\s*,\\s*(\\d{4}[a-z]?)\\s+` +
      `(?:found|showed|shows|demonstrated|demonstrates|reported|reports|argued|argues|` +
      `noted|notes|observed|observes|concluded|concludes|suggested|suggests|examined|` +
      `examines|proposed|proposes|revealed|reveals|documented|documents|established)\\b`,
    'g',
  ),

  // Et al. narrative with the FULL reference inlined in square brackets:
  // "McCullough et al. [McCullough, M. E., Worthington, E. L., & Rachal, K. C.
  // (1997). Interpersonal Forgiving… 73(2), 321-336.] demonstrated…". An unusual
  // form (a narrative et-al lead-in whose bracket spells out the whole reference)
  // seen in chan_feldman_2025_cogemo's abstract (TC-J, regression testing cycle
  // 8, R-0177 Sonnet audit). The bracket opener is TIGHTLY anchored — it must begin
  // with an author-list token `Surname, X.` (surname, comma, initial+dot) — so it
  // can never fire on an editorial bracket (`[Note: …]`, `[sic]`), a numeric
  // citation (`[12]`), or a bracketed quote. group 1 = the lead-in surname; group 2
  // = the FIRST year inside the bracket (the reference's publication year).
  etAlBracketedInlineRef: new RegExp(
    `${NAME_START}(${SURNAME_LASTNAME})\\s+et\\s*\\.?\\s*al\\.?\\s+` +
      `\\[${SURNAME_LASTNAME},\\s*[A-Z]\\.[^\\]]*?\\((\\d{4}[a-z]?)\\)`,
    'g',
  ),

  // Possessive single: Smith's (2020) study
  possessiveSingle: new RegExp(
    `${NAME_START}(${SURNAME_LASTNAME})['’']s\\s+\\((${YEAR_TOKEN})\\)`,
    'g',
  ),

  // Possessive two authors: Smith and Jones's (2020) / Wang & Benbasat's (2007)
  possessiveTwoAuthor: new RegExp(
    `${NAME_START}(${SURNAME_LASTNAME})\\s+(?:and|&)\\s+(${SURNAME_LASTNAME})['’']s\\s+\\((${YEAR_TOKEN})\\)`,
    'g',
  ),

  // Possessive et al.: Smith et al.'s (2020) study
  possessiveEtAl: new RegExp(
    `${NAME_START}(${SURNAME_LASTNAME})\\s+et\\s*\\.?\\s*al\\.?['’']s\\s+\\((${YEAR_TOKEN})\\)`,
    'g',
  ),

  // And colleagues: Smith and colleagues (2020) or Smith & colleagues (2020)
  // Must match before two-author narrative pattern
  andColleagues: new RegExp(
    `${NAME_START}(${SURNAME_LASTNAME})\\s+(?:and|&)\\s+colleagues\\s+\\((${YEAR_TOKEN})\\)`,
    'g',
  ),

  // With colleagues: Smith with colleagues (2020)
  withColleagues: new RegExp(
    `${NAME_START}(${SURNAME_LASTNAME})\\s+with\\s+colleagues\\s+\\((${YEAR_TOKEN})\\)`,
    'g',
  ),
  
  // ============ GROUP/ORGANIZATION PATTERNS ============
  
  // Full name with abbreviation: (World Health Organization [WHO], 2020).
  // The name char class includes hyphen / apostrophe / period so a hyphenated or
  // compound organization name parses ("Collaborative Open-science REsearch
  // [CORE], 2020"). Without the hyphen the name run broke at "Open-science" and
  // the whole group citation was missed (xiao_2021 / APA-ORG-AUTHOR cycle 4).
  groupWithAbbrev: new RegExp(String.raw`\(\s*([A-Z][A-Za-z\s&.'’-]+)\s*\[([A-Z]{2,})\]\s*,\s*(\d{4}[a-z]?|${UNDATED})\s*\)`, 'g'),
  
  // Abbreviation only: (WHO, 2020) or (CDC, 2020)
  groupAbbrevOnly: new RegExp(String.raw`\(\s*([A-Z]{2,})\s*,\s*(\d{4}[a-z]?|${UNDATED})\s*\)`, 'g'),

  // NARRATIVE abbreviation: "JASP (2023)", "WHO (2020)" — an ALL-CAPS acronym author
  // with the year in trailing parens (the narrative analogue of groupAbbrevOnly). The
  // consumer gates this on the known-org allowlist (ORGANIZATION_ABBREVIATIONS) so it
  // CANNOT fire on inline technical acronyms like "(SDE)", "(SIR)", "(ODE)" + a year,
  // which is exactly the corpus-wide false-positive risk that kept the bare all-caps
  // narrative form deferred. (regression testing cycle 7, collabra JASP — R-0177.)
  narrativeAbbrev: new RegExp(String.raw`\b([A-Z]{2,})\s+\((\d{4}[a-z]?|${UNDATED})\)`, 'g'),

  // Acronym-colon institutional author: (KNAW: Royal Dutch Academy of Arts and
  // Sciences, 2018). Keyed on the acronym. Name part may contain and/&/commas.
  groupAcronymColon: new RegExp(String.raw`\(\s*(?:(?:e\.g\.|i\.e\.|see)[\s,]+)?([A-Z]{2,})\s*:\s*[A-Z][A-Za-z&,'’.\-\s]+?\s*,\s*(\d{4}[a-z]?|${UNDATED})\s*\)`, 'g'),
  
  // Full organization name: (World Health Organization, 2020)
  // Matches organizations starting with common prefixes
  groupFullName: new RegExp(String.raw`\(\s*((?:World|American|National|United|International|European|Centers|Federal|British|Canadian|Australian)[A-Za-z\s&]+(?:Organization|Association|Institute|Agency|Foundation|Committee|Council|Department|Bureau|Board|Commission|Center|Centre|Administration|Service|Office))\s*,\s*(\d{4}[a-z]?|${UNDATED})\s*\)`, 'gi'),
  
  // ============ SPECIAL PATTERNS ============
  
  // Secondary source: (Freud, 1923, as cited in Smith, 2020)
  // The name slots stop at a bracket: "[^,]+" ran from every "(" to the next comma, across
  // brackets and lines, and on 400 pages without commas took 50 s (0.7.94, d-1eb858).
  secondarySource: /\(\s*([^,()]+?)\s*,\s*(\d{4}[a-z]?)(?:\s*,\s*\d{4}[a-z]?)*\s*,\s*as\s+cited\s+in\s+([^,()]+?)\s*,\s*(\d{4}[a-z]?(?:\s*,\s*\d{4}[a-z]?)*)\s*\)/gi,
  
  // Multiple citations: (Smith, 2020; Jones, 2019)
  // ... or a lone parenthesis whose citation follows a label and a colon, "(MAPLE: Lee, 2001)"
  // (d-5ab615): the loop reads it as a one-member bundle, through the same label strip, and skips
  // it unless labelledPersonRest accepts it.
  multipleCitations: /\(\s*([^)]+;\s*[^)]+|[^();:]{1,40}:\s+[^();]+)\s*\)/g,

  // Same-author multi-year: "(Bishop, 2019, 2020a, 2020b)", "(Thaler, 1985,
  // 1999)", "(e.g., Dickert et al., 2012, 2015)". One author (optionally with
  // an "et al."), then 2+ comma-separated years. Each year becomes its own
  // citation sharing the author. Cycle 18 (2026-05-26 spot-check audit): the
  // previous `sameAuthorMultipleYears` / `sameAuthorSameYear` patterns were
  // defined but never consumed by any loop, so every bare-year continuation
  // ("2020b", "1999", "2015") was an INTEXT-DETECTION-MISS. This pattern is
  // consumed by an actual loop below. Optional signal prefix ("e.g.,") and
  // optional "et al." are stripped/handled in the loop. The group captures
  // the author, an optional et-al marker, and the full comma-separated year
  // tail; the loop splits the tail on commas. `i` flag for case tolerance.
  sameAuthorMultiYear: new RegExp(
    `\\(\\s*(?:${SIGNAL_PREFIX})?(${COMPOUND_SURNAME})\\s*(,?\\s+et\\s*\\.?\\s*al\\.?)?\\s*,\\s*((?:\\d{4}[a-z]?)(?:\\s*,\\s*\\d{4}[a-z]?){1,8})\\s*\\)`,
    'gi',
  ),
};

// Latin typographic ligatures U+FB00–U+FB06 (ﬀ ﬁ ﬂ ﬃ ﬄ ﬅ ﬆ). pdftotext
// preserves these presentation-form glyphs verbatim, so a reference printed
// "conﬁdent" / "inﬂuence" fails to match its citation. NFD does NOT decompose
// these compatibility ligatures, and an NFKC pass would yield "ſt" (non-ASCII
// LONG S) for U+FB05 — so we use an explicit ASCII map, ported from docpluck's
// normalize.py::decompose_ligatures (cross-project lesson transfer R-0001).
// Shared by BOTH matching gates: normalizeText (here) and normalizeName
// (referenceParser.ts), mirroring docpluck's single-shared-helper design.
const LIGATURE_MAP: Record<string, string> = {
  'ﬀ': 'ff', // ﬀ
  'ﬁ': 'fi', // ﬁ
  'ﬂ': 'fl', // ﬂ
  'ﬃ': 'ffi', // ﬃ
  'ﬄ': 'ffl', // ﬄ
  'ﬅ': 'st', // ﬅ (long-s + t)
  'ﬆ': 'st', // ﬆ
};
const LIGATURE_RE = /[ﬀ-ﬆ]/g;

/**
 * Decompose Latin typographic ligatures (U+FB00–U+FB06) to ASCII. The single
 * shared helper for citelink's text-comparison gates (see LIGATURE_MAP note).
 */
export function decomposeLigatures(text: string): string {
  return text.replace(LIGATURE_RE, (m) => LIGATURE_MAP[m] ?? m);
}

/**
 * The one author-name key, for citation authors and reference authors alike. Until 0.7.91
 * citation authors were keyed by normalizeText (keeps hyphens, ß, ø, æ, ł) and reference
 * authors by this function (drops them), so a consumer comparing the two keys rejected
 * "Rhodes-Purdy" against "rhodespurdy" (debt d-dbcde1). referenceParser's normalizeName
 * delegates here. Typographic hyphens (U+2010, U+2011) go with the ASCII one, and curly
 * apostrophes fold to the ASCII apostrophe.
 */
export function normalizeAuthorName(name: string): string {
  return decomposeLigatures(name.toLowerCase())
    // Remove standalone accent marks (PDF extraction artifacts: Al´os → Alos)
    .replace(/[\u00B4\u02C6\u00A8\u0060\u02DC\u02CA\u02CB]/g, '')
    // Handle special Scandinavian characters that NFD doesn't decompose
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'ae')
    .replace(/ð/g, 'd')
    .replace(/þ/g, 'th')
    .replace(/ł/g, 'l')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')  // Remove accents
    .replace(/['\u2018\u2019\u02BC`]/g, "'") // Normalize apostrophes (straight, curly, modifier)
    .replace(/[.,;:]/g, '')            // Remove punctuation
    .replace(/\s+/g, ' ')              // Normalize spaces
    .replace(/[-\u2010\u2011]/g, '')     // Remove hyphens (ASCII and typographic) for comparison
    .trim();
}

/**
 * Fold the typographic hyphen (U+2010, U+2011) and apostrophe (U+2019, U+02BC) to their ASCII
 * forms when they sit between two letters — inside a name such as "Lewin‐Koh" or "O’Leary".
 * Every surname pattern in the author-year detectors knows only ASCII "-" and "'", so these
 * names stopped the match: the citation was lost, or keyed on its tail ("González" for
 * "Fernández‐González"). One character for one, so every position still indexes the
 * caller's string; a citation's `raw` then shows the ASCII form. Part of debt d-dd6437.
 */
export function foldNameTypography(text: string): string {
  return text
    .replace(/(?<=\p{L})[\u2010\u2011](?=\p{L})/gu, '-')
    .replace(/(?<=\p{L})[\u2019\u02BC](?=\p{L})/gu, "'");
}

/**
 * Normalize text for comparison
 * Removes accents, normalizes spaces and punctuation
 */
export function normalizeText(text: string): string {
  return decomposeLigatures(text.toLowerCase())
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')  // Remove accents
    .replace(/[''`]/g, "'")            // Normalize apostrophes
    .replace(/[.,;:]/g, '')            // Remove punctuation
    .replace(/\s+/g, ' ')              // Normalize spaces
    .trim();
}

/**
 * Normalize citation text for comparison
 * Handles common spacing and punctuation errors
 */
function normalizeCitation(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')              // Normalize multiple spaces
    .replace(/\(\s+/g, '(')            // Remove space after opening paren
    .replace(/\s+\)/g, ')')            // Remove space before closing paren
    .replace(/,\s*/g, ', ')            // Normalize comma spacing
    .replace(/;\s*/g, '; ')            // Normalize semicolon spacing
    .trim();
}

/**
 * Parse year and extract suffix if present
 */
function parseYear(yearStr: string): { year: string; suffix?: string } {
  const match = yearStr.match(/^(\d{4})([a-z])?$/i);
  if (match) {
    return {
      year: match[1],
      suffix: match[2]?.toLowerCase()
    };
  }
  // Handle special cases. The lettered no-date form splits exactly as a lettered
  // year does - "n.d.a" is to "n.d." what "2019a" is to "2019" - so a consumer that
  // keys on (author, year) sees the same shape for both and does not have to learn a
  // second convention.
  const special = readSpecialYear(yearStr);
  if (special) return special;
  return { year: yearStr };
}

// Month names — when a parenthetical like "(January 2023)" or "(April, 2023)"
// is a date reference rather than an author citation, the author-capture
// patterns mis-detect the month as a single-word lastname. Scimeto-
// iterate cycle 11 — chan_feldman_2025_cogemo had "(January 2023)" and
// "(April 2023)" surface as spurious detections after gate enhancement
// (cycle 6). Filtering the captured first-author against this set drops the
// false positives without losing real citations (no academic author has a
// month name as their only lastname).
const MONTH_WORDS = new Set(`${MONTH_NAMES}|${MONTH_ABBREVIATIONS}`.toLowerCase().split('|'));

/** True if the captured "first author" is actually a month name. */
export function isMonthName(str: string): boolean {
  return MONTH_WORDS.has(str.trim().toLowerCase().replace(/\.$/, ''));
}

// Capitalized prose words that are NOT credible surnames — function words,
// document-structure nouns, discourse nouns. Shared by the single-narrative
// guard and the prose-bundled-parenthetical pass so "(Discussion, 2020)" /
// "Section (2020)" can't masquerade as an author citation. Folded into a Set
// (was an inline array in the single-narrative loop).
const COMMON_NON_AUTHOR_WORDS = new Set([
  'the', 'this', 'that', 'these', 'those', 'their', 'there', 'where', 'when',
  'while', 'which', 'what', 'with', 'from', 'into', 'upon', 'about', 'after',
  'before', 'between', 'through', 'during', 'without', 'within', 'among',
  'along', 'across', 'behind', 'beyond', 'under', 'over', 'above', 'below',
  'around', 'toward', 'towards', 'against', 'throughout', 'despite', 'figure',
  'table', 'section', 'chapter', 'study', 'research', 'analysis', 'results',
  'method', 'discussion', 'conclusion', 'introduction', 'abstract', 'however',
  'therefore', 'furthermore', 'moreover', 'nevertheless', 'although', 'whereas',
  'because', 'since', 'unless', 'until', 'while',
]);

// SENTENCE_CONNECTORS, isSentenceConnector and isSurnameConnector live in citationShapeMask, shared
// with the Harvard reader (0.7.95, d-2dcc18).

// Common capitalized prose words that can begin a sentence right before an author
// and are NOT surname particles — e.g. "As de Visser et al. (2017)" where the
// compound-surname first-author pattern (particle-aware) would otherwise swallow
// the leading "As" into "As de Visser". Distinct from SENTENCE_CONNECTORS (which
// guards a whole-string match); this set is consulted only for the FIRST WORD of a
// multi-word compound capture. (regression testing cycle 9.)
const LEADING_NON_NAME_WORDS = new Set([
  'as', 'when', 'while', 'where', 'although', 'though', 'because', 'since', 'if',
  'whereas', 'after', 'before', 'unlike', 'like', 'per', 'following', 'given',
  'in', 'on', 'at', 'by', 'for', 'with', 'from', 'and', 'but', 'or', 'so', 'see',
]);

/** Numbered-item labels that stand before a bare number in prose: "(Image 1750;
 *  mean valence = 8.19)" is a picture-set item, not a citation (measured: 12 IAPS
 *  image numbers in one paper read as citations, 2026-11-18). */
const BARE_NUMBER_LABELS = new Set([
  'image', 'picture', 'photo', 'slide', 'item', 'items', 'stimulus', 'study', 'studies',
  'experiment', 'table', 'figure', 'fig', 'sample', 'wave', 'model', 'version', 'trial',
  'phase', 'step', 'session', 'participant', 'subject', 'room', 'no',
  'number', 'maximum', 'minimum', 'max', 'total', 'range', 'year', 'years',
  'pages', 'chapter', 'section', 'appendix', 'condition', 'group', 'level', 'grade',
  'code', 'id', 'unit', 'scale', 'score', 'class', 'cohort', 'round',
]);
// Not labels, because they are common surnames: Block, Case, Min, Page. "(Block 2005;
// Hammond et al. 1987)" is a corpus citation the label list dropped (2026-11-18).

/** Seasons and prepositions that stand before a year in prose: "(Spring 2008)", "(Until 2010)". */
const NON_AUTHOR_BEFORE_YEAR = new Set([
  'spring', 'summer', 'fall', 'autumn', 'until', 'through', 'throughout', 'during',
  'around', 'circa', 'ca', 'between', 'pre', 'post', 'mid', 'early', 'late',
]);

/**
 * True when the word standing before a BARE year (no comma: "(Since 2008)",
 * "(…; June 2008)", "(Image 1750; …)") is not an author: a date, a prose word,
 * a numbered-item label, a lowercase word, or a "year" no citation can carry.
 * Only the no-comma forms ask this: "(May, 2008)" with a comma is an author
 * named May.
 */
export function isNonAuthorBeforeBareYear(word: string, year?: string): boolean {
  const trimmed = word.trim();
  const w = trimmed.toLowerCase();
  // Lowercase only as a particle before a capitalised surname ("van Dijk 2008").
  if (!/^\p{Lu}/u.test(trimmed) && !/\s\p{Lu}/u.test(trimmed)) return true;
  if (isMonthName(trimmed) || isSentenceConnector(trimmed)) return true;
  if (LEADING_NON_NAME_WORDS.has(w) || BARE_NUMBER_LABELS.has(w) || NON_AUTHOR_BEFORE_YEAR.has(w)) return true;
  if (year !== undefined && /^\d/.test(year)) {
    const y = parseInt(year, 10);
    if (!(y >= 1600 && y <= new Date().getFullYear() + 1)) return true;
  }
  return false;
}

/**
 * A compound surname whose first author admits a leading particle can over-capture
 * a preceding sentence word when the second token is a particle ("As de Visser").
 * If the captured surname is multi-word and its FIRST word is a sentence connector
 * or a common non-name lead-in, strip that word and return the remainder (the real
 * particle surname). If nothing valid remains, return null so the caller skips.
 * A single-word capture, or one whose first word is a real particle / name, is
 * returned unchanged.
 */
function stripLeadingNonNameWord(surname: string): string {
  const s = surname.trim();
  const words = s.split(/\s+/);
  if (words.length < 2) return s;
  const first = words[0].toLowerCase().replace(/\.$/, '');
  const isLeadIn = LEADING_NON_NAME_WORDS.has(first) || SENTENCE_CONNECTORS.has(first);
  // Only strip when the first word is a lead-in AND the SECOND word is a particle
  // (that is exactly the over-capture shape "As de Visser"); a genuine two-part
  // surname whose first word happens to be a lead-in AND is NOT followed by a
  // particle ("Long March 2020"—contrived) is left intact.
  if (isLeadIn) {
    // words has 2 or more non-empty entries here, so the rest is never empty.
    return words.slice(1).join(' ');
  }
  return s;
}

/** Places and groups a sentence names before a citation ("In Spain, Trujillo et al. (2016)"). */
/** A place or group name, never a person's surname at the head of an author list. */
export function isPlaceOrGroup(w: string): boolean {
  return PLACE_OR_GROUP.has(w.trim().toLowerCase());
}

/** Words of the place list that are never a surname: always prose at the head of a list. */
const NEVER_SURNAME_PLACE = new Set([
  'africa', 'america', 'asia', 'europe', 'kingdom', 'states', 'zealand',
  'reviewed', 'adapted', 'modified', 'reprinted', 'translated', 'cited', 'quoted', 'published',
]);

/**
 * Whether the place word `w` at `at` heads a list as prose: always for a word that is no surname
 * ("Reviewed", "States"); for a country, only after a place preposition ("In Spain, Lee (2001,
 * 2003)", "across Germany, Smith, and Lee"). "As shown by Ireland, Smith, and Lee (2001)" names
 * three authors (consult 2026-12-06: 0.7.95's first build dropped Ireland).
 */
export function isProsePlaceAt(text: string, at: number, w: string): boolean {
  const k = w.trim().toLowerCase();
  if (!PLACE_OR_GROUP.has(k)) return false;
  if (NEVER_SURNAME_PLACE.has(k)) return true;
  // The preposition may end the line before ("experiment in\nFrance, Pons and Liegey (2018)"); a
  // blank line between them is a paragraph break.
  return /(?:^|[^\p{L}])(?:in|across|within|throughout|outside|inside|from)(?:[^\S\r\n]+|[^\S\r\n]*\r?\n[^\S\r\n]*)$/iu.test(text.slice(Math.max(0, at - 18), at));
}

const PLACE_OR_GROUP = new Set([
  'africa', 'america', 'asia', 'europe', 'australia', 'austria', 'bangladesh', 'belgium', 'brazil', 'burundi',
  'canada', 'chile', 'china', 'colombia', 'denmark', 'ecuador', 'egypt', 'england', 'ethiopia', 'finland',
  'france', 'germany', 'ghana', 'greece', 'hungary', 'india', 'indonesia', 'iran', 'iraq', 'ireland',
  'israel', 'italy', 'japan', 'kenya', 'korea', 'malawi', 'malaysia', 'mexico', 'netherlands', 'nigeria',
  'norway', 'pakistan', 'peru', 'philippines', 'poland', 'portugal', 'romania', 'russia', 'rwanda',
  'scotland', 'singapore', 'spain', 'sweden', 'switzerland', 'taiwan', 'tanzania', 'thailand', 'turkey',
  'uganda', 'ukraine', 'vietnam', 'wales', 'zambia', 'zealand', 'kingdom', 'states', 'michigan',
  'california', 'texas', 'ontario', 'quebec', 'london', 'beijing', 'weibo', 'twitter', 'facebook',
  'americans', 'asians', 'africans', 'europeans', 'canadians', 'australians', 'norwegians', 'palestinians',
  'israelis', 'germans', 'italians', 'indians', 'mexicans', 'koreans', 'chinese', 'japanese', 'blacks',
  'whites', 'latinos', 'hispanics', 'jews', 'arabs', 'muslims', 'christians',
]);
/** Nouns that close the name of an instrument, study or theory before a citation. */
const NAMED_THING_NOUN = /^(?:survey|inventory|theory|game|model|science|factors?|faces|introduction|ageing|aging|organi[sz]ation|scale|study|questionnaire|test|task|paradigm|project|programme|program|database|dataset|index|report|hypothesis|framework|method|analysis|review)$/i;
const DETERMINER = /^(?:the|their|our|its|his|her|this|that|these|those|a|an)$/i;
const SENTENCE_ADVERB = /^(?:further|furthermore|later|next|again|elsewhere|last|lastly|altogether|also|here|then|now|still|thus|hence|moreover|overall|together|instead|meanwhile|however|therefore|indeed|first|second|third|finally|recently|previously|earlier|subsequently)$/i;
/** Capitalised words that introduce a citation at a sentence start ("Following Tullis, …"). */
const CITING_LEAD = /^(?:following|see|as|like|unlike|per|in|by|from|after|before|contra|cf|also|and|but|whereas|while|although|with|using|for|to)$/i;

/**
 * True when the first of two names before "et al." without a comma is prose, not an author:
 * a place or group ("rural Thailand, Cassar et al."), the noun closing a named instrument or
 * theory ("Inhibition Theory, Keltner et al."), a word glued by a hyphen ("SQ-Short"), or a word
 * after a determiner ("their Introduction") or inside a longer capitalised name ("World Values
 * Survey", "New Zealand"). Otherwise it is the first of two authors ("Murray, Holmes et al.").
 */
export function isProseBeforeEtAl(text: string, start: number, firstToken: string): boolean {
  const w = firstToken.trim();
  if (PLACE_OR_GROUP.has(w.toLowerCase()) || NAMED_THING_NOUN.test(w)) return true;
  // A sentence adverb ("Further, Pytlik et al.", "Relatedly, Robertson et al.").
  if (/^\p{Lu}\p{Ll}+ly$/u.test(w) || SENTENCE_ADVERB.test(w) || LEADING_NON_NAME_WORDS.has(w.toLowerCase())) return true;
  if (start > 0 && text[start - 1] === '-') return true;
  const prev = /(\S+)\s+$/.exec(text.slice(Math.max(0, start - 40), start))?.[1] ?? '';
  if (!prev || /[.!?:;,)\]]$/.test(prev)) return false;
  if (DETERMINER.test(prev)) return true;
  return /^\p{Lu}/u.test(prev) && !CITING_LEAD.test(prev);
}

// Capitalized prose words that legitimately precede a real author inside a
// parenthetical ("(See Smith, 2020)", "(In Tykocinski et al., 2023)") and must
// never lead a multi-word ORG_AUTHOR run — otherwise the run glues the prose
// word onto the surname ("see smith") and the real single-author detection is
// lost in de-overlap. Beyond the signal/connector/common-word sets, these are
// the capitalized lead-ins + document-structure nouns observed before a
// citation. Cycle 4 (APA-ORG-AUTHOR).
const ORG_LEAD_BLOCK = new Set([
  'see', 'as', 'per', 'via', 'cf', 'eg', 'ie', 'ed', 'eds', 'vol', 'no', 'nos',
  'pp', 'fig', 'figs', 'in', 'of', 'for', 'and', 'but', 'compare', 'reviewed',
  'supplementary', 'supporting', 'appendix', 'note', 'notes', 'data', 'panel',
]);

/**
 * True if `firstWord` is a credible LEADING token for an organizational /
 * multi-word author run (i.e. NOT prose, NOT a sentence connector, NOT a
 * document-structure noun, NOT a month). Gates every ORG_AUTHOR detection.
 */
export function orgLeadAllowed(firstWord: string): boolean {
  const w = firstWord.trim().toLowerCase().replace(/[.,]+$/, '');
  if (!w) return false;
  if (ORG_LEAD_BLOCK.has(w)) return false;
  if (SENTENCE_CONNECTORS.has(w)) return false;
  if (COMMON_NON_AUTHOR_WORDS.has(w)) return false;
  if (isMonthName(firstWord)) return false;
  return true;
}

/**
 * Check if a string is an organization abbreviation
 */
function isOrganizationAbbreviation(str: string): boolean {
  return str.toUpperCase() in ORGANIZATION_ABBREVIATIONS || /^[A-Z]{2,}$/.test(str);
}

/**
 * Check if a string looks like an organization name
 */
function isOrganizationName(str: string): boolean {
  const orgKeywords = [
    'organization', 'association', 'institute', 'agency', 'foundation',
    'committee', 'council', 'department', 'bureau', 'board', 'commission',
    'center', 'centre', 'administration', 'service', 'office'
  ];
  const lower = str.toLowerCase();
  return orgKeywords.some(keyword => lower.includes(keyword));
}

/**
 * Create a ParsedCitationAuthor from a raw author string
 */
function createParsedAuthor(raw: string, isEtAl: boolean = false): ParsedCitationAuthor {
  // Drop a parenthesized preferred-name aside that COMPOUND_SURNAME tolerated so the
  // citation could be detected at all ("(Grace) Ahn" -> "Ahn"). It must not survive
  // into `raw` or `normalized`, or the author key would never match the reference's
  // plain surname. See PREFERRED_NAME_ASIDE.
  const trimmed = raw
    .replace(
      new RegExp(
        `\\(\\s*(?!${EDITORIAL_ROLE_WORD}\\s*\\.?\\s*\\))[A-ZÀ-Ÿ][a-zà-ÿā-ž'’-]{1,20}\\s*\\.?\\s*\\)\\s*`,
        'g',
      ),
      '',
    )
    .trim();
  const isOrg = isOrganizationAbbreviation(trimmed) || isOrganizationName(trimmed);

  // Strip a trailing generational suffix (Jr / Sr / II / III / IV) from the
  // normalized key so "Hom Jr" matches the reference "Hom". normalizeText has
  // already lowercased and removed the period, so the suffix is a bare word.
  const normalized = normalizeAuthorName(trimmed).replace(/\s+(?:jr|sr|ii|iii|iv)$/i, '');

  return {
    raw: trimmed,
    normalized,
    isEtAl,
    isOrganization: isOrg,
    abbreviation: isOrganizationAbbreviation(trimmed) ? trimmed.toUpperCase() : undefined
  };
}

/**
 * Classify citation type based on parsed data
 */
function classifyCitation(
  authors: ParsedCitationAuthor[],
  hasSecondary: boolean,
  isMultiple: boolean
): CitationType {
  if (hasSecondary) return 'secondary';
  if (isMultiple) return 'multiple';
  
  // Check for et al.
  if (authors.some(a => a.isEtAl)) return 'et_al';
  
  // Check for organization
  if (authors.length === 1 && authors[0].isOrganization) {
    return authors[0].abbreviation ? 'group' : 'group_full';
  }
  
  // Count non-et-al authors
  const realAuthors = authors.filter(a => !a.isEtAl);
  if (realAuthors.length === 1) return 'single';
  if (realAuthors.length === 2) return 'two_authors';
  
  // 3+ authors without et al. - treat as et al. (APA 7 rule)
  return 'et_al';
}

/**
 * Extract context around citation (100 chars before and after)
 */
function extractContext(text: string, position: number, length: number): string {
  const contextRadius = 100;
  const start = Math.max(0, position - contextRadius);
  const end = Math.min(text.length, position + length + contextRadius);
  return text.slice(start, end);
}

/**
 * Parse author string into array of ParsedCitationAuthor
 */
function parseAuthors(authorString: string): ParsedCitationAuthor[] {
  const authors: ParsedCitationAuthor[] = [];
  
  // Handle "et al." (case-insensitive, various formats)
  // "et al." after a space or a comma, or glued with its full stop ("Schwartzetal."); never the
  // tail of a surname ("Vetal" read as "V et al." before 0.7.95, d-98f418).
  const etAlMatch = authorString.match(/^(.+?)(?:\s*,?\s+et\s*\.?\s*al\.?|\s*,\s*et\s*\.?\s*al\.?|(?<=[a-z]{2})etal\.)$/i);
  if (etAlMatch) {
    authors.push(createParsedAuthor(etAlMatch[1].trim()));
    authors.push(createParsedAuthor('et al.', true));
    return authors;
  }
  
  // Handle "and colleagues" or "& colleagues"
  const colleaguesMatch = authorString.match(/^(.+?)\s+(?:and|&|with)\s+colleagues$/i);
  if (colleaguesMatch) {
    authors.push(createParsedAuthor(colleaguesMatch[1].trim()));
    authors.push(createParsedAuthor('et al.', true)); // Treat as et al.
    return authors;
  }
  
  // Split by "&" or "and" (but not "and" in organization names)
  const parts = authorString.split(/\s*(?:&|(?<![A-Za-z])and(?![A-Za-z]))\s*/i);
  
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.length > 0) {
      authors.push(createParsedAuthor(trimmed));
    }
  }
  
  return authors;
}

/**
 * The page-running-head signature consumed by maskPageRunningHeadYears.
 * Module level so the pattern is compiled once; it carries the `g` flag and is
 * used ONLY with String.replace (never .test), so no lastIndex state leaks
 * between calls (CLAUDE.md gotcha #15).
 */
const RUNNING_HEAD_IN_CITATION =
  /(\([^()]{0,300}?,)(\s*\f[^\S\n]*)((?:19|20)\d{2}[a-z]?)([^\S\n]*\n\s*)((?:19|20)\d{2}[a-z]?)(?=[^\S\n]*(?:[\r\n)\],;:]|$))/g;

/**
 * Every bare year glued to a page-break form feed, used to tell a RECURRING
 * running head from a one-off. Separate from RUNNING_HEAD_IN_CITATION so the two
 * never share `lastIndex`.
 */
const FORM_FEED_GLUED_YEAR = /\f[^\S\n]*((?:19|20)\d{2}[a-z]?)/g;

/**
 * Blank a PAGE RUNNING HEAD that is a bare year and has landed INSIDE a
 * parenthetical citation, so that the year following it -- the real one -- is
 * the one detected.
 *
 * WHY. A journal that prints its volume year as a running head emits that year
 * as its own line immediately after the page-break form feed. When the page
 * break falls between a citation's author list and its year, the extracted text
 * reads (verbatim, AOM Annals 10.5465/annals.2016.0011):
 *
 *   (Green, Tonidandel, & Cortina,<LF><LF><FF>2018<LF><LF>2016).
 *
 * Every parenthetical matcher below takes the FIRST year token after the author
 * list, so this emitted a citation with year 2018 -- a year that appears nowhere
 * in the paper -- and lost the real 2016. For an integrity tool that is the
 * worst failure available: the fabricated citation resolves to no reference, so
 * an honest manuscript is accused of an unmatched citation. Inside a ';'-bundle
 * it is worse still: the member matchers are $-anchored after the year, so the
 * intervening running head made the whole member unmatchable and it was dropped.
 *
 * Measured 2026-09-01 (regression testing cycle 9): 57 bare-year running-head
 * lines survive docpluck 2.4.137's H0_header_banner_strip across the 6 AOM papers
 * in the iterate corpus, so this is systematic for that publisher, not a one-off.
 * Filed upstream too; this guard is citelink's own defence, because citelink is
 * fed text by extractors it does not control.
 *
 * THE RULE, and both halves are load-bearing:
 *   (a) the year is adjacent to a form feed and alone on its line -- that is what
 *       makes it page furniture rather than content; and
 *   (b) another bare year follows it on a later line inside the same parenthetical
 *       -- that is what proves the citation's real year is still to come.
 * Requiring (b) alone would corrupt a legitimate citation split across a page,
 * (Smith,<LF><FF><LF>2016). Requiring (a) alone would corrupt a real multi-year
 * citation, (de Melo, Marsella, & Gratch, 2016, 2017). Both controls are asserted
 * in tests/pageRunningHeadYear.test.ts.
 *
 * The furniture year is replaced by the SAME NUMBER OF SPACES, never deleted, so
 * every `position` this module reports still indexes the caller's own string. An
 * offset-shifting fix here would be invisible to a diff and fatal to any consumer
 * that slices by offset.
 */
export function maskPageRunningHeadYears(text: string): string {
  if (text.indexOf('\u000c') === -1) return text;
  // A running head REPEATS - once per page. A year caught in a genuine
  // mid-citation page split does not. Measured across the 18-paper iterate corpus
  // (2026-09-01): every form-feed-glued bare year occurs at least twice, one
  // distinct value per document, counts 2/13/10/12/10/10, and there are ZERO
  // singletons. Without this test the guard cannot tell furniture from a second
  // REAL year, and silently drops 2016a from '(Author,<LF><LF><FF>2016a<LF><LF>2016b)'.
  const gluedYearCounts = new Map<string, number>();
  for (const m of text.matchAll(FORM_FEED_GLUED_YEAR)) {
    gluedYearCounts.set(m[1], (gluedYearCounts.get(m[1]) ?? 0) + 1);
  }
  return text.replace(RUNNING_HEAD_IN_CITATION, (
    match: string,
    head: string,
    gap: string,
    furniture: string,
    separator: string,
    realYear: string,
  ) => ((gluedYearCounts.get(furniture) ?? 0) >= 2
    ? head + gap + ' '.repeat(furniture.length) + separator + realYear
    : match));
}

/**
 * Blank out page furniture: a whole line that repeats verbatim three or more times, at
 * least two of the copies sitting at a page break (a form feed on that line or within two
 * lines of it): a running header or footer. A paper whose title names a study, "…Replication
 * of Peters et al. (2006) With an...", carries that title as a running header on every page,
 * and each copy was counted as an in-text citation (debt d-5a4c1a). A line must be at least
 * 30 characters and four words long, so a short repeated table cell or a lone "(Smith, 2020)"
 * line is never masked. A line repeated in the body away from page breaks (a table note under
 * three tables) is kept: it is text a reader would count (consult 2026-12-02, finding 1).
 * Text without form feeds is returned unchanged.
 *
 * Length-preserving: every character of the line but its brackets becomes a space, so every
 * offset still indexes the caller's string and bracket matching around the header is unchanged.
 */
export function maskRepeatedPageLines(text: string): string {
  if (text.indexOf('\f') === -1) return text;
  const lines: Array<{ start: number; text: string }> = [];
  // One line per line end; a CRLF is one line end. Read as two, every CRLF blank line became
  // three lines, and a header two lines from its page break counted as away from it (d-0d70df).
  const lineRe = /([^\r\n]*)(?:\r\n|\r|\n|$)/g;
  let m: RegExpExecArray | null;
  while ((m = lineRe.exec(text)) !== null) {
    lines.push({ start: m.index, text: m[1] });
    if (m[0].length === 0) lineRe.lastIndex++;
    if (lineRe.lastIndex > text.length) break;
  }
  // Each line's key and kind are computed once: recomputed per pass, a 10,000-character line cost
  // three normalisations and word splits per pass.
  const keys = lines.map((l) => l.text.trim().replace(/\s+/g, ' '));
  // Four words or more: the key is trimmed with single spaces, so three spaces mean four words.
  const eligible = (k: string): boolean => k.length >= 30 && /^(?:\S+ ){3}/.test(k);
  const nearBreak = (i: number): boolean => {
    for (let d = -2; d <= 2; d++) {
      const l = lines[i + d];
      if (l && l.text.indexOf('\f') !== -1) return true;
    }
    return false;
  };
  // A short running head ("Collabra: Psychology") is furniture too when it repeats three times,
  // one copy at a page break, holds no digit or bracket, ends in no stop or comma, and every copy
  // stands alone between blank lines: kept, its last word was read as the author of an "et al.,
  // 2021)" that opened the next page (d-0d70df). The extraction marks few of its page breaks, so
  // one copy at a marked break is enough. A short body sentence repeated on each page stays text.
  const shortEligible = (k: string): boolean =>
    k.length >= 12 && k.includes(' ') && !/[\d()[\]]/.test(k) && !/[.,;:!?]$/.test(k);
  const blankAt = (i: number): boolean => !lines[i] || !/[^\s\f]/.test(lines[i].text);
  // 0: not a candidate, 1: a long line, 2: a short line. A footer that is the paper's own DOI alone
  // is left to the DOI reader, which never reads the own DOI (ownDoiOfPaper); masked here, a repeated
  // line holding another DOI would hide a real DOI citation (consult 2026-12-06).
  const kinds = keys.map((k) => (eligible(k) ? 1 : shortEligible(k) ? 2 : 0));
  const counts = new Map<string, { n: number; atBreak: number; alone: boolean }>();
  lines.forEach((_l, i) => {
    if (kinds[i] === 0) return;
    const c = counts.get(keys[i]) ?? { n: 0, atBreak: 0, alone: true };
    c.n++;
    if (nearBreak(i)) c.atBreak++;
    if (kinds[i] === 2 && (!blankAt(i - 1) || !blankAt(i + 1))) c.alone = false;
    counts.set(keys[i], c);
  });
  const furniture = (i: number): boolean => {
    const c = counts.get(keys[i]);
    if (!c || c.n < 3) return false;
    return kinds[i] === 1 ? c.atBreak >= 2 : c.atBreak >= 1 && c.alone;
  };
  let out = '';
  let last = 0;
  // Only the copies next to a page break are masked: a body line that happens to repeat the
  // header text elsewhere keeps its citations (consult 2026-12-03, round 2 finding 9).
  for (const [i, l] of lines.entries()) {
    if (kinds[i] !== 0 && furniture(i) && nearBreak(i)) {
      // Brackets stay: a paren split by the page break closed on the header's ")" before the
      // mask, and without it ran on into the next page's citations (full-corpus check, 0.7.91).
      out += text.slice(last, l.start) + l.text.replace(/[^\f()[\]]/g, ' ');
      last = l.start + l.text.length;
      countReject('header:masked-line');
    }
  }
  return last === 0 ? text : out + text.slice(last);
}

/**
 * `true` when the narrative citation at `text[start, end)` has the shape of two table cells,
 * not prose: the author begins its own line, a blank line follows, and the "(year)" stands
 * alone on its line ("Design\n\n(2020)\n\nPoland"). PDF extraction lays a table out one cell
 * per paragraph, so a column heading lands before a lone year whose real author sits
 * elsewhere (debt d-d195a6). Prose split by a blank line keeps its citation ("shown by
 * Peters et al.\n\n(2006) in four studies": text after the year), and so does a split with a
 * page break (form feed) in it.
 */
export function isSplitTableCellCitation(text: string, start: number, end: number): boolean {
  const span = text.slice(start, end);
  if (!/\n[^\S\n]*\r?\n/.test(span) || span.indexOf('\f') !== -1) return false;
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  // Only more author names joined to it may precede it on its line ("Baccini and " before
  // "Sattler"); any other word ("as shown by", a sentence-opening "Following") makes it prose
  // (consult 2026-12-03, round 2 finding 8).
  // A cell that lists items ("Populist radical right; Vote choice; Binary") ends its prefix in
  // a semicolon or colon.
  const before = text.slice(lineStart, start);
  const coAuthors = /^(?:\p{Lu}[\p{L}'\-]*|and|&|et|al\.?|[,\s])*$/u.test(before) && (/^\s*$/.test(before) || /(?:\band\b|&|,)\s*$/.test(before));
  if (!coAuthors && !/[;:]\s*$/.test(before)) return false;
  const after = /^[^\S\n]*(?:\r?\n|$)/.exec(text.slice(end));
  return after !== null;
}

/** The original author of an "as cited in" citation, without the lead-in words or a label
 *  before it: "see Freud" and "MAPLE: Freud" are both "Freud" (consult 2026-12-02, finding 4). */
function originalAuthorName(s: string): string {
  return stripBundleLeadIns(s.trim())
    .replace(/^[\p{L}\d][\p{L}\d\-]*(?:\s+[\p{L}\d][\p{L}\d\-]*){0,2}\s*:\s+(?=\p{Lu})/u, '')
    .trim();
}

/**
 * Main citation detection function
 * Detects all APA 7 style citations in text
 *
 * `rejects`, when given, is filled with a count per reject reason (`AuthorYearRejectCounts`):
 * each candidate a rule dropped is counted once under that rule, so a change in what a rule
 * rejects shows up as a change in its count. The citations returned are the same either way.
 */
export function detectCitations(rawText: string, rejects?: AuthorYearRejectCounts): DetectedCitation[] {
  return withRejectSink(rejects, () => detectApaCitations(rawText));
}

function detectApaCitations(rawText: string): DetectedCitation[] {
  // A bare-year page running head corrupts the year of any citation the page
  // break falls inside -- see maskPageRunningHeadYears. Length-preserving, so
  // every position below still indexes the caller's own string.
  const text = maskCitationShapes(foldNameTypography(maskPageRunningHeadYears(maskRepeatedPageLines(rawText))));
  const citations: DetectedCitation[] = [];
  const processedPositions = new Set<string>();
  // Full-match spans consumed by the same-author multi-year NARRATIVE loop
  // ("McCullough et al. (1997, 1998)"). The single/two/et-al narrative loops
  // that run afterwards would otherwise re-match the same span and emit ONLY
  // the first year at the full span — a duplicate of the per-year siblings this
  // loop already emitted. Each of those three loops skips a match whose start
  // falls inside a consumed span (TC-I, regression testing cycle 8).
  const multiYearNarrativeSpans: Array<{ start: number; end: number }> = [];
  const inMultiYearNarrativeSpan = (pos: number): boolean =>
    multiYearNarrativeSpans.some(s => pos >= s.start && pos < s.end);

  /**
   * Helper to add citation if not already processed
   */
  function addCitation(citation: DetectedCitation): void {
    if (citation.type === 'group_full' && citation.authors.some((a) => !lowerLastWordListed(text, a.raw))) {
      countReject('organisation:lower-last-word-unlisted');
      return;
    }
    // A narrative member of a ';' list inside its parenthesis spans itself ("Lee (2001" in
    // "Lee (2001; Kim, 2005)"), so the next member is not contained in it and dropped.
    if (citation.citationStyle === 'narrative') {
      const end = narrativeMemberEnd(text, citation.position.start, citation.position.end);
      if (end !== citation.position.end) {
        citation.position = { start: citation.position.start, end };
        citation.raw = text.slice(citation.position.start, end);
      }
    }
    if (citation.citationStyle === 'narrative'
      && rejectIf(isSplitTableCellCitation(text, citation.position.start, citation.position.end), 'table-cell:narrative')) return;
    const posKey = `${citation.position.start}-${citation.position.end}`;
    if (!processedPositions.has(posKey)) {
      processedPositions.add(posKey);
      citations.push(citation);
    } else {
      countReject('duplicate:position');
    }
  }
  
  let match: RegExpExecArray | null;
  
  // ============ SECONDARY SOURCE (most specific, process first) ============
  CITATION_PATTERNS.secondarySource.lastIndex = 0;
  while ((match = CITATION_PATTERNS.secondarySource.exec(text)) !== null) {
    // A year list on either side ("Freud, 1923, 1925, as cited in Birch, 2020, 2021"): the
    // original keeps its first year, and every year of the cited work is a citation (consult
    // 2026-12-03, round 2 finding 1 class).
    const years = match[4].split(/\s*,\s*/);
    const listAt = match.index + match[0].lastIndexOf(match[4]);
    let cursor = 0;
    for (const [k, tok] of years.entries()) {
    const at = match[4].indexOf(tok, cursor);
    cursor = at + tok.length;
    // One year: the whole paren, as before. A list: the first year spans from the paren to
    // that year, each later year the year alone (the same spans as a bundle member).
    const pos = years.length === 1
      ? { start: match.index, end: match.index + match[0].length }
      : k === 0 ? { start: match.index, end: listAt + at + tok.length } : { start: listAt + at, end: listAt + at + tok.length };
    const { year, suffix } = parseYear(tok);
    const authors = parseAuthors(match[3]); // Secondary author
    
    addCitation({
      raw: text.slice(pos.start, pos.end),
      normalized: normalizeCitation(text.slice(pos.start, pos.end)),
      type: 'secondary',
      citationStyle: 'parenthetical',
      authors,
      year,
      yearSuffix: suffix,
      position: pos,
      context: extractContext(text, match.index, match[0].length),
      originalAuthor: originalAuthorName(match[1]),
      originalYear: match[2]
    });
    }
  }
  
  // ============ GROUP WITH ABBREVIATION ============
  CITATION_PATTERNS.groupWithAbbrev.lastIndex = 0;
  while ((match = CITATION_PATTERNS.groupWithAbbrev.exec(text)) !== null) {
    const { year, suffix } = parseYear(match[3]);
    const author = createParsedAuthor(match[1].trim());
    author.isOrganization = true;
    author.abbreviation = match[2].toUpperCase();
    
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'group_full',
      citationStyle: 'parenthetical',
      authors: [author],
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }
  
  // ============ GROUP ABBREVIATION ONLY ============
  CITATION_PATTERNS.groupAbbrevOnly.lastIndex = 0;
  while ((match = CITATION_PATTERNS.groupAbbrevOnly.exec(text)) !== null) {
    // Skip if it looks like a regular citation that was mismatched
    const abbrev = match[1];
    if (abbrev.length < 2 || abbrev.length > 10) continue;
    
    const { year, suffix } = parseYear(match[2]);
    const author = createParsedAuthor(abbrev);
    author.isOrganization = true;
    author.abbreviation = abbrev.toUpperCase();
    
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'group',
      citationStyle: 'parenthetical',
      authors: [author],
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }

  // Narrative abbreviation: "JASP (2023)", "WHO (2020)". Gated on the known-org
  // allowlist so an inline technical acronym ("(SDE)", "(SIR)") + a year can NEVER
  // be mistaken for a citation — only acronyms in ORGANIZATION_ABBREVIATIONS fire.
  CITATION_PATTERNS.narrativeAbbrev.lastIndex = 0;
  while ((match = CITATION_PATTERNS.narrativeAbbrev.exec(text)) !== null) {
    const abbrev = match[1];
    const expansions = ORGANIZATION_ABBREVIATIONS[abbrev.toUpperCase()];
    if (!expansions) continue; // allowlist gate — never fires on inline technical acronyms
    const { year, suffix } = parseYear(match[2]);
    const author = createParsedAuthor(abbrev);
    author.isOrganization = true;
    author.abbreviation = abbrev.toUpperCase();
    // Key on the EXPANDED org name too, so the citation matches a reference / gold
    // that records the full author ("JASP (2023)" ↔ the "JASP Team" reference) rather
    // than the bare acronym.
    author.normalized = normalizeText(expansions[0]);
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'group',
      citationStyle: 'narrative',
      authors: [author],
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }
  
  // ============ GROUP ACRONYM-COLON (institutional author) ============
  CITATION_PATTERNS.groupAcronymColon.lastIndex = 0;
  while ((match = CITATION_PATTERNS.groupAcronymColon.exec(text)) !== null) {
    const abbrev = match[1];
    // "(MAPLE: Lee, 2001)": a label before a person citation, read by the ';'-bundle loop (d-5ab615).
    const inner = match[0].slice(1, -1).trim().replace(/^(?:e\.g\.|i\.e\.|see)[\s,]+/i, '');
    if (labelledPersonRest(inner) !== null) continue;
    if (abbrev.length < 2 || abbrev.length > 10) continue;
    const { year, suffix } = parseYear(match[2]);
    const author = createParsedAuthor(abbrev);
    author.isOrganization = true;
    author.abbreviation = abbrev.toUpperCase();
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'group',
      citationStyle: 'parenthetical',
      authors: [author],
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length),
    });
  }

  // ============ ORGANISATION NAMED WITH "and" (before every two-author pass) ============
  // "(Centers for Disease Control and Prevention, 2020)", "(e.g., …, 2020, p. 4)" and the
  // narrative "Centers for Disease Control and Prevention (2020)". A leading word that cannot
  // open an organisation ("The", "As") is skipped and the match retried after it.
  for (const narrative of [false, true]) {
    const re = narrative
      ? new RegExp(`(?<![\\w.'’-])(${ORG_WITH_AND})\\s*\\(\\s*(${YEAR_TOKEN})\\s*\\)`, 'g')
      : new RegExp(`\\(\\s*(?:${SIGNAL_PREFIX})?(${ORG_WITH_AND})\\s*,\\s*(${YEAR_TOKEN})(?:\\s*,\\s*(?:pp?|paras?)\\.\\s*[\\d–-]+)?\\s*\\)`, 'g');
    while ((match = re.exec(text)) !== null) {
      const cut = narrative ? orgTitleLeadCut(match[1]) : 0;
      let name = orgWithAndName(match[1].slice(cut), narrative);
      // Inside a parenthesis the run is bounded, so a leading word that cannot open an
      // organisation ("(The Centers for …, 2019)") is dropped here instead of by a retry.
      for (let rest = match[1]; !name && !narrative;) {
        const next = rest.search(/\s/);
        if (next < 0) break;
        rest = rest.slice(next).trimStart();
        if (!/\s+and\s+/.test(rest)) break;
        name = orgWithAndName(rest, false);
      }
      if (!name) {
        countReject('org-and:refused');
        // Retry from the next word of the run ("The Centers for …" → "Centers for …").
        const nameAt = match.index + match[0].indexOf(match[1]);
        const next = match[1].search(/\s/);
        if (narrative && next > 0) re.lastIndex = nameAt + next + 1;
        continue;
      }
      const { year, suffix } = parseYear(match[2]);
      const orgs = organisationAuthors(name);
      const start = narrative ? match.index + match[0].indexOf(match[1]) + cut : match.index;
      const end = match.index + match[0].length;
      addCitation({
        raw: text.slice(start, end),
        normalized: normalizeCitation(text.slice(start, end)),
        type: orgs.length === 2 ? 'two_authors' : 'group_full',
        citationStyle: narrative ? 'narrative' : 'parenthetical',
        authors: orgs,
        year,
        yearSuffix: suffix,
        position: { start, end },
        context: extractContext(text, start, end - start),
      });
    }
  }

  // ============ ORGANISATION WITH A COMMA LIST ============
  // "Department of Health, Education, and Welfare (1979)" is one author (commaListOrganisations).
  for (const o of commaListOrganisations(text)) {
    const { year, suffix } = parseYear(o.yearToken);
    const author = createParsedAuthor(o.name);
    author.isOrganization = true;
    addCitation({
      raw: text.slice(o.start, o.end),
      normalized: normalizeCitation(text.slice(o.start, o.end)),
      type: 'group_full',
      citationStyle: o.narrative ? 'narrative' : 'parenthetical',
      authors: [author],
      year,
      yearSuffix: suffix,
      position: { start: o.start, end: o.end },
      context: extractContext(text, o.start, o.end - o.start),
    });
  }

  // ============ NARRATIVE ORGANISATION WITHOUT "and" ============
  // "World Health Organization (2020)" is one author, not "Organization" (narrativeOrganisations).
  for (const o of narrativeOrganisations(text)) {
    const { year, suffix } = parseYear(o.yearToken);
    const author = createParsedAuthor(o.names[0]);
    author.isOrganization = true;
    addCitation({
      raw: text.slice(o.start, o.end),
      normalized: normalizeCitation(text.slice(o.start, o.end)),
      type: 'group_full',
      citationStyle: 'narrative',
      authors: [author],
      year,
      yearSuffix: suffix,
      position: { start: o.start, end: o.end },
      context: extractContext(text, o.start, o.end - o.start),
    });
  }

  // ============ GROUP FULL NAME ============
  CITATION_PATTERNS.groupFullName.lastIndex = 0;
  while ((match = CITATION_PATTERNS.groupFullName.exec(text)) !== null) {
    const { year, suffix } = parseYear(match[2]);
    const author = createParsedAuthor(match[1].trim());
    author.isOrganization = true;
    
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'group_full',
      citationStyle: 'parenthetical',
      authors: [author],
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }
  
  // ============ ET AL. WITH PAGE (PARENTHETICAL) ============
  CITATION_PATTERNS.etAlWithPage.lastIndex = 0;
  while ((match = CITATION_PATTERNS.etAlWithPage.exec(text)) !== null) {
    const { year, suffix } = parseYear(match[2]);
    const authors = [
      createParsedAuthor(match[1]),
      createParsedAuthor('et al.', true)
    ];
    
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'et_al',
      citationStyle: 'parenthetical',
      authors,
      year,
      yearSuffix: suffix,
      pageNumbers: match[3],
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }
  
  // ============ ET AL. PARENTHETICAL ============
  CITATION_PATTERNS.etAlParenthetical.lastIndex = 0;
  while ((match = CITATION_PATTERNS.etAlParenthetical.exec(text)) !== null) {
    const { year, suffix } = parseYear(match[2]);
    const authors = [
      createParsedAuthor(match[1]),
      createParsedAuthor('et al.', true)
    ];
    
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'et_al',
      citationStyle: 'parenthetical',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }
  
  // ============ TWO AUTHORS WITH PAGE (PARENTHETICAL) ============
  CITATION_PATTERNS.twoAuthorWithPage.lastIndex = 0;
  while ((match = CITATION_PATTERNS.twoAuthorWithPage.exec(text)) !== null) {
    const { year, suffix } = parseYear(match[3]);
    const authors = [
      createParsedAuthor(match[1]),
      createParsedAuthor(match[2])
    ];
    
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'two_authors',
      citationStyle: 'parenthetical',
      authors,
      year,
      yearSuffix: suffix,
      pageNumbers: match[4],
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }
  
  // ============ BARE-YEAR MULTI-AUTHOR NARRATIVE ============
  // "…, Fox, (Grace) Ahn, …, & Bailenson, 2015 found that…" — an unparenthesized
  // author list with a bare comma-year, disambiguated from prose by a following
  // reporting verb. See the pattern comment for the precision measurement that
  // justifies how tight this is. (annals_1, R-0177 Sonnet audit.)
  CITATION_PATTERNS.bareYearMultiAuthorNarrative.lastIndex = 0;
  while ((match = CITATION_PATTERNS.bareYearMultiAuthorNarrative.exec(text)) !== null) {
    const leadingList = match[1].split(/\s*,\s*/).map(s => s.trim()).filter(Boolean);
    // The list can begin mid-sentence ("In a meta-analysis of 32 studies, Fox, …"),
    // so drop a leading prose word the same way the et-al narrative loop does.
    leadingList[0] = stripLeadingNonNameWord(leadingList[0]);
    // A lead word standing alone before the first comma is no author either ("In, Fox, Ahn, &
    // Bailenson, 2015 found": an extraction comma after "In"), nor is a place (0.7.95, d-2e0e70).
    while (leadingList.length > 1 && (isLeadWord(leadingList[0]) ||
      isProsePlaceAt(text, match.index + match[0].indexOf(leadingList[0]), leadingList[0]))) leadingList.shift();
    const authors = [
      ...leadingList.map(a => createParsedAuthor(a)),
      createParsedAuthor(match[2]),
    ];
    const { year, suffix } = parseYear(match[3]);
    const startAt = match.index + Math.max(0, match[0].indexOf(leadingList[0]));
    const span = text.slice(startAt, match.index + match[0].length);
    addCitation({
      raw: span,
      normalized: normalizeCitation(span),
      type: classifyCitation(authors, false, false),
      citationStyle: 'narrative',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: startAt, end: match.index + match[0].length },
      context: extractContext(text, startAt, span.length),
    });
  }

  // ============ SAME-AUTHOR MULTI-YEAR (NARRATIVE) ============
  // "McCullough et al. (1997, 1998)", "Bishop (2019, 2020)", "Werth and Strack
  // (2001, 2003)". Emits one citation per year, all sharing the author(s). Runs
  // BEFORE the single/two/et-al narrative loops so the bare-year continuation
  // ("1998") isn't swallowed as an ignored trailing qualifier and dropped
  // (TC-I, regression testing cycle 8 — R-0177 Sonnet audit, chan McCullough).
  // The parenthetical analog is `sameAuthorMultiYear`; this is its narrative twin.
  CITATION_PATTERNS.sameAuthorMultiYearNarrative.lastIndex = 0;
  while ((match = CITATION_PATTERNS.sameAuthorMultiYearNarrative.exec(text)) !== null) {
    // group 1 may be a single surname OR a comma-separated list ("de Melo, Marsella").
    const leadingList = match[1].split(/\s*,\s*/).map(s => s.trim()).filter(Boolean);
    // Particle over-capture guard (same as etAlNarrative): the compound first author
    // admits a leading particle, so a preceding sentence word ("As de Visser…") can be
    // swallowed as "As de Visser". Strip a lead-in word from the FIRST list element.
    leadingList[0] = stripLeadingNonNameWord(leadingList[0]);
    // A connector or lead word before the names, set off by a comma ("However, Lee et al. (2020,
    // 2021)"), is no list member: dropped, as in the Harvard reader. Before 0.7.95 the whole
    // citation was rejected as a sentence connector (d-2fdcd2).
    let dropped = 0;
    while (leadingList.length > 1 && (isSentenceConnector(leadingList[0]) || isListLeadFunctionWord(text, match.index + match[0].indexOf(leadingList[0]), leadingList[0]) ||
      isProsePlaceAt(text, match.index + match[0].indexOf(leadingList[0]), leadingList[0]))) { leadingList.shift(); dropped++; }
    const firstAuthor = leadingList[0];
    const connector = match[2] || '';
    // A connector that is also a surname is the author right before "et al." or "and Name" with
    // no comma ("Later et al. (2001, 2003)"), as in the et-al and two-author narrative loops.
    const surnameSlot = leadingList.length === 1 && /^\s+(?:et\b|and\b|&)/.test(connector);
    if (rejectIf(isSentenceConnector(firstAuthor) && !(surnameSlot && isSurnameConnector(firstAuthor)), 'sentence-connector') || rejectIf(isMonthName(firstAuthor), 'month-name')) continue;
    const years = match[3].split(/\s*,\s*/).map(y => y.trim()).filter(Boolean);
    if (years.length < 2) continue; // regex guarantees ≥2, but be defensive
    // Build the author list from the leading list + the connector shape:
    //  "A"          + " et al."        → [A, et al.]
    //  "A"          + " and <B>"       → [A, B]
    //  "A, B"       + " & <C>"         → [A, B, C]         (explicit multi-author)
    //  "A"          + ""               → [A]               (single)
    let authors: ParsedCitationAuthor[];
    const etAlMatch = /^\s+et\s*\.?\s*al\.?$/i.test(connector);
    const andMatch = connector.match(/^\s*,?\s*(?:and|&)\s+(.+)$/i);
    if (etAlMatch) {
      authors = [...leadingList.map(a => createParsedAuthor(a)), createParsedAuthor('et al.', true)];
    } else if (andMatch) {
      const last = andMatch[1].trim();
      if (rejectIf(isSentenceConnector(last) && !isSurnameConnector(last), 'sentence-connector') || rejectIf(isMonthName(last), 'month-name')) continue;
      authors = [...leadingList.map(a => createParsedAuthor(a)), createParsedAuthor(last)];
    } else {
      // No connector: a bare comma list with no "& last" is almost never a real
      // citation lead-in ("Smith, 2019, 2020" is the parenthetical splitter's job);
      // keep the prior single-author behavior and only take the first surname.
      authors = [createParsedAuthor(firstAuthor)];
    }
    // Record the full span so the narrative loops below don't re-emit the first
    // year at the full span (which would duplicate the per-year siblings here).
    const cut = dropped ? match[0].indexOf(firstAuthor, match[0].indexOf(',')) : 0;
    const matchStart = match.index + cut;
    const matchText = match[0].slice(cut);
    multiYearNarrativeSpans.push({ start: matchStart, end: matchStart + matchText.length });
    // Locate each year token's offset inside the matched text (searching forward
    // so repeated/adjacent years still advance) and give each sibling a distinct
    // narrow position window — the de-overlap pass keeps identity-distinct
    // siblings at distinct positions (see the sameAuthorMultiYear note).
    // The first sibling's window starts at its author, so its raw ("Ross (1999") names who
    // is cited; the later ones are their year alone ("2001"), as in a parenthetical year list.
    const authorAt = Math.max(0, matchText.indexOf(firstAuthor));
    let searchFrom = 0;
    for (const [k, rawYear] of years.entries()) {
      const { year, suffix } = parseYear(rawYear);
      if (!year) continue;
      const yearOffset = matchText.indexOf(rawYear, searchFrom);
      const start = yearOffset < 0 ? matchStart : matchStart + (k === 0 ? authorAt : yearOffset);
      const end = yearOffset >= 0 ? matchStart + yearOffset + rawYear.length : matchStart + matchText.length;
      if (yearOffset >= 0) searchFrom = yearOffset + rawYear.length;
      addCitation({
        raw: matchText,
        normalized: normalizeCitation(matchText),
        type: classifyCitation(authors, false, false),
        citationStyle: 'narrative',
        authors,
        year,
        yearSuffix: suffix,
        position: { start, end },
        context: extractContext(text, matchStart, matchText.length),
      });
    }
  }

  // ============ ET AL. NARRATIVE WITH BRACKETED INLINE REFERENCE ============
  // "McCullough et al. [McCullough, M. E., … (1997). … 321-336.] demonstrated…"
  // The bracket spells out the whole reference; the citation is the et-al lead-in
  // keyed to the FIRST year inside the bracket (TC-J, regression testing cycle
  // 8). Register the full span so the bracket's inner "(1997)" isn't separately
  // emitted by a downstream parenthetical/narrative pattern.
  CITATION_PATTERNS.etAlBracketedInlineRef.lastIndex = 0;
  while ((match = CITATION_PATTERNS.etAlBracketedInlineRef.exec(text)) !== null) {
    const leadSurname = match[1];
    if (rejectIf(isSentenceConnector(leadSurname) && !isSurnameConnector(leadSurname), 'sentence-connector') || rejectIf(isMonthName(leadSurname), 'month-name')) continue;
    const { year, suffix } = parseYear(match[2]);
    if (!year) continue;
    const authors = [createParsedAuthor(leadSurname), createParsedAuthor('et al.', true)];
    multiYearNarrativeSpans.push({ start: match.index, end: match.index + match[0].length });
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'et_al',
      citationStyle: 'narrative',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length),
    });
  }

  // ============ MULTI-AUTHOR NARRATIVE WITH "AND" ============
  // Run before twoAuthorNarrative so "Hart, Lane, and Chinn (2018)" isn't
  // partially consumed by a two-author match on "Lane and Chinn (2018)".
  // classifyCitation collapses 3+ authors → 'et_al'.
  CITATION_PATTERNS.multiAuthorAndNarrative.lastIndex = 0;
  while ((match = CITATION_PATTERNS.multiAuthorAndNarrative.exec(text)) !== null) {
    // Sentence-connector guard (2026-05-26 spot-check audit cycle): the leading
    // captured token in the comma-separated author list is the part most
    // susceptible to absorbing a sentence-initial adverb (e.g. "Also, Werth
    // and Strack (2003)" → first author = "Also").
    //
    // For a TWO-author list ("Also, Werth and Strack (2003)") dropping the match
    // is safe — `twoAuthorNarrative` re-picks "Werth and Strack (2003)" downstream.
    // But for a 3+-author list ("Similarly, Kickul, Griffiths, Brannback, and Robb
    // (2023)") there is NO downstream pattern that recovers the full citation: only
    // `singleNarrative` survives, catching the LAST author ("Robb (2023)") as a
    // spurious solo citation with the wrong first author. So instead of discarding
    // the whole match, STRIP the leading connector token(s) and re-emit starting at
    // the first real surname — recovering "Kickul, Griffiths, Brannback, and Robb
    // (2023)" with the correct first author. (regression testing cycle 7, amp_1
    // — TC-D, R-0177 Sonnet audit.)
    let namedTokens = match[1].split(/\s*,\s*/).filter(t => t.length > 0);
    let leadStripped = 0;
    // A place or group leading the list is prose too ("In Germany, Smith, and Lee (2001)", 0.7.95).
    while (namedTokens.length > 0 && (isSentenceConnector(namedTokens[0]) || isListLeadFunctionWord(text, match.index + match[0].indexOf(namedTokens[0]), namedTokens[0]) ||
      isProsePlaceAt(text, match.index + match[0].indexOf(namedTokens[0]), namedTokens[0]))) {
      namedTokens.shift();
      leadStripped++;
    }
    // If nothing real remains before the "and <lastAuthor>", skip (a bare connector
    // list is not a citation; let downstream patterns handle it).
    if (rejectIf(namedTokens.length === 0, 'lead-word-only')) continue;
    const { year, suffix } = parseYear(match[3]);
    const authors = [
      ...namedTokens.map(a => createParsedAuthor(a)),
      createParsedAuthor(match[2]),
    ];
    // Recompute the citation span to begin at the first real surname when a leading
    // connector was stripped, so `raw`/`position` don't carry the discourse adverb.
    let citeStart = match.index;
    let citeRaw = match[0];
    if (leadStripped > 0) {
      const firstReal = namedTokens[0];
      const off = match[0].indexOf(firstReal);
      if (off > 0) {
        citeStart = match.index + off;
        citeRaw = match[0].slice(off);
      }
    }
    addCitation({
      raw: citeRaw,
      normalized: normalizeCitation(citeRaw),
      type: classifyCitation(authors, false, false),
      citationStyle: 'narrative',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: citeStart, end: match.index + match[0].length },
      context: extractContext(text, citeStart, (match.index + match[0].length) - citeStart),
    });
  }

  // ============ MIXED-LIST NARRATIVE WITH TRAILING ET AL. ============
  CITATION_PATTERNS.mixedListEtAlNarrative.lastIndex = 0;
  while ((match = CITATION_PATTERNS.mixedListEtAlNarrative.exec(text)) !== null) {
    // Sentence-connector guard (mirrors multiAuthorAndNarrative).
    const firstToken = match[1].split(/\s*,\s*/)[0] ?? '';
    if (rejectIf(isSentenceConnector(firstToken), 'sentence-connector')) continue;
    // Two names and no comma before "et al.": the first is prose before the citation ("the YWZ
    // of Xenopus, Roco et al. (2015)"), and etAlNarrative reads the citation. A two-name list
    // before "et al." is written "Smith, Jones, et al." (d-dd6437).
    // Only when the first name reads as prose (a place, a group, a common noun, part of a
    // longer name): APA's own two-author form "Murray, Holmes et al. (2009)" and "Tullis,
    // Braverman et al. (2014)" are written without the comma too (0.7.94 corpus diff: about 35
    // such citations against about 45 prose lead-ins).
    if (rejectIf(match[1].split(/\s*,\s*/).length === 2 && !/,\s*et\s*\.?\s*al/.test(match[0])
      && isProseBeforeEtAl(text, match.index, firstToken), 'list:prose-before-et-al')) continue;
    const { year, suffix } = parseYear(match[2]);
    const authors = [
      ...match[1].split(/\s*,\s*/).map(a => createParsedAuthor(a)),
      createParsedAuthor('et al.', true),
    ];
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'et_al',
      citationStyle: 'narrative',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length),
    });
  }

  // ============ MIXED-LIST WITH TRAILING ET AL. ============
  // Run before multiAuthorParenthetical and twoAuthorParenthetical so
  // "(Bartoš, Maier, Wagenmakers, et al., 2022)" isn't partially consumed
  // by an inner multi-author match on the named prefix.
  CITATION_PATTERNS.mixedListEtAlParenthetical.lastIndex = 0;
  while ((match = CITATION_PATTERNS.mixedListEtAlParenthetical.exec(text)) !== null) {
    // Sentence-connector guard (very rare inside parens but harmless to apply).
    const firstToken = match[1].split(/\s*,\s*/)[0] ?? '';
    if (rejectIf(isSentenceConnector(firstToken), 'sentence-connector')) continue;
    const { year, suffix } = parseYear(match[2]);
    const authors = [
      ...match[1].split(/\s*,\s*/).map(a => createParsedAuthor(a)),
      createParsedAuthor('et al.', true),
    ];
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'et_al',
      citationStyle: 'parenthetical',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length),
    });
  }

  // ============ MULTI-AUTHOR PARENTHETICAL (3-6 AUTHORS) ============
  // Run before twoAuthorParenthetical so "(Hoffrage, Hertwig, & Gigerenzer,
  // 2000)" isn't partially consumed by a two-author match on the trailing
  // pair. classifyCitation collapses 3+ authors → 'et_al'.
  CITATION_PATTERNS.multiAuthorParenthetical.lastIndex = 0;
  while ((match = CITATION_PATTERNS.multiAuthorParenthetical.exec(text)) !== null) {
    // Sentence-connector guard (very rare inside parens but harmless to apply).
    const firstToken = match[1].split(/\s*,\s*/)[0] ?? '';
    if (rejectIf(isSentenceConnector(firstToken), 'sentence-connector')) continue;
    const { year, suffix } = parseYear(match[3]);
    const authors = [
      ...match[1].split(/\s*,\s*/).map(a => createParsedAuthor(a)),
      createParsedAuthor(match[2]),
    ];
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: classifyCitation(authors, false, false),
      citationStyle: 'parenthetical',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length),
    });
  }

  // ============ TWO AUTHORS PARENTHETICAL ============
  CITATION_PATTERNS.twoAuthorParenthetical.lastIndex = 0;
  while ((match = CITATION_PATTERNS.twoAuthorParenthetical.exec(text)) !== null) {
    const { year, suffix } = parseYear(match[3]);
    const authors = [
      createParsedAuthor(match[1]),
      createParsedAuthor(match[2])
    ];
    
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'two_authors',
      citationStyle: 'parenthetical',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }
  
  // ============ SINGLE WITH PAGE (PARENTHETICAL) ============
  CITATION_PATTERNS.singleWithPage.lastIndex = 0;
  while ((match = CITATION_PATTERNS.singleWithPage.exec(text)) !== null) {
    const { year, suffix } = parseYear(match[2]);
    const authors = [createParsedAuthor(match[1])];
    
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: classifyCitation(authors, false, false),
      citationStyle: 'parenthetical',
      authors,
      year,
      yearSuffix: suffix,
      pageNumbers: match[3],
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }
  
  // ============ SINGLE PARENTHETICAL ============
  CITATION_PATTERNS.singleParenthetical.lastIndex = 0;
  while ((match = CITATION_PATTERNS.singleParenthetical.exec(text)) !== null) {
    if (rejectIf(isMonthName(match[1]), 'month-name')) continue;  // "(January 2023)" is a date, not an author
    const { year, suffix } = parseYear(match[2]);
    const authors = parseAuthors(match[1]);

    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: classifyCitation(authors, false, false),
      citationStyle: 'parenthetical',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }

  // ============ ORGANIZATIONAL / MULTI-WORD AUTHOR PARENTHETICAL ============
  // "(R Core Team, 2019)", "(Open Science Collaboration, 2015)". Runs AFTER
  // singleParenthetical (single/compound surnames win) and BEFORE the prose-
  // bundled pass — so the prose pass's would-be last-token candidate
  // ("Team, 2019" / "Collaboration, 2015") overlaps this full-span detection and
  // is dropped, leaving exactly one citation keyed on the full org. Cycle 4
  // (APA-ORG-AUTHOR).
  CITATION_PATTERNS.orgMultiWordParenthetical.lastIndex = 0;
  while ((match = CITATION_PATTERNS.orgMultiWordParenthetical.exec(text)) !== null) {
    const orgRaw = match[1].trim();
    const firstWord = orgRaw.split(/\s+/)[0] ?? '';
    if (rejectIf(!orgLeadAllowed(firstWord), 'org-lead')) continue;
    if (rejectIf(isMonthName(orgRaw), 'month-name')) continue;
    const { year, suffix } = parseYear(match[2]);
    const author = createParsedAuthor(orgRaw);
    author.isOrganization = true;
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'group_full',
      citationStyle: 'parenthetical',
      authors: [author],
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length),
    });
  }

  // ============ HARVARD NO-COMMA: ET AL. PARENTHETICAL (B34) ============
  // Run before two-author and single Harvard so "(Smith et al. 2020)" doesn't
  // get partially captured by the single-author Harvard pattern.
  CITATION_PATTERNS.etAlParentheticalHarvardNoComma.lastIndex = 0;
  while ((match = CITATION_PATTERNS.etAlParentheticalHarvardNoComma.exec(text)) !== null) {
    const { year, suffix } = parseYear(match[2]);
    const authors = [
      createParsedAuthor(match[1]),
      createParsedAuthor('et al.', true),
    ];
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'et_al',
      citationStyle: 'parenthetical',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length),
    });
  }

  // ============ HARVARD NO-COMMA: THREE+ AUTHORS PARENTHETICAL ============
  CITATION_PATTERNS.multiAuthorParentheticalHarvardNoComma.lastIndex = 0;
  while ((match = CITATION_PATTERNS.multiAuthorParentheticalHarvardNoComma.exec(text)) !== null) {
    const firstToken = match[1].split(/\s*,\s*/)[0] ?? '';
    if (rejectIf(isSentenceConnector(firstToken), 'sentence-connector') || rejectIf(isMonthName(firstToken), 'month-name')) continue;
    const { year, suffix } = parseYear(match[3]);
    const authors = [
      ...match[1].split(/\s*,\s*/).map(a => createParsedAuthor(a)),
      createParsedAuthor(match[2]),
    ];
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: classifyCitation(authors, false, false),
      citationStyle: 'parenthetical',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length),
    });
  }

  // ============ HARVARD NO-COMMA: TWO AUTHORS PARENTHETICAL (B34) ============
  CITATION_PATTERNS.twoAuthorParentheticalHarvardNoComma.lastIndex = 0;
  while ((match = CITATION_PATTERNS.twoAuthorParentheticalHarvardNoComma.exec(text)) !== null) {
    const { year, suffix } = parseYear(match[3]);
    const authors = [
      createParsedAuthor(match[1]),
      createParsedAuthor(match[2]),
    ];
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'two_authors',
      citationStyle: 'parenthetical',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length),
    });
  }

  // ============ HARVARD NO-COMMA: SINGLE PARENTHETICAL (B34) ============
  CITATION_PATTERNS.singleParentheticalHarvardNoComma.lastIndex = 0;
  while ((match = CITATION_PATTERNS.singleParentheticalHarvardNoComma.exec(text)) !== null) {
    // "(January 2023)" is a date, "(Since 2008)" prose, "(Image 1750)" an item label.
    if (rejectIf(isNonAuthorBeforeBareYear(match[1], match[2]), 'non-author-before-year')) continue;
    const { year, suffix } = parseYear(match[2]);
    const authors = parseAuthors(match[1]);
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: classifyCitation(authors, false, false),
      citationStyle: 'parenthetical',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length),
    });
  }

  // ============ POSSESSIVE ET AL. (NARRATIVE) ============
  CITATION_PATTERNS.possessiveEtAl.lastIndex = 0;
  while ((match = CITATION_PATTERNS.possessiveEtAl.exec(text)) !== null) {
    const { year, suffix } = parseYear(match[2]);
    const authors = [
      createParsedAuthor(match[1]),
      createParsedAuthor('et al.', true)
    ];
    
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'et_al',
      citationStyle: 'narrative',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }
  
  // ============ POSSESSIVE TWO AUTHORS (NARRATIVE) ============
  CITATION_PATTERNS.possessiveTwoAuthor.lastIndex = 0;
  while ((match = CITATION_PATTERNS.possessiveTwoAuthor.exec(text)) !== null) {
    const { year, suffix } = parseYear(match[3]);
    const authors = [
      createParsedAuthor(match[1]),
      createParsedAuthor(match[2])
    ];
    
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'two_authors',
      citationStyle: 'narrative',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }
  
  // ============ POSSESSIVE SINGLE (NARRATIVE) ============
  CITATION_PATTERNS.possessiveSingle.lastIndex = 0;
  while ((match = CITATION_PATTERNS.possessiveSingle.exec(text)) !== null) {
    const { year, suffix } = parseYear(match[2]);
    const authors = [createParsedAuthor(match[1])];
    
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'single',
      citationStyle: 'narrative',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }
  
  // ============ ET AL. NARRATIVE ============
  CITATION_PATTERNS.etAlNarrative.lastIndex = 0;
  while ((match = CITATION_PATTERNS.etAlNarrative.exec(text)) !== null) {
    // Skip a span already emitted per-year by the multi-year narrative loop
    // ("McCullough et al. (1997, 1998)") — otherwise this loop re-emits the
    // first year at the full span, duplicating the sibling (TC-I).
    if (rejectIf(inMultiYearNarrativeSpan(match.index), 'duplicate:multi-year-span')) continue;
    // Sentence-connector guard — "Recently et al. (2021)" should not parse
    // as a citation; "Recently, Moche and Västfjäll (2021)" should let the
    // multiAuthorAndNarrative loop find the real citation downstream.
    if (rejectIf(isSentenceConnector(match[1]) && !isSurnameConnector(match[1]), 'sentence-connector')) continue;
    // Particle over-capture guard (regression testing cycle 9): the compound
    // first-author now admits a leading particle, so a preceding sentence word
    // followed by a particle-surname ("As de Visser et al.") can be swallowed as
    // "As de Visser". If the FIRST word is a sentence connector / common lead-in
    // and the remainder still forms a particle surname, strip the lead-in and
    // re-key on the real surname; if only the lead-in remains, skip.
    const etAlFirstAuthor = stripLeadingNonNameWord(match[1]);
    const { year, suffix } = parseYear(match[2]);
    const authors = [
      createParsedAuthor(etAlFirstAuthor),
      createParsedAuthor('et al.', true)
    ];

    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'et_al',
      citationStyle: 'narrative',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }
  
  // ============ AND COLLEAGUES (NARRATIVE) - MUST BE BEFORE TWO AUTHORS ============
  CITATION_PATTERNS.andColleagues.lastIndex = 0;
  while ((match = CITATION_PATTERNS.andColleagues.exec(text)) !== null) {
    const { year, suffix } = parseYear(match[2]);
    const authors = [
      createParsedAuthor(match[1]),
      createParsedAuthor('et al.', true) // Treat as et al.
    ];
    
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'et_al',
      citationStyle: 'narrative',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }
  
  // ============ WITH COLLEAGUES (NARRATIVE) ============
  CITATION_PATTERNS.withColleagues.lastIndex = 0;
  while ((match = CITATION_PATTERNS.withColleagues.exec(text)) !== null) {
    const { year, suffix } = parseYear(match[2]);
    const authors = [
      createParsedAuthor(match[1]),
      createParsedAuthor('et al.', true) // Treat as et al.
    ];
    
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'et_al',
      citationStyle: 'narrative',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }
  
  // ============ TWO AUTHORS NARRATIVE ============
  CITATION_PATTERNS.twoAuthorNarrative.lastIndex = 0;
  while ((match = CITATION_PATTERNS.twoAuthorNarrative.exec(text)) !== null) {
    // Skip a span already emitted per-year by the multi-year narrative loop (TC-I).
    if (rejectIf(inMultiYearNarrativeSpan(match.index), 'duplicate:multi-year-span')) continue;
    // Sentence-connector guard — same rationale as etAlNarrative.
    if (rejectIf(isSentenceConnector(match[1]) && !isSurnameConnector(match[1]), 'sentence-connector')) continue;
    const { year, suffix } = parseYear(match[3]);
    const authors = [
      createParsedAuthor(match[1]),
      createParsedAuthor(match[2])
    ];
    
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'two_authors',
      citationStyle: 'narrative',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }
  
  // ============ SINGLE NARRATIVE ============
  CITATION_PATTERNS.singleNarrative.lastIndex = 0;
  while ((match = CITATION_PATTERNS.singleNarrative.exec(text)) !== null) {
    // Skip a span already emitted per-year by the multi-year narrative loop (TC-I).
    if (rejectIf(inMultiYearNarrativeSpan(match.index), 'duplicate:multi-year-span')) continue;
    const { year, suffix } = parseYear(match[2]);
    const authors = [createParsedAuthor(match[1])];

    // Sentence-connector guard (2026-05-26 spot-check audit cycle).
    if (rejectIf(isSentenceConnector(match[1]), 'sentence-connector')) continue;

    // Skip if author looks like a common word
    if (rejectIf(COMMON_NON_AUTHOR_WORDS.has(match[1].toLowerCase()), 'common-word')) continue;
    
    addCitation({
      raw: match[0],
      normalized: normalizeCitation(match[0]),
      type: 'single',
      citationStyle: 'narrative',
      authors,
      year,
      yearSuffix: suffix,
      position: { start: match.index, end: match.index + match[0].length },
      context: extractContext(text, match.index, match[0].length)
    });
  }
  
  // ============ SAME-AUTHOR MULTI-YEAR ============
  // "(Bishop, 2019, 2020a, 2020b)", "(Thaler, 1985, 1999)", "(e.g., Dickert
  // et al., 2012, 2015)". Emits one citation per year, all sharing the author.
  // Runs BEFORE multipleCitations and the single/two-author parenthetical
  // loops so the bare-year tail isn't dropped. cycle 18 (2026-05-26).
  CITATION_PATTERNS.sameAuthorMultiYear.lastIndex = 0;
  while ((match = CITATION_PATTERNS.sameAuthorMultiYear.exec(text)) !== null) {
    const authorName = match[1];
    if (rejectIf(isSentenceConnector(authorName), 'sentence-connector') || rejectIf(isMonthName(authorName), 'month-name')) continue;
    const isEtAl = !!match[2];
    const years = match[3].split(/\s*,\s*/).map(y => y.trim()).filter(Boolean);
    if (years.length < 2) continue; // must be a genuine multi-year list
    const authors = isEtAl
      ? [createParsedAuthor(authorName), createParsedAuthor('et al.', true)]
      : [createParsedAuthor(authorName)];
    // Each year becomes its own citation. addCitation() dedupes by exact
    // (start-end) position, so siblings must get DISTINCT positions or only
    // the first survives. Locate each year token's offset inside the matched
    // text (searching forward from the previous year so repeated years still
    // advance) and give each sibling a narrow position window there. The
    // scorer multisets by citKey (author|year), so these narrow windows only
    // matter for sorting + de-overlap, both of which the identity-aware
    // de-overlap pass below now respects.
    const matchStart = match.index;
    const matchText = match[0];
    // The first year's span runs from the author to that year ("Thaler, 1985"); each
    // further year's span is the year alone. A year-only first span missed its own
    // citation's author (debt d-3c8828; JATS gold "misses-own-citation").
    const authorOffset = Math.max(0, matchText.indexOf(authorName));
    let searchFrom = 0;
    let firstYear = true;
    for (const rawYear of years) {
      const { year, suffix } = parseYear(rawYear);
      if (!year) continue;
      const yearOffset = matchText.indexOf(rawYear, searchFrom);
      const yearAt = yearOffset >= 0 ? matchStart + yearOffset : matchStart;
      const start = firstYear ? matchStart + authorOffset : yearAt;
      firstYear = false;
      const end = yearOffset >= 0 ? yearAt + rawYear.length : matchStart + matchText.length;
      if (yearOffset >= 0) searchFrom = yearOffset + rawYear.length;
      addCitation({
        raw: matchText,
        normalized: normalizeCitation(matchText),
        type: classifyCitation(authors, false, false),
        citationStyle: 'parenthetical',
        authors,
        year,
        yearSuffix: suffix,
        position: { start, end },
        context: extractContext(text, matchStart, matchText.length),
      });
    }
  }

  // ============ MULTIPLE CITATIONS ============
  CITATION_PATTERNS.multipleCitations.lastIndex = 0;
  while ((match = CITATION_PATTERNS.multipleCitations.exec(text)) !== null) {
    // Skip if already processed
    const posKey = `${match.index}-${match.index + match[0].length}`;
    if (rejectIf(processedPositions.has(posKey), 'duplicate:position')) continue;
    // A lone labelled parenthesis: only when a person citation follows the label.
    if (rejectIf(!match[1].includes(';') &&
        labelledPersonRest(match[1].trim().replace(/^(?:e\.g\.|i\.e\.|see|cf\.)[\s,]+/i, '')) === null, 'lone-parenthesis:label-not-person')) continue;
    
    // Split by semicolon and process each citation. Each member's position is
    // computed from where it actually sits in the text. It used to be a running
    // sum of the STRIPPED member lengths + 2, so a stripped lead-in ("e.g., "), a
    // stripped page locator, or any spacing other than exactly "; " shifted every
    // later member's span off its text (SaneCite report follow-up, 2026-11-18).
    const innerStart = match.index + match[0].indexOf(match[1]);
    const rawParts = match[1].split(';');
    let partOffset = 0;
    let currentPos = innerStart;

    for (const rawPart of rawParts) {
      const partStart = innerStart + partOffset;
      partOffset += rawPart.length + 1;
      const rawCiteText = rawPart.trim();
      const leadWs = rawPart.length - rawPart.trimStart().length;
      // Strip leading signal-phrase prefixes ("e.g.", "i.e.", "cf.", "see",
      // "as in", "e.g.,") — these prevent the anchored `^` regexes below
      // from matching the first item of a multi-citation bundle like
      // "(e.g. Enright & Coyle, 1998; Strelan & Covic, 2006)". Without
      // stripping, every first item that follows a signal phrase is missed
      // and counts as both a detection-recall miss AND (downstream) a
      // matching miss.
      // Strip a leading signal phrase OR bundle connector. Beyond the
      // "e.g./i.e./cf./see/as in" signal phrases, multi-citation bundles
      // join later items with prose connectors — "(Lee, 2019; and
      // Renkewitz & Keiner, 2019)", "(Slovic, 2007, in Mayiwar et al.,
      // 2023)". The leading "and "/"in " on those fragments defeats the
      // `^`-anchored matchers below, dropping the citation. cycle 18
      // (2026-05-26). "and"/"in" are only stripped when followed by an
      // uppercase letter (a surname), so prose like "and 2019" is untouched.
      let citeText = stripBundleLeadIns(rawCiteText)
        // NOTE: this is the bundle-fragment copy of the SIGNAL_PREFIX strip (the
        // module-level SIGNAL_PREFIX const is consumed by the single-paren matchers).
        // Keep the two in sync — the "(also) see <prose> in" alternative below was
        // added to both for chen "(Fischhoff, 2007, p. 11; also see interview in
        // Klein, Hegarty, & Fischhoff, 2017)": this 2nd ";"-fragment begins
        // "also see interview in Klein…", which the old strip left intact so the
        // $-anchored fragment matchers never reached "Klein" (R-0177 Sonnet audit,
        // regression testing 2026-06-25). Bounded to 30 non-comma/semicolon/paren
        // chars after "see" so the FP surface stays small.
        // (stripBundleLeadIns: a lead-in can stack, "but see e.g. Aron, 2011".)
        .replace(/^(?:and|in)\s+(?=[A-ZÀ-Ÿ])/i, '')
        // Strip a TRAILING page locator (", p. 105" / ", pp. 12-15") from a bundle
        // fragment. The fragment matchers below are $-anchored right after the year,
        // so a page suffix dropped the citation — the middle item of "(e.g.,
        // Jeffreys, 1939; M. D. Lee & Wagenmakers, 2013, p. 105; Wasserman, 2000)"
        // was missed (collabra 2026-06-08c). The standalone single-paren patterns
        // already tolerate a page suffix; this brings the bundle path to parity.
        .replace(/,\s*pp?\.\s*\d+(?:\s*[-–—]\s*\d+)?\s*$/i, '')
        // Strip a TRAILING AOM/Chicago COLON page locator ("2009a: 211" /
        // "2014: 88-90") from a bundle fragment. AOM (Academy of Management) and
        // Chicago note-style write the page after the year as ": page", not the
        // APA ", p. page" handled above — so the colon-form suffix slipped past
        // and, because the fragment matchers below are $-anchored right after the
        // year, dropped the FIRST citation of a multi-citation parenthetical:
        // "(Bedeian, Van Fleet & Hyman, 2009a: 211; Honig et al. 2014)" detected
        // only Honig 2014, losing Bedeian 2009a (amp_1; regression testing
        // 2026-06-25 — TC-4). Only strip when a 4-digit year (optional letter
        // suffix) immediately precedes the colon, so a real "Author: Title" or an
        // institutional "ACRONYM: Name" opener is untouched.
        .replace(/((?:19|20)\d{2}[a-z]?)\s*:\s*\d+(?:\s*[-–—]\s*\d+)?\s*$/i, '$1')
        // Strip a TRAILING prose note that follows the year on the LAST bundle
        // member: "Król & Król, 2019 for attempts to explain the replication
        // failures" -> "Król & Król, 2019". The fragment matchers below are
        // $-anchored right after the year, so trailing prose dropped the citation
        // (xiao_2021 / APA-ORG-AUTHOR cycle 5). Only stripped when the year is
        // followed by whitespace + a LOWERCASE word — a real following citation
        // starts with an uppercase surname (same heuristic as the leading
        // "and"/"in" strip above), and a year suffix ("2020a") has no space so
        // it is untouched.
        .replace(/(,\s*\d{4}[a-z]?)\s+[a-z][\s\S]*$/, '$1')
        // The same note after a comma, when no later year follows ("Chown, 2002, for examples
        // in insects"), and a pointer into the work ("Avgar et al., 2016, Appendix 2",
        // "…, 2010, see Table 1"). d-dd6437.
        .replace(/(\d{4}[a-z]?)\s*,\s+(?:see\s+)?(?:Appendix|Appendices|Tables?|Figures?|Figs?\.|Box|Supplement\w*)\s*[A-Z]?\d*[a-z]?\s*$/, '$1')
        .replace(/(\d{4}[a-z]?)\s*,\s+[a-z](?![\s\S]*\b(?:1[89]|20)\d{2})[\s\S]*$/, '$1');
      // Prose before the author list that no lead-in list names: "reviewed by Barr et al. 2005",
      // "see previous section and Figure 2, Anderson & Andrade, 2017" (d-dd6437).
      // Only prose: an organisation ("Centers for Disease Control and Prevention, 2020"), an
      // acronym label and a secondary source ("Freud, 1923, as cited in Birch, 2020") are read
      // by their own matchers below.
      if (!PERSON_MEMBER.test(citeText) && labelledPersonRest(citeText) === null && !/\bcited\s+in\b/i.test(citeText)) {
        const cut = proseLeadInCut(citeText, isPersonMember);
        if (cut > 0 && hasProseWord(citeText.slice(0, cut))) citeText = citeText.slice(cut);
      }
      // Two capitalised words before the year with no comma ("Levy Karin 2020", "Levy Karin et
      // al. 2020") match no member matcher: read the member from its last word, and the
      // two-word-surname pass below gives the name back its head (d-6d2d13).
      {
        const head = /^(\p{Lu}\p{Ll}[\p{L}'’-]*)\s+(?=\p{Lu}\p{Ll})/u.exec(citeText);
        if (head && !isLeadWord(head[1]) && !PERSON_MEMBER.test(citeText) && PERSON_MEMBER.test(citeText.slice(head[0].length))
          && !/^(?:Van|Von|De|Del|Della|Der|Den|Di|Da|Du|Le|La|Ten|Ter|San|Santa|St|Mac|Mc)$/.test(head[1])) {
          citeText = citeText.slice(head[0].length);
        }
      }
      // A label before a colon ("MAPLE: Takami, 2019", "groopM: Imelfort et al., 2014") names a
      // tool, not the author: strip it when what follows is a person-author member, so the
      // acronym-colon organisation matcher below does not key the citation on the label
      // (debt d-dd6437). "KNAW: Royal Dutch Academy …, 2018" still reaches that matcher.
      {
        const rest = labelledPersonRest(citeText);
        if (rest !== null) citeText = rest;
      }
      // Every strip above removes a prefix or a suffix, so citeText is a substring.
      currentPos = partStart + leadWs + Math.max(0, rawCiteText.indexOf(citeText));
      // Try to match individual citation patterns

      // TC-MULTIYEAR-MULTIAUTHOR bundle form (regression testing 2026-07-03):
      // a ';'-bundle MEMBER carrying a trailing YEAR LIST — "(…; de Melo,
      // Marsella, & Gratch, 2016, 2017; …)", "(Jones, 2016; Smith & Lee, 2018,
      // 2019)". Every $-anchored member matcher below captures ONE year, so a
      // "…, 2016, 2017" member matched NONE of them and the WHOLE member was
      // dropped (not just the extra year). The shared `emitExtraBundleYears`
      // helper is called by each matcher right after its first-year addCitation:
      // it scans for a "(\s*,\s*YYYY)+" tail immediately after the matched year in
      // the member and emits one sibling citation per extra year, sharing the
      // author list, each at its own narrow position window (addCitation dedupes
      // by exact (start,end)). This mirrors the standalone `(A, B, & C, Y1, Y2)`
      // fix in the PROSE_PAREN pass, which never sees ';'-bundles.
      //
      // NON-RECURSIVE by design (CLAUDE.md gotcha #15): we never call
      // detectCitations() from inside this loop — the module-level
      // CITATION_PATTERNS regexes carry `g`-flag `lastIndex` state and a nested
      // call would reset multipleCitations.lastIndex, corrupting THIS loop into an
      // infinite loop. The helper re-parses only its own local literal.
      // Returns TRUE if `citeText` carried a trailing "YYYY(, YYYY)+" list and the
      // helper emitted one citation PER year (each at its own narrow window at the
      // year token) — in which case the caller MUST NOT also emit its usual
      // full-span primary, because the full span would strictly CONTAIN the narrow
      // year siblings and the de-overlap pass would drop every sibling but the
      // first (different identity key + larger containing span = dropped). This is
      // the same narrow-window discipline the `sameAuthorMultiYear` splitter uses.
      // Returns FALSE for a single-year member (no list) so the caller emits its
      // normal full-span citation unchanged.
      const emitAllBundleYears = (
        authors: ParsedCitationAuthor[],
        baseType: DetectedCitation['type'],
        matchedFirstYear: string,
      ): boolean => {
        if (authors.length === 0) return false;
        const firstIdx = citeText.indexOf(matchedFirstYear);
        if (firstIdx < 0) return false;
        const afterFirst = citeText.slice(firstIdx + matchedFirstYear.length);
        const tail = /^((?:\s*,\s*\d{4}[a-z]?)+)\s*$/.exec(afterFirst);
        if (!tail) return false; // single year — caller emits its normal primary
        // "Kim 2003, 2005" (no comma before the year) left "Kim " and rebuilt "(Kim , 2003)" (d-714421).
        const headText = citeText.slice(0, firstIdx).replace(/[,\s]+$/, '');
        // The full year list = the first matched year + the tail years.
        const allYears = [matchedFirstYear, ...tail[1].split(/\s*,\s*/).map((y) => y.trim())].filter(Boolean);
        let searchFrom = firstIdx;
        let firstYear = true;
        for (const rawYear of allYears) {
          const { year, suffix } = parseYear(rawYear);
          if (!year) continue;
          const off = citeText.indexOf(rawYear, searchFrom);
          // First year: from the member's first author (d-3c8828); later years: the year alone.
          const yStart = firstYear ? currentPos : off >= 0 ? currentPos + off : currentPos;
          firstYear = false;
          const yEnd = off >= 0 ? currentPos + off + rawYear.length : currentPos + citeText.length;
          if (off >= 0) searchFrom = off + rawYear.length;
          addCitation({
            raw: `(${headText}, ${rawYear})`,
            normalized: normalizeCitation(`(${headText}, ${rawYear})`),
            type: baseType,
            citationStyle: 'parenthetical',
            authors,
            year,
            yearSuffix: suffix,
            position: { start: yStart, end: yEnd },
            context: extractContext(text, currentPos, citeText.length),
          });
        }
        return true;
      };

      // Secondary source as a ';'-bundle member: "(WHO, 2020; Freud, 1923, as cited in Birch,
      // 2020)". The standalone secondarySource pattern needs the whole parenthetical, so the
      // member was dropped (debt d-b04d28). Same output shape as the standalone: the cited
      // work (Birch) is the citation's author, the original (Freud) is kept aside.
      const secondaryFrag = citeText.match(
        /^(.+?)\s*,?\s+(\d{4}[a-z]?)(?:\s*,\s*\d{4}[a-z]?)*\s*,?\s+(?:as\s+)?cited\s+in\s+([^\d;]+?)\s*,?\s+(\d{4}[a-z]?(?:\s*,\s*\d{4}[a-z]?)*)$/is,
      );
      if (secondaryFrag) {
        // A year list after the cited work ("as cited in Birch, 2020, 2021") is one citation
        // per year: the first spans the member, each later one the year alone. A label before
        // the original ("MAPLE: Freud") is not part of its author (consult 2026-12-02, 4-5).
        const authors = parseAuthors(secondaryFrag[3]);
        const original = originalAuthorName(secondaryFrag[1]);
        const listAt = citeText.length - secondaryFrag[4].length;
        let from = listAt;
        secondaryFrag[4].split(/\s*,\s*/).forEach((tok, k) => {
          const { year, suffix } = parseYear(tok);
          const at = citeText.indexOf(tok, from);
          from = at + tok.length;
          const start = k === 0 ? currentPos : currentPos + at;
          const end = k === 0 && secondaryFrag[4].includes(',') ? currentPos + at + tok.length : k === 0 ? currentPos + citeText.length : currentPos + at + tok.length;
          addCitation({
            raw: `(${citeText})`,
            normalized: normalizeCitation(`(${citeText})`),
            type: 'secondary',
            citationStyle: 'parenthetical',
            authors,
            year,
            yearSuffix: suffix,
            position: { start, end },
            context: extractContext(text, start, end - start),
            originalAuthor: original,
            originalYear: secondaryFrag[2],
          });
        });
        continue;
      }

      // Institutional acronym-colon author FIRST: "KNAW: Royal Dutch Academy of
      // Arts and Sciences, 2018" as a bundle item. Keyed on the acronym. The
      // name part may contain "and"/"&"/commas (institution names do), so it is
      // matched non-greedily up to the trailing ", YEAR". cycle 26.
      const acronymColonFrag = citeText.match(
        new RegExp(String.raw`^([A-Z]{2,})\s*:\s*[A-Z][A-Za-z&,'’.\-\s]+?\s*,\s*(\d{4}[a-z]?|${UNDATED})$`),
      );
      if (acronymColonFrag) {
        const { year, suffix } = parseYear(acronymColonFrag[2]);
        addCitation({
          raw: `(${citeText})`,
          normalized: normalizeCitation(`(${citeText})`),
          type: 'group',
          citationStyle: 'parenthetical',
          authors: [createParsedAuthor(acronymColonFrag[1])],
          year,
          yearSuffix: suffix,
          position: { start: currentPos, end: currentPos + citeText.length },
          context: extractContext(text, currentPos, citeText.length),
        });
        continue;
      }

      // Group-with-bracket-abbreviation author as a bundle item: "Collaborative
      // Open-science REsearch [CORE], 2020", "World Health Organization [WHO],
      // 2020". The standalone groupWithAbbrev pattern only fires when the WHOLE
      // parenthetical is the org, so inside a ';'-bundle the member fell through
      // every matcher and was dropped. Keyed on the NAME (not the acronym), so
      // authors[0] matches the gold's full-name key. Name run is non-greedy up
      // to the "[ABBR]". cycle 4 (APA-ORG-AUTHOR / xiao_2021).
      const bracketAbbrevFrag = citeText.match(
        new RegExp(String.raw`^([A-Z][A-Za-z&.'’\-\s]+?)\s*\[([A-Z]{2,})\]\s*,\s*(\d{4}[a-z]?|${UNDATED})$`),
      );
      if (bracketAbbrevFrag) {
        const { year, suffix } = parseYear(bracketAbbrevFrag[3]);
        const author = createParsedAuthor(bracketAbbrevFrag[1].trim());
        author.isOrganization = true;
        author.abbreviation = bracketAbbrevFrag[2].toUpperCase();
        addCitation({
          raw: `(${citeText})`,
          normalized: normalizeCitation(`(${citeText})`),
          type: 'group_full',
          citationStyle: 'parenthetical',
          authors: [author],
          year,
          yearSuffix: suffix,
          position: { start: currentPos, end: currentPos + citeText.length },
          context: extractContext(text, currentPos, citeText.length),
        });
        continue;
      }

      // Multi-year fragment FIRST: "Dickert et al., 2012, 2015",
      // "Thaler, 1985, 1999", "Bishop, 2019, 2020a, 2020b" appearing as a
      // semicolon-bundle item (e.g. "(...; Dickert et al., 2012, 2015;
      // Slovic & Västfjäll, 2010)"). The single/two/et-al matchers below
      // are `$`-anchored on a SINGLE trailing year, so a multi-year tail
      // fails all of them and the whole fragment is silently dropped. Emit
      // one citation per year, sharing the author. cycle 18 (2026-05-26).
      const multiYearFrag = citeText.match(new RegExp(
        `^(${COMPOUND_SURNAME})(\\s*,?\\s+et\\s*\\.?\\s*al\\.?)?\\s*,\\s*((?:\\d{4}[a-z]?)(?:\\s*,\\s*\\d{4}[a-z]?){1,8})$`,
        'i',
      ));
      if (multiYearFrag && !isSentenceConnector(multiYearFrag[1]) && !isMonthName(multiYearFrag[1])) {
        const fragIsEtAl = !!multiYearFrag[2];
        const fragYears = multiYearFrag[3].split(/\s*,\s*/).map(y => y.trim()).filter(Boolean);
        const fragAuthors = fragIsEtAl
          ? [createParsedAuthor(multiYearFrag[1]), createParsedAuthor('et al.', true)]
          : [createParsedAuthor(multiYearFrag[1])];
        let yearSearchFrom = 0;
        let firstFragYear = true;
        for (const rawYear of fragYears) {
          const { year, suffix } = parseYear(rawYear);
          if (!year) continue;
          const off = citeText.indexOf(rawYear, yearSearchFrom);
          // First year: from the member's author (d-3c8828); later years: the year alone.
          const yStart = firstFragYear ? currentPos : off >= 0 ? currentPos + off : currentPos;
          firstFragYear = false;
          const yEnd = off >= 0 ? currentPos + off + rawYear.length : currentPos + citeText.length;
          if (off >= 0) yearSearchFrom = off + rawYear.length;
          addCitation({
            raw: `(${citeText})`,
            normalized: normalizeCitation(`(${citeText})`),
            type: classifyCitation(fragAuthors, false, false),
            citationStyle: 'parenthetical',
            authors: fragAuthors,
            year,
            yearSuffix: suffix,
            position: { start: yStart, end: yEnd },
            context: extractContext(text, currentPos, citeText.length),
          });
        }
        continue;
      }

      // Et al. pattern.
      // COMPOUND_SURNAME (not the single-word SURNAME_LASTNAME) so a PARTICLE surname
      // survives as a ';'-bundle member: "(de Visser et al., 2016; Pak, Fink, Price,
      // Bass, & Sturre, 2012; …)". Every sibling matcher in this loop already uses
      // COMPOUND_SURNAME; this one alone did not, so "de Visser et al., 2016" matched
      // no bundle matcher at all and the member was silently DROPPED — while the very
      // same citation OUTSIDE a bundle ("(e.g., de Visser et al., 2016)") detected
      // fine. That asymmetry is why it read as an occurrence-count discrepancy (1 of 2
      // found) rather than an outright parse failure.
      // (regression testing 2026-08-04, annals_1 — R-0177 Sonnet audit, de Visser.)
      const etAlMatch = citeText.match(new RegExp(
        `^(${COMPOUND_SURNAME})(?:\\s*,?\\s+et\\s*\\.?\\s*al\\.?|\\s*,\\s*et\\s*\\.?\\s*al\\.?|${GLUED_ET_AL})\\s*,?\\s*(${YEAR_TOKEN})$`,
        'i',
      ));
      if (etAlMatch) {
        const { year, suffix } = parseYear(etAlMatch[2]);
        addCitation({
          raw: `(${citeText})`,
          normalized: normalizeCitation(`(${citeText})`),
          type: 'et_al',
          citationStyle: 'parenthetical',
          authors: [
            createParsedAuthor(etAlMatch[1]),
            createParsedAuthor('et al.', true)
          ],
          year,
          yearSuffix: suffix,
          position: { start: currentPos, end: currentPos + citeText.length },
          context: extractContext(text, currentPos, citeText.length)
        });
        continue;
      }
      
      // Two author pattern (with optional initial prefix on each — "S. Lee &
      // Feeley, 2018" / "M. D. Lee & Wagenmakers, 2013"). Uses COMPOUND_SURNAME
      // so a particle surname ("Van Nuland", "De Bruin", "van der Berg") is
      // detected as a bundle-secondary entry — the standalone two-author paren
      // pattern already does; cycle 22 brings the anchored bundle fragment to
      // parity, recovering "(…; Hom Jr & Van Nuland, 2019; …)".
      // A comma before the "and" ("Friedman, and Pekrun, 2009", "Kim, & Lee, 2001") as in the
      // standalone, the three-or-more-author and the Harvard member readers: without it the member
      // was dropped (corpus diff 2026-12-06; present in 0.7.94).
      const twoAuthorMatch = citeText.match(new RegExp(
        `^${INITIAL_PREFIX}(${COMPOUND_SURNAME})\\s*,?${BUNDLE_AND}${INITIAL_PREFIX}(${COMPOUND_SURNAME})${BUNDLE_YEAR_SEP}(${YEAR_TOKEN})(?:\\s*,\\s*\\d{4}[a-z]?)*$`,
        'i',
      ));
      if (twoAuthorMatch) {
        const { year, suffix } = parseYear(twoAuthorMatch[3]);
        const twoAuthors = [
          createParsedAuthor(twoAuthorMatch[1]),
          createParsedAuthor(twoAuthorMatch[2]),
        ];
        if (!emitAllBundleYears(twoAuthors, 'two_authors', twoAuthorMatch[3])) {
          addCitation({
            raw: `(${citeText})`,
            normalized: normalizeCitation(`(${citeText})`),
            type: 'two_authors',
            citationStyle: 'parenthetical',
            authors: twoAuthors,
            year,
            yearSuffix: suffix,
            position: { start: currentPos, end: currentPos + citeText.length },
            context: extractContext(text, currentPos, citeText.length)
          });
        }
        continue;
      }
      
      // Mixed-list with trailing et al.: "Bartoš, Maier, Wagenmakers, et al., 2022"
      const mixedEtAlMatch = citeText.match(new RegExp(
        `^(${COMPOUND_SURNAME}(?:,\\s+${COMPOUND_SURNAME}){1,5})\\s*,?\\s+et\\s*\\.?\\s*al\\.?\\s*,?\\s*(${YEAR_TOKEN})(?:\\s*,\\s*\\d{4}[a-z]?)*$`,
        'i',
      ));
      if (mixedEtAlMatch) {
        const { year, suffix } = parseYear(mixedEtAlMatch[2]);
        const authors = [
          ...mixedEtAlMatch[1].split(/\s*,\s*/).map(a => createParsedAuthor(a)),
          createParsedAuthor('et al.', true),
        ];
        if (!emitAllBundleYears(authors, 'et_al', mixedEtAlMatch[2])) {
          addCitation({
            raw: `(${citeText})`,
            normalized: normalizeCitation(`(${citeText})`),
            type: 'et_al',
            citationStyle: 'parenthetical',
            authors,
            year,
            yearSuffix: suffix,
            position: { start: currentPos, end: currentPos + citeText.length },
            context: extractContext(text, currentPos, citeText.length),
          });
        }
        continue;
      }

      // Multi-author pattern (3-6 authors): "Bosco, Aguinis, Field, & Dalton, 2016"
      const multiAuthorMatch = citeText.match(new RegExp(
        `^(${COMPOUND_SURNAME}(?:,\\s+${COMPOUND_SURNAME}){1,5})\\s*,?${BUNDLE_AND}(${COMPOUND_SURNAME})${BUNDLE_YEAR_SEP}(${YEAR_TOKEN})(?:\\s*,\\s*\\d{4}[a-z]?)*$`,
        'i',
      ));
      if (multiAuthorMatch) {
        const { year, suffix } = parseYear(multiAuthorMatch[3]);
        const authors = [
          ...multiAuthorMatch[1].split(/\s*,\s*/).map(a => createParsedAuthor(a)),
          createParsedAuthor(multiAuthorMatch[2]),
        ];
        const maType = classifyCitation(authors, false, false);
        if (!emitAllBundleYears(authors, maType, multiAuthorMatch[3])) {
          addCitation({
            raw: `(${citeText})`,
            normalized: normalizeCitation(`(${citeText})`),
            type: maType,
            citationStyle: 'parenthetical',
            authors,
            year,
            yearSuffix: suffix,
            position: { start: currentPos, end: currentPos + citeText.length },
            context: extractContext(text, currentPos, citeText.length),
          });
        }
        continue;
      }

      // Authors joined by commas only, no "&"/"and": "(Lee, Kim, 2001; Park, 2005)" (d-89d86c). The
      // stand-alone "(Lee, Kim, 2001)" and the Harvard reader read it; as a ';'-member it was dropped.
      // Case-sensitive (no 'i'), so a run of lowercase prose words cannot pose as surnames.
      const commaListMatch = citeText.match(new RegExp(
        `^(${COMPOUND_SURNAME}(?:,\\s+${COMPOUND_SURNAME}){1,5})\\s*,\\s*(${YEAR_TOKEN})(?:\\s*,\\s*\\d{4}[a-z]?)*$`,
      ));
      if (commaListMatch) {
        const { year, suffix } = parseYear(commaListMatch[2]);
        const authors = commaListMatch[1].split(/\s*,\s*/).map(a => createParsedAuthor(a));
        const clType = classifyCitation(authors, false, false);
        if (!emitAllBundleYears(authors, clType, commaListMatch[2])) {
          addCitation({
            raw: `(${citeText})`,
            normalized: normalizeCitation(`(${citeText})`),
            type: clType,
            citationStyle: 'parenthetical',
            authors,
            year,
            yearSuffix: suffix,
            position: { start: currentPos, end: currentPos + citeText.length },
            context: extractContext(text, currentPos, citeText.length),
          });
        }
        continue;
      }

      // Single author pattern (with optional initial prefix — "S. Lee, 2018")
      const singleMatch = citeText.match(new RegExp(
        `^${INITIAL_PREFIX}(${COMPOUND_SURNAME})${BUNDLE_YEAR_SEP}(${YEAR_TOKEN})(?:\\s*,\\s*\\d{4}[a-z]?)*$`,
        'i',
      ));
      // Without a comma, "June 2008" or "Since 2008" is a date or prose, not an author.
      const singleNoComma =
        !!singleMatch && !/,\s*$/.test(citeText.slice(0, citeText.indexOf(singleMatch[2])));
      if (
        singleMatch &&
        !(singleNoComma && isNonAuthorBeforeBareYear(singleMatch[1], singleMatch[2]))
      ) {
        const { year, suffix } = parseYear(singleMatch[2]);
        const authors = parseAuthors(singleMatch[1]);
        const smType = classifyCitation(authors, false, false);
        if (!emitAllBundleYears(authors, smType, singleMatch[2])) {
          addCitation({
            raw: `(${citeText})`,
            normalized: normalizeCitation(`(${citeText})`),
            type: smType,
            citationStyle: 'parenthetical',
            authors,
            year,
            yearSuffix: suffix,
            position: { start: currentPos, end: currentPos + citeText.length },
            context: extractContext(text, currentPos, citeText.length)
          });
        }
      } else {
        // Organizational / multi-word author fragment: "Open Science
        // Collaboration, 2015", "R Core Team, 2019" as a ';'-bundle member. The
        // structured matchers above all require a single COMPOUND_SURNAME (or a
        // &/comma list), so a run of 2+ plain capitalized tokens fell through
        // and the whole fragment was silently dropped. Fallback only — fires
        // when singleMatch (and every earlier matcher) missed. Cycle 4
        // (APA-ORG-AUTHOR).
        let orgFrag = citeText.match(new RegExp(
          `^(${ORG_AUTHOR})\\s*,\\s*(${YEAR_TOKEN})$`,
        ));
        // An organisation named with "and" as a list member (see ORG_WITH_AND).
        const orgAndFrag = orgFrag ? null : citeText.match(new RegExp(`^(${ORG_WITH_AND})\\s*,\\s*(${YEAR_TOKEN})$`));
        if (orgAndFrag && orgWithAndName(orgAndFrag[1])) orgFrag = orgAndFrag;
        // An organisation whose name holds a comma list (commaListOrganisations, 0.7.95).
        const commaOrg = orgFrag ? undefined : commaListOrganisations(`(${citeText})`)
          .find((x) => !x.narrative && x.start === 0 && x.end === citeText.length + 2);
        if (commaOrg) orgFrag = Object.assign([citeText, commaOrg.name, commaOrg.yearToken], { index: 0, input: citeText }) as RegExpMatchArray;
        if (orgFrag && orgLeadAllowed(orgFrag[1].split(/\s+/)[0] ?? '') && !isMonthName(orgFrag[1])) {
          const { year, suffix } = parseYear(orgFrag[2]);
          const orgs = organisationAuthors(orgFrag[1]);
          addCitation({
            raw: `(${citeText})`,
            normalized: normalizeCitation(`(${citeText})`),
            type: orgs.length === 2 ? 'two_authors' : 'group_full',
            citationStyle: 'parenthetical',
            authors: orgs,
            year,
            yearSuffix: suffix,
            position: { start: currentPos, end: currentPos + citeText.length },
            context: extractContext(text, currentPos, citeText.length),
          });
        } else {
          countReject('bundle:unread-member');
        }
      }

    }
  }
  
  // ============ PROSE-BUNDLED PARENTHETICAL ============
  // A parenthetical can bundle citations separated by PROSE rather than a ';',
  // or carry a trailing prose note: "(Hong & Reed, 2021, reanalysis with RoBMA
  // in Bartoš, Maier, Wagenmakers, et al., 2022)" / "(Smith, 2020, in their
  // main analysis)". The semicolon splitter (multipleCitations) never fires (no
  // ';'), and the (...)-anchored single/two-author/et-al/mixed-list patterns all
  // fail because non-citation prose sits between the year and the closing ')',
  // so BOTH citations are lost (collabra_90203 L94: Hong & Reed 2021 + Bartoš
  // et al. 2022 both missed — regression testing 2026-06-08d D3/D6). This
  // pass scans the interior of each ';'-free parenthetical for "<Surname-list>
  // [et al.], YYYY" groups and emits each at its TRUE position. It is
  // OVERLAP-AWARE: a candidate overlapping a citation an earlier pattern already
  // detected is dropped, so a cleanly-handled paren ("(Smith, 2020)", "(Thaler,
  // 1985, 1999)") is never re-emitted — no occurrence-count inflation. NO `i`
  // flag: the [A-ZÀ-Ÿ] surname anchor in COMPOUND_SURNAME must hold so lowercase
  // prose ("reanalysis with robma in") cannot masquerade as an author; the
  // sentence-connector / month / common-word guards drop the residual FPs.
  const PROSE_PAREN = /\(([^)]{1,400})\)/g;
  // Author list: comma-separated surnames, optionally closed by a final
  // "& Surname" / "and Surname" (incl. the Oxford-comma forms ", & Surname" /
  // ", and Surname"). Greedy so "Harley, Carlsen, & Loftus" / "Fritz, Morris, &
  // Richler" capture the FULL list (first author Harley / Fritz) rather than the
  // trailing name only — a wrong-first-author bug that mis-keyed the citation.
  const INPAREN_AUTHOR_LIST =
    `${COMPOUND_SURNAME}(?:\\s*,\\s*${COMPOUND_SURNAME})*(?:\\s*,?\\s*(?:&|and)\\s*${COMPOUND_SURNAME})?`;
  const INPAREN_AUTHOR_YEAR = new RegExp(
    `(?<![A-Za-zÀ-ÿ])(${INPAREN_AUTHOR_LIST})` +
    `(?:\\s*,?\\s*(et\\s*\\.?\\s*al\\.?))?` +
    // The year after a comma, or after a space ("reviewed by Katju 2012", d-dd6437).
    `(?:\\s*,\\s*|\\s+(?=\\d{4}))(\\d{4}[a-z]?)(?![\\d])`,
    'g',
  );
  // A narrative citation's note ("Lee (2001, see also Smith, 2005)") is part of its span, but a
  // citation inside the note is a citation of its own, as in the Harvard reader: here the narrative
  // ends at its first year. Read to its whole span, the note hid "Smith, 2005" (consult 2026-12-06;
  // present in 0.7.94).
  const ownEnd = (c: DetectedCitation): number => {
    if (c.citationStyle !== 'narrative') return c.position.end;
    const y = /\(\s*(?:1[89]|20)\d{2}[a-z]?/.exec(text.slice(c.position.start, c.position.end));
    return y ? c.position.start + y.index + y[0].length : c.position.end;
  };
  const overlapsExisting = (s: number, e: number): boolean =>
    citations.some(c => s < ownEnd(c) && c.position.start < e);
  let pMatch: RegExpExecArray | null;
  PROSE_PAREN.lastIndex = 0;
  while ((pMatch = PROSE_PAREN.exec(text)) !== null) {
    const interior = pMatch[1];
    // ';'-delimited bundles are owned by the multipleCitations splitter above.
    if (interior.includes(';')) continue;
    const interiorStart = pMatch.index + 1;
    INPAREN_AUTHOR_YEAR.lastIndex = 0;
    let am: RegExpExecArray | null;
    while ((am = INPAREN_AUTHOR_YEAR.exec(interior)) !== null) {
      const authorList = am[1];
      const firstAuthorRaw =
        authorList.split(/\s*(?:,|&|and)\s*/i)[0]?.trim() || '';
      if (
        rejectIf(isSentenceConnector(firstAuthorRaw), 'sentence-connector') ||
        rejectIf(isMonthName(firstAuthorRaw), 'month-name') ||
        rejectIf(COMMON_NON_AUTHOR_WORDS.has(firstAuthorRaw.toLowerCase()), 'common-word')
      ) {
        continue;
      }
      const start = interiorStart + am.index;
      const end = start + am[0].length;
      // Drop anything an earlier pattern already detected at this location.
      if (rejectIf(overlapsExisting(start, end), 'duplicate:overlap')) continue;
      const isEtAl = !!am[2];
      const names = authorList
        .split(/\s*(?:,|&|(?<![A-Za-z])and(?![A-Za-z]))\s*/i)
        .map(s => s.trim())
        .filter(Boolean);
      // A single name before a bare year may be a date or prose word ("(Spring 2008)").
      if (!isEtAl && names.length === 1 && !/,\s*\d{4}[a-z]?$/.test(am[0]) &&
          rejectIf(isNonAuthorBeforeBareYear(names[0], am[3]), 'non-author-before-year')) continue;
      const authors = names.map(n => createParsedAuthor(n));
      if (isEtAl) authors.push(createParsedAuthor('et al.', true));
      if (authors.length === 0) continue;
      const { year, suffix } = parseYear(am[3]);
      addCitation({
        raw: `(${am[0]})`,
        normalized: normalizeCitation(`(${am[0]})`),
        type: classifyCitation(authors, false, false),
        citationStyle: 'parenthetical',
        authors,
        year,
        yearSuffix: suffix,
        position: { start, end },
        context: extractContext(text, start, am[0].length),
      });
      // TC-MULTIYEAR-MULTIAUTHOR (regression testing 2026-07-03): an explicit
      // multi-author parenthetical with a trailing YEAR LIST —
      // "(de Melo, Marsella, & Gratch, 2016, 2017)", "(Wang & Benbasat, 2016,
      // 2017)" — must emit ONE citation per year, all sharing the author list
      // (gold expects 2 works). The `sameAuthorMultiYear` splitter above handles
      // only the SINGLE-author "(de Melo, 2016, 2017)" and ET-AL "(Smith et al.,
      // 2016, 2017)" shapes; the explicit-author list falls to this generic
      // in-paren scanner, whose regex captures a single year and dropped the
      // "2016" tail's siblings. Here we look for a "(\s*,\s*YYYY)+" continuation
      // in `interior` immediately after this match's first year and emit each
      // extra year as its own citation with a DISTINCT narrow position window
      // (addCitation dedupes by exact start-end, so siblings need distinct
      // windows or only the first survives — same discipline as sameAuthorMultiYear).
      const YEAR_TAIL = /^((?:\s*,\s*\d{4}[a-z]?)+)/;
      const tailMatch = interior.slice(am.index + am[0].length).match(YEAR_TAIL);
      if (tailMatch) {
        const extraYears = tailMatch[1]
          .split(/\s*,\s*/)
          .map(y => y.trim())
          .filter(Boolean);
        // Absolute offset (into `interior`) where the year tail begins.
        const tailBaseInInterior = am.index + am[0].length;
        let searchFrom = 0;
        for (const rawYear of extraYears) {
          const { year: yr, suffix: sfx } = parseYear(rawYear);
          if (!yr) continue;
          const off = tailMatch[1].indexOf(rawYear, searchFrom);
          if (off < 0) continue;
          searchFrom = off + rawYear.length;
          const yStart = interiorStart + tailBaseInInterior + off;
          const yEnd = yStart + rawYear.length;
          if (rejectIf(overlapsExisting(yStart, yEnd), 'duplicate:overlap')) continue;
          addCitation({
            raw: `(${am[1]}${am[2] ? ', ' + am[2] : ''}, ${rawYear})`,
            normalized: normalizeCitation(`(${am[1]}, ${rawYear})`),
            type: classifyCitation(authors, false, false),
            citationStyle: 'parenthetical',
            authors,
            year: yr,
            yearSuffix: sfx,
            position: { start: yStart, end: yEnd },
            context: extractContext(text, start, am[0].length),
          });
        }
        // Advance the scanner past the consumed year tail so the bare years
        // aren't re-examined as author-less fragments on the next iteration.
        INPAREN_AUTHOR_YEAR.lastIndex = am.index + am[0].length + tailMatch[1].length;
      }
    }
  }

  // ============ BARE "NAME ET AL., YEAR" (no parenthesis) ============
  // "For example, Pirtle et al., 2019 reported" (d-dd6437). Only where no citation is read yet.
  for (const b of bareEtAlCitations(text)) {
    if (rejectIf(overlapsExisting(b.start, b.end), 'duplicate:overlap')) continue;
    if (rejectIf(isSentenceConnector(b.surname) || isMonthName(b.surname) ||
        COMMON_NON_AUTHOR_WORDS.has(b.surname.toLowerCase()), 'common-word')) continue;
    const bRaw = text.slice(b.start, b.end);
    const { year, suffix } = parseYear(b.year);
    addCitation({
      raw: bRaw,
      normalized: normalizeCitation(bRaw),
      type: 'et_al',
      citationStyle: 'narrative',
      authors: [createParsedAuthor(b.surname), createParsedAuthor('et al.', true)],
      year,
      yearSuffix: suffix,
      position: { start: b.start, end: b.end },
      context: extractContext(text, b.start, b.end - b.start),
    });
  }

  // ============ YEAR-ELIDED PAGE-ONLY BACK-REFERENCE (stateful post-pass) ============
  // A same-paragraph back-reference that omits the year because the author was
  // cited (with a year) just before: '"…quote…" (Slovic & Fischhoff, p. 549).'
  // (chen_2021_jesp, TC-G, regression testing cycle 8). citelink's
  // year-anchored detectors require a 4-digit year, so this is missed.
  //
  // NOT "valid APA", as this comment said until 2026-09-24: APA 7 lets a writer drop
  // the year only from a REPEATED NARRATIVE citation in a paragraph; every
  // parenthetical citation carries it (apastyle.apa.org, "Author–date citation
  // system"). The form is a style slip in the source, and still an attribution.
  // The `year` this pass emits is therefore INFERRED from the prior citation, not
  // printed — `raw` keeps the year-less source text.
  //
  // FP is bounded HARD by two requirements: (1) the parenthetical must carry a
  // page locator ("p. N" / "pp. N") and NO year — a bare "(Name)" never matches;
  // (2) the year is RESOLVED only from an ALREADY-DETECTED citation whose first
  // author surname matches, taking the nearest such citation that appears BEFORE
  // this position. So it can fire only where citelink already found that exact
  // author cited with a year — it can never invent a citation for an author not
  // otherwise present. Runs as a post-pass so every year-bearing citation this
  // author has is already in `citations`.
  {
    const YEAR_ELIDED_PAGE_REF = new RegExp(
      `\\((${COMPOUND_SURNAME})(?:\\s*(?:&|and)\\s*(${COMPOUND_SURNAME}))?` +
        `,\\s*pp?\\.\\s*\\d+[^)]*\\)`,
      'g',
    );
    // Snapshot of citations detected so far, sorted by position, for nearest-prior lookup.
    const priorByAuthor = citations
      .filter(c => c.year && /^\d{4}$/.test(c.year))
      .map(c => ({
        surname: (c.authors[0]?.normalized ?? c.authors[0]?.raw ?? '').toLowerCase(),
        year: c.year,
        yearSuffix: c.yearSuffix,
        start: c.position.start,
      }));
    let em: RegExpExecArray | null;
    YEAR_ELIDED_PAGE_REF.lastIndex = 0;
    while ((em = YEAR_ELIDED_PAGE_REF.exec(text)) !== null) {
      // The parenthetical must NOT already contain a 4-digit year (that would be a
      // normal citation another pattern owns).
      if (/\b(?:19|20)\d{2}\b/.test(em[0])) continue;
      const first = em[1];
      if (rejectIf(isSentenceConnector(first), 'sentence-connector') || rejectIf(isMonthName(first), 'month-name')) continue;
      const firstNorm = first.toLowerCase();
      // Resolve the year from the nearest already-detected same-first-author
      // citation that starts before this occurrence; fall back to the nearest
      // overall if none precedes (still same author).
      const sameAuthor = priorByAuthor.filter(p => p.surname === firstNorm);
      if (rejectIf(sameAuthor.length === 0, 'year-elided:no-dated-author')) continue; // author never cited with a year → do not invent
      const before = sameAuthor.filter(p => p.start < em!.index);
      const resolved = (before.length ? before[before.length - 1] : sameAuthor[0]);
      const authors = em[2]
        ? [createParsedAuthor(first), createParsedAuthor(em[2])]
        : [createParsedAuthor(first)];
      addCitation({
        raw: em[0],
        normalized: normalizeCitation(em[0]),
        type: classifyCitation(authors, false, false),
        citationStyle: 'parenthetical',
        authors,
        year: resolved.year,
        yearSuffix: resolved.yearSuffix,
        position: { start: em.index, end: em.index + em[0].length },
        context: extractContext(text, em.index, em[0].length),
      });
    }
  }

  // Sort by position
  citations.sort((a, b) => a.position.start - b.position.start);

  // Remove citations whose positions are contained within a longer citation
  // (e.g., "Lopez and Rey (2017)" is inside "Merida-Lopez and Rey (2017)").
  //
  // Identity key guards two cases against false removal:
  //  1. Same-author multi-year siblings (cycle 18) — "(Bishop, 2019, 2020a,
  //     2020b)" emits three citations at the SAME source span; without the
  //     identity check each would be "contained" by the others and ALL three
  //     would be dropped.
  //  2. Genuine duplicates (same span AND same identity) are still collapsed
  //     to one.
  // A citation is dropped only if another citation has a STRICTLY larger span
  // containing it, OR an equal span with a DIFFERENT-and-already-kept identity
  // is the same physical detection (true duplicate, same identity).
  const identityKey = (c: DetectedCitation) =>
    `${c.authors.map(a => a.normalized).join('+')}|${c.year}|${c.yearSuffix ?? ''}`;
  const deoverlapped: DetectedCitation[] = [];
  for (const c of citations) {
    const cKey = identityKey(c);
    const strictlyContained = citations.some(other =>
      other !== c &&
      identityKey(other) !== cKey &&
      other.position.start <= c.position.start &&
      other.position.end >= c.position.end &&
      (other.position.end - other.position.start) > (c.position.end - c.position.start) &&
      // A citation inside a narrative citation's note, after its year, is its own citation.
      c.position.start < ownEnd(other)
    );
    if (rejectIf(strictlyContained, 'contained')) continue;
    // No exact-identity duplicate can reach this point: addCitation keeps one citation per
    // position span, and nothing moves a position before this pass. The check that stood
    // here never fired on any text (0.7.91 reject counts) and was removed in 0.7.94.
    if (rejectIf(isDigitGluedSourceIndex(text, c), 'digit-glued-index')) continue;
    if (rejectIf(isPresentationVenue(text, c), 'presentation-venue')) continue;
    deoverlapped.push(c);
  }

  // A neighbouring cell's word between a table row's authors and its year (d-d195a6).
  for (const c of deoverlapped) {
    if (c.citationStyle !== 'narrative' || c.authors?.length !== 1 || c.authors[0].isEtAl) continue;
    const row = interleavedTableRowAuthors(text, c.position.start, c.position.end);
    if (!row) continue;
    c.authors = [...row.names.map((n) => createParsedAuthor(n)), ...(row.etAl ? [createParsedAuthor('et al.', true)] : [])];
    c.type = row.etAl ? 'et_al' : 'two_authors';
    c.position = { start: row.start, end: c.position.end };
    c.raw = text.slice(row.start, c.position.end);
    c.normalized = c.raw.replace(/\s+/g, ' ').trim();
    c.context = extractContext(text, row.start, c.position.end - row.start);
  }

  // A sentence word joined to a surname through a particle is not part of the name (d-e69ee0).
  for (const c of deoverlapped) {
    const a0 = c.authors?.[0];
    if (!a0 || a0.isEtAl || !c.raw.startsWith(a0.raw)) continue;
    const t = trimSentenceWordBeforeParticle(a0.raw);
    if (!t) continue;
    c.authors[0] = createParsedAuthor(t.name);
    c.position = { start: c.position.start + t.offset, end: c.position.end };
    c.raw = c.raw.slice(t.offset);
    if (c.normalized.startsWith(a0.raw)) c.normalized = c.normalized.slice(t.offset);
  }

  // The initials written with each author ("Wang C. et al.", "B. Jones & C. Smith"), from the
  // caller's text: two authors with one surname are told apart by them (APA 8.20).
  for (const c of deoverlapped) {
    readInitials(rawText, c);
  }

  // `raw` and `context` are documented as the ORIGINAL text, and Scimeto
  // stores them verbatim as the user-visible citation_text / context_text
  // (in the consumer platform's processing step). Matching runs against
  // the masked copy, but what we hand back must be the caller's own bytes - a
  // field that claims to be the source and is not is exactly the class of defect
  // this library exists to catch. The mask is length-preserving, so every position
  // indexes rawText correctly. `normalized` is deliberately left as computed from
  // the masked text: it is the cleaned form, not a claim about the source.
  // Raised by the openai seat of the 2026-09-01 cross-model round.
  // A lone paren opening with "See": the paren matchers strip it with SIGNAL_PREFIX and no
  // surname check, so the See-surname rule the ';'-list and Harvard readers use decides here:
  // "(See, Valenti, et al., 2013)" is See's work, "(See, Lee & Kim, 2001)" a lead-in before
  // Lee (d-23524a, d-d09bcd).
  for (const c of deoverlapped) {
    const body = text.slice(c.position.start, c.position.end).replace(/^\(\s*/, '');
    if (!/^See\b/.test(body) || !c.authors?.length) continue;
    const isSee = !c.authors[0].isEtAl && c.authors[0].normalized === 'see';
    const surname = SEE_SURNAME.test(body);
    if (surname === isSee) continue;
    c.authors = surname ? [createParsedAuthor('See'), ...c.authors] : c.authors.slice(1);
    c.type = classifyCitation(c.authors, false, false);
  }

  // Two capitalised words before a parenthetical member's year are one surname, unless the
  // first leads in (d-a9a9c5, d-6d2d13; same pass in the Harvard reader).
  for (const c of deoverlapped) {
    const a0 = c.authors?.[0];
    if (c.citationStyle !== 'parenthetical' || !a0 || a0.isEtAl) continue;
    const two = twoWordSurname(text, c.position.start, a0.raw, c.authors.length === 1);
    if (!two) continue;
    // A group or a construct before the authors is the example the citation illustrates.
    if (isProseHeadName(two.name) && c.authors.length >= 2 && !c.authors[1].isEtAl) {
      const at = text.indexOf(c.authors[1].raw, c.position.start);
      if (at < 0) continue;
      c.authors = c.authors.slice(1);
      c.position = { start: at, end: c.position.end };
      c.normalized = normalizeCitation(text.slice(at, c.position.end));
      c.type = classifyCitation(c.authors, false, false);
      continue;
    }
    // A two-word name alone in its member reads as it does alone in its own parenthesis, as an
    // organisation-shaped author: "(World Bank, 2015)" and "(Hall, 2005; World Bank, 2015)" alike
    // (corpus diff 2026-12-06: 0.7.95 typed the list member 'single', 0.7.94 'group_full').
    const joined = createParsedAuthor(two.name);
    if (/\s/.test(two.name) && c.authors.length === 1) joined.isOrganization = true;
    c.authors[0] = joined;
    c.position = { start: two.start, end: c.position.end };
    c.normalized = normalizeCitation(text.slice(two.start, c.position.end));
    c.type = classifyCitation(c.authors, false, false);
  }

  // A parenthesis that holds one citation, after lead-ins only and before a page only, is the
  // citation's span whatever path read it: "(see Lee 2001)" spanned "Lee 2001" and "(see Lee,
  // 2001)" the whole parenthesis; the Harvard reader spans both whole (0.7.95 parity probe).
  for (const c of deoverlapped) {
    if (c.citationStyle !== 'parenthetical' || text[c.position.start] === '(') continue;
    const open = text.lastIndexOf('(', c.position.start);
    if (open < 0 || c.position.start - open > 60) continue;
    let lead = text.slice(open + 1, c.position.start);
    if (/[();]/.test(lead)) continue;
    for (let k = 0; k < 4 && lead.trim(); k++) {
      lead = lead.trimStart();
      const n = leadInLength(lead);
      const w = /^(\p{L}+)\.?,?\s+/u.exec(lead);
      if (n > 0) lead = lead.slice(n);
      else if (w && isLeadWord(w[1])) lead = lead.slice(w[0].length);
      else break;
    }
    if (lead.trim()) continue;
    const close = /^(?:\s*[,:]\s*(?:pp?\.\s*)?[A-Z]?\d+(?:\s*[–-]\s*\d+)?)?\s*\)/.exec(text.slice(c.position.end));
    if (!close) continue;
    const end = c.position.end + close[0].length;
    if (deoverlapped.some((o) => o !== c && o.position.start >= open && o.position.end <= end)) continue;
    c.position = { start: open, end };
    c.normalized = normalizeCitation(text.slice(open, end));
  }

  // "World Health Organization (2020, p. 4)": keyed on the whole organisation (0.7.95).
  rekeyQualifiedOrganisations(text, deoverlapped);

  // Every citation's raw is the caller's text at its position, masked or not: a member of a
  // ';' list or a year list is the slice of that member ("Kim, 2003", "2003"), as the Harvard
  // reader returns it, never a rebuilt "(Kim, 2003)" the caller did not write (d-e5e56c).
  for (const citation of deoverlapped) {
    const { start } = citation.position;
    const end = maskedTailEnd(text, rawText, citation.position.end, start);
    citation.position = { start, end };
    citation.raw = rawText.slice(start, end);
    if (text !== rawText) citation.context = extractContext(rawText, start, end - start);
  }
  // A year-list member's raw is the whole list as written, never a bare "2001".
  yearListRaw(deoverlapped, rawText);
  // a citation list whose "(" the text extraction lost (d-b0bc17)
  for (const c of deoverlapped) trimRestoredOpen(c);

  return deoverlapped;
}

/**
 * True when a detected citation is really an entry in a NUMBERED SOURCE
 * CATALOGUE — a table/figure footnote that lists each source prefixed by the
 * index number the table body refers to, with no separator:
 *
 *   Notes: Sources used to derive evidence-based recommendations: 3Aguinis and
 *   Vandenberg (2014), 7Aram and Salipante (2003), 32Castro (2002), ...
 *
 * These are a bibliography-style catalogue keyed to superscript markers in the
 * table ("(3, 12, 23)"), not prose citations, and the human-verified gold
 * excludes them. On annals_2 (10.5465/annals.2016.0011) six such blocks produced
 * 199 of citelink's 343 detections — precision 0.475 against recall 0.937 — and
 * every spurious detection reaches the user as a citation to reconcile, or as a
 * citation-matching ISSUE when it fails to resolve.
 *
 * The signature is structural rather than paper-specific: a catalogue entry
 * OPENS with its index digits glued straight onto the first author's surname
 * ("3Aguinis", "80Ployhart", "12Banks") — a form running prose never produces.
 *
 * Detecting it needs care, because the glued digit ALREADY breaks the first
 * author: citelink does not detect "3Aguinis and Vandenberg (2014)" at
 * "Aguinis" — it anchors on the SECOND author and emits a mis-keyed
 * "Vandenberg (2014)", losing the real first author. So the character before
 * the citation's own span is an ordinary space, and a span-local digit test
 * finds nothing. We therefore walk LEFT from the span over the entry's
 * author-list run and test whether the ENTRY's opener is digit-glued.
 *
 * The walk stops at any character that cannot occur inside a single author
 * list — '.', ';', ':', '(', ')', and digits — which keeps it inside one
 * catalogue entry. That bound is load-bearing: a permissive 90-char walk
 * (letters/spaces/commas only, no hard stops) crossed sentence boundaries and
 * flagged 158 detections including real prose citations
 * ("(Karabag & Berggren, 2016)", "(Cortina et al., 2017a)"), because it
 * eventually reached an unrelated digit such as a year. With the stops it
 * flags 147 on annals_2, every one a genuine catalogue entry, and ZERO of
 * them appears in the human-verified gold — so the guard costs no recall.
 *
 * Author-year only by construction: numeric-paradigm papers are detected by
 * `detectNumericCitations` (analyze.ts), a separate path this function is not on
 * — so a numeric citation, which legitimately lives among digits, can never
 * reach this guard. (regression testing 2026-08-04.)
 */
/**
 * A meeting named where a work was presented, with the meeting's year: "presented at the
 * Population Association of America (2024), at the Divorce Conference (2024)". The meeting is a
 * venue, no author of a listed work.
 */
export function isPresentationVenue(text: string, c: DetectedCitation): boolean {
  if (text[c.position.start] === '(' || c.citationStyle !== 'narrative') return false;
  const before = text.slice(Math.max(0, c.position.start - 60), c.position.start);
  if (/\b(?:presented|delivered|given)\s+(?:at|to)\s+(?:the\s+)?$/i.test(before)) return true;
  if (/\b(?:meeting|conference|congress|symposium|convention|workshop)\s+of\s+(?:the\s+)?$/i.test(before)) return true;
  // The reader kept only the last word of the meeting's name ("Divorce Conference (2024)").
  return c.authors.length === 1 && /^(?:Conference|Congress|Symposium|Meeting|Convention|Workshop|Summit|Colloquium)$/.test(c.authors[0].raw.trim());
}

export function isDigitGluedSourceIndex(text: string, c: DetectedCitation): boolean {
  // A parenthetical citation's authors are inside its parenthesis: a digit before the
  // parenthesis is no index of theirs ("levels of 2Emissions (Lee, 2020)" lost Lee; 0.7.95).
  if (text[c.position.start] === '(') return false;
  let i = c.position.start;
  const limit = Math.max(0, i - 80);
  // Walk left over the entry's author-list run. Anything else — sentence
  // punctuation, brackets, or a digit — ends the entry and stops the walk.
  while (i > limit && /[A-Za-zÀ-ÿ,&'’\-\s]/.test(text[i - 1])) i--;
  if (i <= 0) return false;
  if (!/[0-9]/.test(text[i - 1])) return false;
  // The run is an author list, not prose: a lowercase word other than "and", "et al." or a
  // particle means the walk crossed a sentence back to an unrelated digit ("used 2AFC items
  // taken from Koriat and Adiv (2011)" lost the citation; 0.7.94 corpus diff).
  const run = text.slice(i, c.position.start);
  if ((run.match(/(?<![\p{L}'’-])\p{Ll}[\p{Ll}'’]{1,}(?![\p{L}])/gu) ?? []).some((w) => !RUN_LOWERCASE_OK.test(w))) return false;
  // A citation that a sentence goes on from ("5Gornick, Munzi et al. (2009) noted that …") opens a
  // footnote: the digit is the note's number. A catalogue entry is followed by the next entry, its
  // title or the list's end (0.7.95 lost the citation).
  if (/^[^\S\n]*\r?\n?[^\S\n]*(?!(?:and|or)\b)\p{Ll}{2,}\s+\p{Ll}{2,}/u.test(text.slice(c.position.end, c.position.end + 40))) return false;
  // The entry opens with a surname glued onto its index digits. Usually
  // capitalized ("3Aguinis"), but a particle surname can open lowercase
  // ("89van Aken (2004)"), so accept a lowercase particle as the opener too —
  // requiring a capital here left that entry's citation live.
  if (/[A-ZÀ-Ý]/.test(text[i])) return true;
  return LOWERCASE_PARTICLE_OPENER.test(text.slice(i, i + 12));
}

/** Lowercase words an index-numbered entry's author run can hold. */
// Two-letter words count too ("the 2Smith of Lee (2020)" crossed "of"; 0.7.95): "et", "al" and
// the two-letter particles are the ones an entry's run holds.
const RUN_LOWERCASE_OK = /^(?:and|et|al|van|von|der|den|del|della|des|dos|das|ten|ter|bin|ibn|ben|de|da|di|du|do|le|la|el)$/;

/** A name particle opening a catalogue entry in lowercase ("89van Aken"). */
const LOWERCASE_PARTICLE_OPENER =
  /^(?:van|von|de|del|della|den|der|des|di|do|dos|du|la|le|ten|ter|bin|ibn|ben|ap|al|el)\s+[A-ZÀ-Ý]/;

/**
 * Get organization full name from abbreviation
 */
export function getOrganizationFullName(abbreviation: string): string[] | undefined {
  return ORGANIZATION_ABBREVIATIONS[abbreviation.toUpperCase()];
}

/**
 * Get all known organization abbreviations
 */
export function getKnownOrganizationAbbreviations(): Record<string, string[]> {
  return { ...ORGANIZATION_ABBREVIATIONS };
}




