/**
 * Reference Parsing Module - APA 7 Style
 * Parses reference list entries to extract structured data
 * 
 * Supports:
 * - Single and multiple authors (up to 20, with ellipsis for 21+)
 * - Group/organization authors with abbreviations
 * - Complex names (hyphenated, particles, suffixes, accents)
 * - Year suffixes (2020a, 2020b)
 * - Special dates (n.d., in press)
 * - Various reference types (journal, book, chapter, website, report)
 */

import { normalizeAuthorName, foldNameTypography } from './citationDetector.js';
import { countReject, rejectIf, withRejectSink } from './rejectCounts.js';
import { MONTH_NAMES, MONTH_ABBREVIATIONS, SEASON_NAMES, UNDATED, IN_PRESS, readSpecialYear } from './dateForms.js';
import { EDITORIAL_ROLES, EDITORIAL_ROLE_WORDS, PART_LABEL_WORDS } from './editorialRoles.js';

/** The roles after an author list, one or several: "Smith, J. (Ed.).", "Lee, K. (Ed. & Trans.)." */
const TRAILING_EDITORIAL_ROLES = new RegExp(String.raw`\s*\(\s*${EDITORIAL_ROLES}\s*\)\s*\.?\s*$`, 'i');
/** A role after one contributor of several: "Geller, P. (Director), & Spencer, R." */
const INNER_EDITORIAL_ROLES = new RegExp(String.raw`(?<=[\p{L}.])\s*\(\s*${EDITORIAL_ROLES}\s*\)(?=\s*(?:,|&|and\s))`, 'giu');
import { maskOwnDoiFooters, ownDoiOfPaper } from './doiCitationDetector.js';
import type { CitationStyleType } from './types.js';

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
  'ProFAN': ['ProFAN Consortium'],
  'NICE': ['National Institute for Health and Care Excellence'],
  'NHS': ['National Health Service'],
  'IBGE': ['Instituto Brasileiro de Geografia e Estatística'],
  'AAPOR': ['American Association for Public Opinion Research'],
  'US Census Bureau': ['United States Census Bureau'],
  'IACO': ['International Alliance of Carer Organizations'],
  'WWF': ['World Wildlife Fund', 'World Wide Fund for Nature'],
  'IUCN': ['International Union for Conservation of Nature'],
  'IPCC': ['Intergovernmental Panel on Climate Change'],
  'UNDP': ['United Nations Development Programme'],
  'FAO': ['Food and Agriculture Organization'],
  'ILO': ['International Labour Organization'],
  'USDA': ['United States Department of Agriculture'],
  'NOAA': ['National Oceanic and Atmospheric Administration'],
  'NRC': ['National Research Council'],
  'NAS': ['National Academy of Sciences'],
  'USGS': ['United States Geological Survey'],
  'DFID': ['Department for International Development'],
  'UNEP': ['United Nations Environment Programme'],
  'UNCTAD': ['United Nations Conference on Trade and Development'],
  'IOM': ['International Organization for Migration'],
  'UNHCR': ['United Nations High Commissioner for Refugees'],
  'UNAIDS': ['Joint United Nations Programme on HIV/AIDS'],
  'NHTSA': ['National Highway Traffic Safety Administration'],
  'SAMHSA': ['Substance Abuse and Mental Health Services Administration'],
  'BLS': ['Bureau of Labor Statistics'],
  'GAO': ['Government Accountability Office'],
  'CBO': ['Congressional Budget Office'],
  'AAAS': ['American Association for the Advancement of Science'],
};

// Reverse lookup: full name to abbreviation
const ORGANIZATION_FULL_TO_ABBREV: Record<string, string> = {};
for (const [abbrev, fullNames] of Object.entries(ORGANIZATION_ABBREVIATIONS)) {
  for (const fullName of fullNames) {
    ORGANIZATION_FULL_TO_ABBREV[fullName.toLowerCase()] = abbrev;
  }
}

export interface ParsedReferenceAuthor {
  lastName: string;
  lastNameNormalized: string;
  firstName?: string;
  initials?: string;
  suffix?: string;           // Jr., III, etc.
  isOrganization: boolean;
}

export interface ParsedReference {
  raw: string;
  authors: ParsedReferenceAuthor[];
  authorCount: number;
  firstAuthorLastName: string;
  firstAuthorLastNameNormalized: string;
  secondAuthorLastName?: string;
  secondAuthorLastNameNormalized?: string;
  allAuthorLastNames: string[];
  allAuthorLastNamesNormalized: string[];
  year: string;
  yearSuffix?: string;
  title: string;
  source?: string;        // Journal name, book title, etc.
  volume?: string;
  issue?: string;
  pages?: string;
  doi?: string;
  url?: string;
  isGroupAuthor: boolean;
  groupName?: string;
  groupAbbreviation?: string;
  listNumber?: number;
  /** listNumber was not printed on the entry; it was recovered by `reconcileListNumbering`. */
  listNumberRecovered?: true;
  /**
   * The entry sits in a numbered list but its number was lost in text extraction and could not
   * be recovered with certainty. A numeric citation to it cannot be verified (never guessed).
   */
  listNumberLost?: true;
  type: 'journal' | 'book' | 'chapter' | 'website' | 'report' | 'unknown';
}

// Legacy interface for backward compatibility
export interface Author {
  lastName: string;
  firstName?: string;
  initials?: string;
}

// Surname-particle prefix for the reference-SPLITTER boundary regexes (APA / Harvard
// / AOM concatenation splitters + the generic splitIntoReferences opener). A reference
// whose first author has a particle surname must be split ON the particle, not on the
// bare surname — otherwise the whole entry is swallowed into the previous reference and
// never parsed. This single shared constant replaces four hand-copied particle lists
// that had drifted incomplete: they omitted "Ben"/"Bin"/"Ibn"/"Ter"/"Der", so
// "Ben Mimoun, M. S., Poncin, I., & Garnier, M. 2012." (and every other particle-surname
// entry) was dropped, cascading into 6+ unmatched in-text citations
// (regression testing 2026-07-04, R-0177 Sonnet audit on annals_1). Kept in sync with
// COMPOUND_SURNAME's particle set in citationDetector.ts. Each alternative allows both
// cases so it matches at a mid-block boundary (Ben) and a lowercased continuation (ben).
const REF_SPLIT_PARTICLE =
  `(?:(?:[Dd]e[l]?|(?:[Vv]an|[Ii]n|[Oo]p)\\s*['’‘]t|['’‘]t|[Oo]p\\s+[Dd]e|[Aa]uf\\s+[Dd]er|[Vv]an|[Vv]on|[Zz]u[rm]?|[Vv]om|[Dd]i|[Dd]a|[Ll][ea]|[Ee]l|[Aa]l|[Dd]e[nr]|[Dd]ella|[Dd]os|[Dd]as|[Dd]u|[Mm]c|[Mm]ac|[Oo]['']|[Tt]e[nr]|[Bb]en|[Bb]in|[Ii]bn)\\s+)*`;

/** A comma, then the dots that shorten an author list: ", ...", ", . . .", ", …". Only one way to match, so it cannot backtrack. */
const LIST_ELLIPSIS = `(?:\\.\\s?\\.\\s?\\.|…)(?:\\s*,)?`;
const LIST_ELLIPSIS_AT_END = /[,.]\s{1,3}(?:\.\s?\.\s?\.|…)(?:\s?,)?(?:\s?(?:&|and))?$/;
/** A word of an author list: a name or particle, initials, "Jr.", "(Fanli)", "&" or the dots. "Press." or "4," ends the list. */
const AUTHOR_LIST_WORD = /^(?:[†‡*§]?[\p{L}\p{M}\p{Sk}'’‘-]+,?|(?:\p{L}\p{M}*\p{L}?\p{M}*\.-?)+,?|(?:Jr|Sr|St)\.,?|\([\p{L}'’.-]+\),?|&|\.{1,3},?|…,?)$/u;
/**
 * Where the shortened author list that `before` ends in begins ("Brandt, M. J., Geller, J., ..." of
 * "... Woods, A. E. (2014)"): what follows the dots is then its last author, never a new entry. The dots
 * read as the full stop that ends an entry, and the work was listed under Woods (0.7.98). -1 when the
 * text before the dots is no author list ("We tried, ... Turner, E. H. (2008)"), or when no name in it can
 * open an entry ("Blood groups, Vitamin C, ..."): the ordinary rules then decide, as they did in 0.7.97.
 * `from` is where the entry being read begins. If it opens with a name and has no date yet, it is still in
 * its author list whatever the list holds ("Jackson, J. C., Halberstadt., Balanovic, J., . . . Gelfand, M. (2019)").
 */
function shortenedListStart(before: string, from: number): number {
  if (!LIST_ELLIPSIS_AT_END.test(before.slice(-14))) return -1;
  const words = [...before.slice(-3000).matchAll(/\S+/g)];
  let k = words.length;
  while (k > 0 && AUTHOR_LIST_WORD.test(words[k - 1][0])) k--;
  for (; k + 1 < words.length; k++) {
    // "Surname, A." or "Surname AB,"; a particle before it belongs to it
    if (!/^[†‡*§]?(?:[dDlL]['’‘])?\p{Lu}[\p{L}\p{M}\p{Sk}'’‘-]+,?$/u.test(words[k][0]) || !/^(?:\p{Lu}\p{M}*\.|\p{Lu}{1,3}[.,]?$)/u.test(words[k + 1][0])) continue;
    let first = k;
    while (first > 0 && /^(?:van|von|de[lnr]?|di|da|du|la|le|te[nr]|zu[rm]?|vom|auf|op|in|['’‘]t|van['’‘]t)$/i.test(words[first - 1][0])) first--;
    // After a comma or "&" the name is a later author, or the place that closes the entry before
    // ("Cambridge, MA. Brandt MJ, ..."); after a lower-case word it is prose ("We tried Plan B, ...").
    if (first > 0 && /(?:[,&]|^\p{Ll}+)$/u.test(words[first - 1][0])) continue;
    return Math.max(0, before.length - 3000) + (words[first].index ?? 0);
  }
  const entry = before.slice(from);
  const undated = !/\b(?:19|20)\d{2}|\bn\.\s?d\b|\bpress\b|forthcoming|\bprep/i.test(entry);
  if (undated && /^\s*[†‡*§]?(?:\p{Ll}[\p{Ll}'’‘]*\s+)*\p{Lu}[\p{L}\p{M}\p{Sk}'’‘-]+,?\s+\p{Lu}(?:\.|\p{Lu}{0,2}[.,])/u.test(entry)) return from;
  return -1;
}
/** An OSF id cut off its link by a space ("OSF.IO/ JVZE5 Posit Team. (2023)") is not the start of a name. */
const OSF_ID_AFTER_LINK = (before: string, after: string): boolean =>
  /osf\.io\/$/i.test(before) && /^[A-Z\d]{5}\s/.test(after);

// The "Month D." remainder of a FULL PUBLICATION DATE, left at the head of the
// title section when the year matcher consumed only the year from
// "2023, January 10.". Stripped so the title starts at the real title.
//
// The DAY number is REQUIRED. Without it, a month-only head would also match
// "Author. 2023. March. Journal of Applied Psychology." — where "March." is a
// legitimate one-word title — and promote the journal into the title. Month-only
// heads are therefore left to the single-word branch, which has a prose guard.
// An ordinal day ("June 3rd.") and an abbreviated month ("Jan. 10.") are
// accepted; a month+YEAR ("May 2023.") is not stripped, since a 4-digit number
// is not a day. Anchored at the string start and requiring the trailing period,
// so a genuine title merely BEGINNING with a month word ("March of the
// machines.") is untouched.
// (regression testing 2026-08-04, amd_1; shape corrected after a codex
// cross-model review reproduced three defects in the first attempt.)
const REF_LEADING_FULL_DATE = new RegExp(
  String.raw`^(?:${MONTH_NAMES}|Sept|(?:${MONTH_ABBREVIATIONS.split('|').filter((m) => m !== 'Sept').join('|')})\.?)\s+\d{1,2}(?:st|nd|rd|th)?\.\s*`,
  'i',
);

// Name suffixes to extract
const NAME_SUFFIXES = ['Jr', 'Jr.', 'Sr', 'Sr.', 'III', 'II', 'IV', 'V', 'VI'];

/**
 * The date an entry prints after its year: a month or a season, a day, a day range ("2008, Spring",
 * "2020, March 11", "2019, May 5-7"). One definition for every step that recognises an entry's
 * date: each kept its own list, so a season was no date to the year reader and the entry was
 * dropped, and a month was no date to the organisation opening (0.7.96).
 */
const ENTRY_DATE_TAIL = String.raw`,\s*(?:${MONTH_NAMES}|${SEASON_NAMES})(?:\s+\d{1,2}(?:\s*[-–]\s*\d{1,2})?)?`;
/** The words that mark a name as an organisation's ("committee", "association", "university"). */
const ORG_KEYWORDS = [
  'organization', 'organisation', 'association', 'institute', 'instituto',
  'agency', 'foundation', 'committee', 'council', 'department', 'bureau',
  'board', 'commission', 'center', 'centre', 'administration', 'service',
  'office', 'ministry', 'university', 'college', 'society', 'academy',
  'corporation', 'company', 'consortium', 'authority', 'tribunal',
  'collaboration', 'network', 'initiative',
];
/** One of {@link ORG_KEYWORDS} as a word of a name, capitalised or not. */
const ORG_KEYWORD_WORD = String.raw`(?:${ORG_KEYWORDS.map((k) => `[${k[0].toUpperCase()}${k[0]}]${k.slice(1)}`).join('|')})`;
/**
 * An organisation's name printed partly in lower case ("Committee on publication ethics", "World
 * Health organization"): a capitalised first word, then words in either case, and one of the words
 * is an organisation word. Without that word a capitalised line of prose would pass as a name, so
 * the lower-case form is accepted only with it (0.7.96).
 */
const ORG_NAME_WITH_LOWER_CASE = (maxMore: number, firstWord: string): string =>
  String.raw`(?=[^.()\n]{0,160}?\b${ORG_KEYWORD_WORD}[a-z]*\b[^.()\n]{0,160}?(?:\.?\s*\(|\.\s+(?:19|20)\d{2}[a-z]?\.))${firstWord}(?:\s+(?:${ORG_NAME_WORD}|[a-zà-ÿ][\wà-ÿ'’&-]*)){1,${maxMore}}`;
/** One word of an organisation's name: "Pew", "Health", "U.S.-based", "Johnson&Johnson". */
const ORG_NAME_WORD = String.raw`[A-ZÀ-Ÿ][\wÀ-ÿ'’&-]*`;
/**
 * An organisation's name as it opens an entry: a word, then up to `maxMore` more words or joining
 * words ("World Health Organization", "Office of Management and Budget"). One shape for every
 * opening; only the length differs. At a line start a longer name is safe (12 more words); inside
 * a run of text, where any capitalised phrase could pose as a name, the limit is 8 (0.7.96 review).
 * The name may end in its acronym in brackets ("World Health Organization (WHO)"); the shape
 * stopped at the bracket, so the entry stayed inside the one before it (0.7.96, d-27c18e).
 * Its last word may be in lower case after two words, an acronym or Posit ("R Core team", "JASP team", 0.7.98), as
 * ORG_LOWER_LAST in citationDetector.ts reads it in a citation.
 */
const orgNameShape = (maxMore: number, firstWord = ORG_NAME_WORD): string =>
  String.raw`(?:(?:${firstWord}(?:\s+${ORG_NAME_WORD}){1,${maxMore}}|[A-Z]{2,}|Posit)\s+(?:team|collaboration|consortium)|${firstWord}(?:\s+(?:of|for|and|the|on|in|&|${ORG_NAME_WORD})){0,${maxMore}}|${ORG_NAME_WITH_LOWER_CASE(maxMore, firstWord)})(?:\s+\([A-Z][A-Z&-]+\))?`;
const ORG_NAME_AT_LINE_START = orgNameShape(12);
/** Inside text the name may also open with dotted capitals ("U.S. Census Bureau"). */
const ORG_NAME_IN_TEXT = orgNameShape(8, String.raw`(?:(?:\p{Lu}\.){2,}|${ORG_NAME_WORD})`);
/** Every date an entry prints in parentheses: "(2008)", "(2008b)", "(2008, Spring)", "(n.d.)", "(in press)". */
const ENTRY_PAREN_DATE = String.raw`(?:19|20)\d{2}[a-z]?(?:${ENTRY_DATE_TAIL})?|${UNDATED}|${IN_PRESS}`;

// Regex patterns for reference components
const REFERENCE_PATTERNS = {
  // Year in parentheses with optional month or season and day:
  // (2020) or (2020a) or (n.d.) or (in press) or (2024, March 26) or (2024, March) or (2008, Spring)
  // or (2019, May 5-7) or (2024, 26). Also handles month-first: (May 05, 2020) or (March 2024)
  year: new RegExp(
    String.raw`\((\d{4}[a-z]?(?:${ENTRY_DATE_TAIL}|\d{1,2})?|(?:${MONTH_NAMES})\s+\d{1,2},\s*\d{4}|(?:${MONTH_NAMES})\s+\d{4}|${UNDATED}|${IN_PRESS})\)`,
    'i',
  ),

  // DOI pattern
  doi: /(?:https?:\/\/)?(?:dx\.)?doi\.org\/([^\s]+)|doi:\s*([^\s]+)/i,

  // URL pattern
  url: /https?:\/\/[^\s]+/,

  // Journal volume/issue/pages: 45(2), 123-145
  journalInfo: /(\d+)\((\d+)\),?\s*(?:pp?\.\s*)?([\d–\-]+)/,

  // Organization author pattern. Two shapes:
  //   (a) Leading-keyword orgs ("World Health Organization", "Royal Society"): the
  //       name STARTS with a known institutional word. Kept verbatim — this is the
  //       high-frequency, low-risk shape and a bare capitalized-word run would
  //       over-match a personal-author sentence opener.
  //   (b) Suffix-keyword orgs ("Open Science Collaboration", "JASP Team",
  //       "Collaborative Open-science REsearch (CORE)"): the name ENDS in an
  //       org-suffix word or a parenthetical acronym, with an arbitrary capitalized
  //       (and hyphen-compound) leading run. The head word ("Open", "Collaborative")
  //       is not in the (a) whitelist, so without this branch the extractor keyed the
  //       author on the tail ("Science Collaboration", dropping "Open") or — when the
  //       name ends in "(CORE)." — failed entirely and the entry was lost. The
  //       distinctive tail (suffix word, or "(ACRONYM)", immediately before the
  //       "(year)") is what keeps a personal author from matching. (Scimeto-
  //       iterate R-0177 audit 2026-06-26 — xiao_2021 Open Science Collaboration / CORE.)
  organizationAuthor: /^((?:World|American|National|United|International|European|Centers|Federal|British|Canadian|Australian|Royal|Institute|University|Department|Ministry|Office|Bureau|Agency|Council|Committee|Commission|Board|Foundation|Association|Organization|Society|Academy|ProFAN)[A-Za-z\s&,]+?|[A-ZÀ-Ÿ][A-Za-zÀ-ÿ&,'-]*(?:\s+[A-ZÀ-Ÿ][A-Za-zÀ-ÿ&,'-]*)*?(?:\s+(?:Collaboration|Collaborative|Research|REsearch|Consortium|collaboration|consortium|team|Network|Initiative|Project|Team|Group)|\s+\([A-ZÀ-Ÿ]{2,}\)))(?:\.\s*\(|\s+\()/,

  // Ellipsis pattern for 21+ authors
  ellipsis: /\.{3}|…|,\s*\.\.\.\s*,|\.\s+\.\s+\./,
};

// Patterns to strip from the beginning of references (meta-analysis markers, etc.)
const REFERENCE_PREFIX_PATTERNS = [
  /^\s*\*+\s*/,           // Asterisks: *, **, ***
  /^\s*†+\s*/,            // Daggers: †, ††
  /^\s*‡+\s*/,            // Double daggers: ‡
  /^\s*§+\s*/,            // Section signs: §
  /^\s*¶+\s*/,            // Pilcrow: ¶
  /^\s*#+\s*/,            // Hash: #
  /^\s*#\d+(?:Matched)?\s*/i, // #1Matched, #1, etc.
  /^\s*\d{1,3}(?=[A-ZÀ-Ÿ])/,  // Number directly attached to author: "1Burnett" → "Burnett"
  /^\s*\d+\s+citations\s*/i,  // "46 citations"
  /^\s*Not processed yet\s*/i, // Noise from some PDF tools
  /^\s*can jigsaw classroom increase learning outcomes.*?\d*\s*/i, // Specific title noise
  /^\s*\d+\.\s*/,         // Numbered: 1. 2. 3.
  /^\s*\d{1,3}\)\s+(?=[A-ZÀ-Ÿ])/,  // Numbered: 1) 2) 3) before a name (0.7.96)
  /^\s*\d{1,3}\s+(?=[A-ZÀ-Ÿ])/,  // Number with space before author: "1 Straume" (BMJ Open style)
  /^\s*\[\d+\]\.?\s*/,    // Bracketed numbers: [1] [2] or [1]. [2].
  /^\s*\(\d+\)\s*/,       // Parenthetical numbers: (1) (2)
  /^\s*[a-z]\.\s*/,       // Lettered: a. b. c. (lowercase only — don't strip uppercase initials)
  /^\s*\[[a-z]\]\s*/i,    // Bracketed letters: [a] [b]
  /^\s*•\s*/,             // Bullet points
  /^\s*[-–—]\s*/,         // Dashes
];

/**
 * Normalize a name for comparison
 * Handles accents, hyphens, apostrophes, special characters, and case
 */
export function normalizeName(name: string): string {
  return normalizeAuthorName(name);
}

/**
 * Extract suffix from a name
 * Returns [nameWithoutSuffix, suffix]
 */
function extractNameSuffix(name: string): [string, string | undefined] {
  for (const suffix of NAME_SUFFIXES) {
    const suffixPattern = new RegExp(`,?\\s*${suffix.replace('.', '\\.')}\\s*$`, 'i');
    if (suffixPattern.test(name)) {
      return [name.replace(suffixPattern, '').trim(), suffix.replace('.', '')];
    }
  }
  return [name, undefined];
}

/**
 * Check if text looks like an organization name
 */
function isOrganizationName(text: string): boolean {
  const lower = text.toLowerCase();

  // Check against known abbreviations
  if (text.toUpperCase() in ORGANIZATION_ABBREVIATIONS) {
    return true;
  }

  // Check against known full names
  if (lower in ORGANIZATION_FULL_TO_ABBREV) {
    return true;
  }

  // All-caps names of 3+ characters are likely organization abbreviations (NICE, NHS, IBGE, AAPOR)
  if (/^[A-Z]{3,}$/.test(text.trim())) {
    return true;
  }

  // Check for organization keywords
  if (ORG_KEYWORDS.some(keyword => lower.includes(keyword))) return true;

  // Short, common org-suffix words ("JASP Team", "R Core Team", a working "Group")
  // need a WORD boundary so a personal surname that merely CONTAINS them
  // ("Steamer", "Grouping") is not misclassified as an organization.
  // (regression testing 2026-06-07e — O4 JASP Team org-author reference.)
  return /\b(?:team|group)\b/.test(lower);
}

/**
 * Get abbreviation for an organization name
 */
function getOrganizationAbbreviation(name: string): string | undefined {
  const lower = name.toLowerCase();
  return ORGANIZATION_FULL_TO_ABBREV[lower];
}

/**
 * Parse a single author string into ParsedReferenceAuthor
 * Handles: "Smith, J. A.", "van der Berg, J.", "Smith, J. A., Jr."
 */
function parseAuthor(authorStr: string): ParsedReferenceAuthor | null {
  const trimmed = authorStr.trim();
  if (!trimmed || trimmed.length < 2) return null;

  // Check if it's an organization
  if (isOrganizationName(trimmed)) {
    return {
      lastName: trimmed,
      lastNameNormalized: normalizeName(trimmed),
      isOrganization: true
    };
  }

  // Pattern: "LastName, FirstName Initials" or "LastName, Initials"
  // Also handles: "van der Berg, J. A." or "O'Brien, K."
  const commaMatch = trimmed.match(/^([^,]+),\s*(.+)$/);

  if (commaMatch) {
    let lastName = commaMatch[1].trim();
    let firstNamePart = commaMatch[2].trim();

    // Extract suffix from first name part (e.g., "J. A., Jr.")
    const [firstNameWithoutSuffix, suffix] = extractNameSuffix(firstNamePart);
    firstNamePart = firstNameWithoutSuffix;

    // Extract initials vs full first name
    // Hyphenated initials ("J.-P.", "M.-A.") are initials too (d-5bc58e sibling).
    const initialsMatch = firstNamePart.match(/^([A-Z]\.?[\s-]*)+$/);
    const initials = initialsMatch ? firstNamePart.replace(/\s+/g, ' ').trim() : undefined;
    const firstName = initialsMatch ? undefined : firstNamePart;

    return {
      lastName,
      lastNameNormalized: normalizeName(lastName),
      firstName,
      initials,
      suffix,
      isOrganization: false
    };
  }

  // No comma — check for Vancouver/Harvard "LastName Initials" (e.g., "Smith JA",
  // "Penk W", and hyphenated initials "Betz H-G", "Jin Z-C"). The initials group
  // admits an internal hyphen so a hyphenated given name ("Hans-Georg" → "H-G")
  // is parsed as initials, not folded into the surname. Without this, "Betz H-G"
  // collapses to lastName "Betz H-G" and never matches its reference.
  // The initials may carry periods ("Wang C.", "Ho C. S.": the Frontiers form), which kept the
  // initial in the surname key ("wang c") and lost it as an initial (0.7.94).
  const vcStyleMatch = trimmed.match(/^(.+?)\s+([A-Z](?:(?:\.\s?|-|\.-)?[A-Z]){0,3}\.?)$/);
  if (vcStyleMatch && vcStyleMatch[1].length >= 2) {
    const ln = vcStyleMatch[1].trim();
    const ini = vcStyleMatch[2];
    // Only treat as Vancouver/Harvard if the "initials" part is truly initials
    // (not an acronym name) and the last-name part starts with a capital + lowercase.
    const initialLetters = ini.replace(/[^A-Z]/g, '');
    if (/^[A-ZÀ-Ÿ][a-zà-ÿā-ž]/.test(ln) && initialLetters.length <= 4) {
      return {
        lastName: ln,
        lastNameNormalized: normalizeName(ln),
        initials: initialLetters.split('').join('. ') + '.',
        isOrganization: false,
      };
    }
  }

  // Just a last name or organization
  return {
    lastName: trimmed,
    lastNameNormalized: normalizeName(trimmed),
    isOrganization: isOrganizationName(trimmed)
  };
}

/**
 * Parse authors from the author section of a reference
 * Handles multiple authors separated by commas and "&"
 */
function parseAuthorsFromSection(authorSection: string): ParsedReferenceAuthor[] {
  const authors: ParsedReferenceAuthor[] = [];

  // Strip a trailing "et al." so the leading author parses. Harvard reference
  // lists write the truncated author form WITHOUT a comma ("Algan Y et al.",
  // "Autor DH et al."); without this, the whole string collapses into one bogus
  // surname ("Algan Y et al.") that never matches the reference's real first
  // author. Also covers Vancouver "Smith JA, et al." and APA "Smith, J., et al.".
  // "et al." is always the tail of an author list, so a trailing-only strip is
  // safe (a title is never inside the author section). The dropped co-authors
  // don't affect first-author + year matching. (regression testing 2026-06-12
  // — bjps_1: 25 Harvard "et al." refs mis-keyed on the first author.)
  // An edited work lists its editors as its authors, with the role after them: "Smith, J.
  // (Ed.). (2010)." The role read as a second author "J. (Ed.)." (0.7.96). Only at the END of
  // the author section: "In H. Aguinis (Ed.), Title" inside an entry is another matter (below).
  // Before the "et al." strip, which stops at the role: "Smith, J., Lee, K., et al. (Eds.)."
  // kept "et al." and lost every author after the first (0.7.96 review).
  authorSection = authorSection.replace(TRAILING_EDITORIAL_ROLES, '').trim();
  // A role after each contributor (APA 7 film and recording entries): "Geller, P. (Director),
  // & Spencer, R. (Producer)." read "P. (Director)" as an author, and since 0.7.96 lost Geller
  // altogether (release corpus comparison).
  authorSection = authorSection.replace(INNER_EDITORIAL_ROLES, '');
  // Only the last "&" joins the list: "Williams, M., & Ahlberg, J., & Morris, E." (two roles
  // stripped from "Williams, M., & Ahlberg, J. (Producers), & Morris, E. (Director).") lost
  // Williams (present before 0.7.95; release corpus comparison, 0.7.96).
  authorSection = authorSection.replace(/,\s*&\s+(?=[^&]*,\s*&\s)/g, ', ');
  authorSection = authorSection.replace(/[,;]?\s*\bet\s+al\.?\s*$/i, '').trim();
  // A list cut before "et al." ("Zhang J," in a Nature-styled paper) or before a year printed
  // after a comma (Elsevier "Abadie, A., Hainmueller, J., 2010.") ends in a separator, which
  // the author pattern's lookahead cannot pass, so the last author was lost (d-cba02b).
  authorSection = authorSection.replace(/[\s,;]+$/, '');

  // Strip a parenthesized PREFERRED-NAME aside inside the author list. Some authors
  // publish under a given name that differs from their legal first name, and journals
  // print it parenthesized in the author list:
  //
  //   "Fox, J., (Grace) Ahn, S. J., Janssen, J. H., ... & Bailenson, J. N. 2015."
  //
  // The `authorPattern` lookahead after "Fox, J.," requires `,\s*[A-ZÀ-Ÿ]` (or a
  // particle); it sees "(" instead, the match fails, and the scan resyncs at the NEXT
  // parseable author — silently DROPPING the first author "Fox" and keying the whole
  // reference on "Ahn". A reference keyed on the wrong author cannot match its in-text
  // citations, and the drop is invisible because the remaining authors parse cleanly.
  //
  // Only a short alphabetic aside is stripped (a preferred given name), so genuine
  // parenthesized content that is not a name — a year, "(2nd ed.)" — cannot match.
  //
  // Editorial ROLE words are excluded EXPLICITLY rather than relying on their trailing
  // period: upstream normalization can drop it, and a period-less "(Ed)" then matched
  // the aside pattern. Stripping it turned "In H. Aguinis (Ed.), Test-score banding…"
  // into a parseable pseudo-author, so annals_4 grew a SPURIOUS second "Aguinis 2004"
  // reference that out-competed the real "Aguinis & Harden 2004" for its in-text
  // citation (matching 0.9133 -> 0.9101). Caught by the 18-paper corpus gate, not by
  // the unit suite — the strip was correct on every string I tested in isolation.
  // Guarded by the NON-REGRESSION assertions in embeddedPreferredName.test.ts.
  // (regression testing 2026-08-04, annals_1 — R-0177 Sonnet audit, Fox 2015.)
  // The role list covers the SPELLED-OUT forms too ("Editor", "Editors", "Chair",
  // "Translator"), not just the abbreviations. A cross-model review (codex, 2026-08-04)
  // pointed out that excluding only "Ed"/"Eds" leaves the exact annals_4 pseudo-author
  // hazard open for any journal that spells the role out; the regex-level reproduction
  // confirmed "(Editor)", "(Editors)", and "(Chair)" were all being stripped.
  const EDITORIAL_ROLE = new RegExp(String.raw`^(?:${EDITORIAL_ROLE_WORDS}|${PART_LABEL_WORDS})$`, 'i');
  authorSection = authorSection
    .replace(
      /\(\s*([A-ZÀ-Ÿ][a-zà-ÿā-ž'’-]{1,20})\s*\.?\s*\)\s*(,?)/g,
      (whole, inner: string, trailingComma: string) => {
        if (EDITORIAL_ROLE.test(inner)) return whole;
        // A parenthesized aside IMMEDIATELY followed by a comma is a qualifier attached
        // to the PRECEDING surname — "Smith (Jones), A." (a former/alternate name) — not
        // a preferred given name introducing the FOLLOWING surname ("(Grace) Ahn"). The
        // two are distinguished only by that comma. Stripping the qualifier collapses
        // "Smith (Jones), A. 2020" onto the same first-author+year key as a genuinely
        // different "Smith, A. 2020", letting a citation resolve to the wrong target.
        // (codex cross-model review 2026-08-04; reproduced — two references became one.)
        if (trailingComma) return whole;
        return '';
      },
    )
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Check for organization author first
  const orgMatch = authorSection.match(REFERENCE_PATTERNS.organizationAuthor);
  if (orgMatch) {
    const orgName = orgMatch[1].trim();
    authors.push({
      lastName: orgName,
      lastNameNormalized: normalizeName(orgName),
      isOrganization: true
    });
    return authors;
  }

  // An organisation whose name contains "and" ("Centers for Disease Control and Prevention"):
  // with no comma or "&" in the section, an "and" inside an organisation name is not a
  // separator between two authors (d-d6d94d).
  if (!/[,&]/.test(authorSection) && /\band\b/.test(authorSection) &&
      isOrganizationName(authorSection.replace(/\.\s*$/, ''))) {
    authors.push({
      lastName: authorSection,
      lastNameNormalized: normalizeName(authorSection),
      isOrganization: true,
    });
    return authors;
  }
  // The same with "&" ("Ernst & Young Global"): no comma and no initial anywhere, and a name that
  // is an organisation (an organisation word, or a company word at its end), is one organisation
  // (0.7.96). Two-word surnames stay people: "De Dreu & Nijstad", "Lee & Van Lange", and "Re
  // Yoshimura & Hardin" (a page watermark's "Re" before the first name).
  const ampOrg = authorSection.replace(/\.\s*$/, '');
  if (!/,/.test(ampOrg) && !/\b\p{Lu}\./u.test(ampOrg) &&
      /^\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*)*\s+&\s+\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*)*$/u.test(ampOrg) &&
      (isOrganizationName(ampOrg) ||
        /\s(?:Global|Companies|Co|Inc|Ltd|LLC|LLP|PLC|Partners|Associates|Consulting|International|Industries|Holdings|Media)$/.test(ampOrg)) &&
      // initials printed without stops ("Smith J & Lee K") are people
      !ampOrg.split(/\s+/).some((w) => /^\p{Lu}{1,3}$/u.test(w))) {
    authors.push({ lastName: ampOrg, lastNameNormalized: normalizeName(ampOrg), isOrganization: true });
    return authors;
  }

  // Economics and Elsevier lists mix name orders ("Acemoglu, D., S. Johnson, and J. A.
  // Robinson"; "Angrist, Joshua D., Guido W. Imbens, and Donald B. Rubin"; "Cameron, A.,
  // Miller, Douglas"). The inverted-initials reader below reads none of these (d-cba02b).
  const mixed = readMixedOrderAuthors(authorSection);
  if (mixed) return mixed;

  // Split by the final "&" or "and" first
  let mainPart = authorSection;
  let lastAuthor: string | null = null;

  // Look for final "&" first (APA style — non-greedy finds the first &, [^&]+$ ensures it's the last)
  let ampersandMatch = authorSection.match(/^(.+?),?\s*&\s*([^&]+)$/);
  if (!ampersandMatch) {
    // Try "and" connector (Harvard/ASA/Chicago style — greedy finds the LAST "and")
    ampersandMatch = authorSection.match(/^(.+),?\s*\band\b\s*(.+)$/);
  }
  if (ampersandMatch) {
    mainPart = ampersandMatch[1].replace(/,\s*$/, '');
    lastAuthor = ampersandMatch[2].trim();
  }

  // Split main part by commas, but be careful with "LastName, Initials" pattern
  // Strategy: Look for patterns like "LastName, I. I.," and split on those
  const authorStrings: string[] = [];

  // Use a more sophisticated split that respects author boundaries
  // Pattern: LastName (possibly with particles or camelCase), comma, initials, then comma or end
  // Note: no `i` flag — `[a-z]` must be case-sensitive to avoid matching initials as names
  // LastName patterns:
  //   - Simple: Smith, García, O'Brien
  //   - CamelCase: DeScioli, LeBel, McCarthy, McKenzie, McNulty, DeWall
  //   - Particles with spaces: De Martino, van Dalen, von der Berg, El-Erian
  //   - Hyphenated: Zuniga-Fajuri, Kordes-de Vaal, Díaz-Loving
  // Particle prefixes that can appear before surnames (lowercase or capitalized).
  // `[Vv]an(?:['’][ts])?` admits the Dutch contracted tussenvoegsel "van 't" / "van 's"
  // written closed-up as "van't" / "van's" (e.g. "van't Veer, A. E.") — without the
  // apostrophe-letter the particle regex stops at "van", the `\s+` after it fails on the
  // apostrophe, and the surname parser drops the whole particle, keying the author as
  // "Veer" (chen: van't Veer 2016 matched the wrong reference). The bare "'t"/"'s"
  // alternative covers the particle written on its own ("'t Hart").
  // (regression testing 2026-06-25, chen — R-0177 second-model audit.)
  // "Ben"/"Ibn"/"Ter" added 2026-07-04 (R-0177 annals_1 audit): without "Ben" here,
  // "Ben Mimoun, M. S." parses its surname as "Ben" (the 2nd-surname-word branch is
  // outrun by the lookahead), keying the author "ben" — so the reference never matches
  // the gold's "Ben Mimoun" nor the in-text "Ben Mimoun et al." citations. Kept in sync
  // with REF_SPLIT_PARTICLE / COMPOUND_SURNAME.
  const particleAlt = "(?:[Vv]an(?:['’‘][ts])?|[Ii]n\\s+['’‘]t|[Oo]p\\s+(?:[Dd]e|['’‘]t)|[Aa]uf\\s+[Dd]er|['’‘][ts]|[Zz]u[rm]?|[Vv]om|[Vv]on|[Dd]e|[Dd]el|[Dd]er|[Dd]en|[Dd]i|[Dd]u|[Dd]a|[Dd]o|[Dd]os|[Dd]as|[Ll]a|[Ll]e|[Ee]l|[Aa]l|[Bb]en|[Bb]in|[Ii]bn|[Tt]er|[Aa]bd|[Aa]bu)";
  const authorPattern = new RegExp(
    // Up to TWO particle words ("van der Maas", "de la Cruz"): with one, a mid-list
    // "van der Maas" keyed as "der Maas" and swallowed the author before it (chen_2021_jesp
    // Wagenmakers 2012; tests/twoWordParticleMidList.test.ts).
    `(?:${particleAlt}\\s+){0,2}` +                // Optional particle prefix
    `(?:[A-ZÀ-Ÿ][A-Za-zÀ-ÿā-ž'-]+` +              // LastName (allows camelCase + Latin Extended-A, e.g. "Bartoš")
    // Optional "Smith van Berg" / "Garcia de la Cruz" continuation: one or two lowercase words
    // (two stacked middle particles read as one surname, as both in-text detectors read it; d-b25c80)
    `(?:(?:\\s+[a-z]+){1,2}(?:\\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+)` +
    `|\\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+)?` +                // OR one capitalized 2nd surname word ("Ross Russell")
    `(?:-(?:[a-z]+\\s+)?[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+)*)` + // Optional hyphenated part
    `\\s*,\\s*` +                                     // Comma separator
    `(?:[A-ZÀ-Ÿ]\\.?[-\\s]*)+` +                     // Initials (A. B. / AB / M.-A. hyphenated)
    `(?:,\\s*(?:Jr|Sr|II|III|IV)\\.?)?\\s*` +        // Optional suffix
    `(?=,\\s*[A-ZÀ-Ÿ]|,\\s*(?:${particleAlt}\\s+){1,2}[A-ZÀ-Ÿ]|$|\\.{3}|…)`, // Lookahead
    'g'
  );

  let match;

  while ((match = authorPattern.exec(mainPart)) !== null) {
    authorStrings.push(match[0].trim());
  }

  // If no matches with the sophisticated pattern, fall back to simpler approach
  if (authorStrings.length === 0) {
    // Strategy: split on commas, then re-join "LastName" + "Initials" pairs.
    // A comma-separated list like "DeScioli, P., Bruening, R." should produce
    // ["DeScioli, P.", "Bruening, R."] not ["DeScioli", "P.", "Bruening", "R."]
    const rawParts = mainPart.split(/,\s+/);
    let i = 0;
    while (i < rawParts.length) {
      const part = rawParts[i].trim();
      if (!part || part.match(/^\.{3}$|^…$/)) { i++; continue; }

      // Check if next part looks like initials (1-4 letters, possibly with periods
      // and hyphens between them — "M.-A.", "J.-P." — a hyphenated given name's
      // initials must count as initials, else the middle author is dropped and its
      // reference under-counts its authors, which then fails et-al matching:
      // "Camilleri, A. R., Cam, M.-A., & Hoffmann, R." lost "Cam" so the in-text
      // "Camilleri, Cam, & Hoffmann (2007)" never matched (regression testing
      // 2026-07-04, R-0177 annals_1 audit).
      const nextPart = rawParts[i + 1]?.trim();
      if (nextPart && /^[A-Z]\.?([-\s]*[A-Z]\.?)*$/.test(nextPart)) {
        // Check for suffix after initials (Jr., Sr., II, III, IV)
        const suffixPart = rawParts[i + 2]?.trim();
        if (suffixPart && /^(?:Jr|Sr|II|III|IV)\.?$/.test(suffixPart)) {
          authorStrings.push(`${part}, ${nextPart}, ${suffixPart}`);
          i += 3;
        } else {
          authorStrings.push(`${part}, ${nextPart}`);
          i += 2;
        }
      } else {
        // Part might be a full name without comma-separated initials, or a suffix
        // Skip standalone suffixes that got separated
        if (/^(?:Jr|Sr|II|III|IV)\.?$/.test(part)) { i++; continue; }
        authorStrings.push(part);
        i++;
      }
    }
  }

  // Add the last author (after &)
  if (lastAuthor && lastAuthor.length > 0) {
    // The list's closing period goes, but not the period of a final initial ("Lindqvist, C. D."
    // kept its "D" without it, unlike every author before the '&'; d-5bc58e).
    const cleanedLast = lastAuthor.replace(/(?<!(?:^|[\s.,-])[A-ZÀ-Ÿ])\.\s*$/, '').trim();
    if (cleanedLast.length > 0) {
      authorStrings.push(cleanedLast);
    }
  }

  // Parse each author string
  for (const authorStr of authorStrings) {
    // Skip ellipsis markers
    if (authorStr.match(/^\.{3}$|^…$/)) continue;

    const author = parseAuthor(authorStr);
    if (author) {
      authors.push(author);
    }
  }

  return authors;
}

const MIXED_INITIALS = /^(?:[A-ZÀ-Ÿ]\.[\s-]*){1,4}$|^[A-ZÀ-Ÿ]{1,3}$/;
/** A given name in the inverted pair "Surname, Given": one word plus optional middle initials. */
const MIXED_GIVEN = /^[A-ZÀ-Ÿ][a-zà-ÿā-ž'’-]+(?:\s+[A-ZÀ-Ÿ]\.)*$/;
/** "S. Johnson", "J. A. van der Berg": initials, then the surname. */
const MIXED_INITIALS_FIRST = /^((?:[A-ZÀ-Ÿ]\.[\s-]*){1,4})\s*((?:[a-z]{1,4}\s+){0,2}[A-ZÀ-Ÿ][A-Za-zÀ-ÿā-ž'’-]+(?:\s+[A-ZÀ-Ÿ][A-Za-zÀ-ÿā-ž'’-]+)?)$/;
/** "Guido W. Imbens", "Donald B. van Rubin": given name(s), optional initials, surname. */
const MIXED_FULL_NATURAL = /^([A-ZÀ-Ÿ][a-zà-ÿā-ž'’-]+(?:\s+(?:[A-ZÀ-Ÿ]\.|[A-ZÀ-Ÿ][a-zà-ÿā-ž'’-]+))*)\s+((?:[a-z]{1,4}\s+){0,2}[A-ZÀ-Ÿ][A-Za-zà-ÿā-ž'’-]+)$/;
const MIXED_SURNAME = /^(?:[A-Za-zà-ÿ'’]{1,4}\s+){0,2}[A-ZÀ-Ÿ][A-Za-zÀ-ÿā-ž'’-]+(?:\s+[A-ZÀ-Ÿ][A-Za-zÀ-ÿā-ž'’-]+)?$/;

/**
 * Read an author list whose co-authors are not all "Surname, Initials" (d-cba02b): an inverted
 * pair "Surname, Given" (initials or a full given name), or a co-author in natural order
 * ("S. Johnson", "Guido W. Imbens"). Returns null unless the list really is mixed (some author in
 * natural order, or a full given name in an inverted pair) and every part reads cleanly, so a
 * plain "Smith, J., & Jones, K." list stays with the existing reader.
 */
function readMixedOrderAuthors(section: string): ParsedReferenceAuthor[] | null {
  if (/\d|…|\.\.\.|\(/.test(section)) return null;
  const tokens = section
    .replace(/\.\s*$/, '.')
    .replace(/,?\s+(?:and|&)\s+/g, ', ')
    .split(/\s*,\s*/)
    .map(t => t.trim())
    .filter(Boolean);
  if (tokens.length < 3) return null;
  const authors: ParsedReferenceAuthor[] = [];
  let mixedSeen = false;
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    const next = tokens[i + 1];
    if (/^(?:Jr|Sr|II|III|IV)\.?$/.test(t)) {
      if (authors.length === 0) return null;
      authors[authors.length - 1].suffix = t.replace('.', '');
      i++;
      continue;
    }
    if (MIXED_SURNAME.test(t) && next && (MIXED_INITIALS.test(next) || MIXED_GIVEN.test(next))) {
      const given = next.replace(/\.$/, '').length > 1 && MIXED_GIVEN.test(next) && !MIXED_INITIALS.test(next);
      if (given) mixedSeen = true;
      authors.push({
        lastName: t,
        lastNameNormalized: normalizeName(t),
        ...(given ? { firstName: next } : { initials: next.replace(/\s+/g, ' ').trim() }),
        isOrganization: false,
      });
      i += 2;
      continue;
    }
    const ini = t.match(MIXED_INITIALS_FIRST);
    if (ini && authors.length > 0) {
      mixedSeen = true;
      authors.push({ lastName: ini[2], lastNameNormalized: normalizeName(ini[2]), initials: ini[1].trim(), isOrganization: false });
      i++;
      continue;
    }
    const nat = t.match(MIXED_FULL_NATURAL);
    if (nat && authors.length > 0) {
      mixedSeen = true;
      authors.push({ lastName: nat[2], lastNameNormalized: normalizeName(nat[2]), firstName: nat[1], isOrganization: false });
      i++;
      continue;
    }
    return null;
  }
  return mixedSeen && authors.length >= 2 ? authors : null;
}

/**
 * Parse year string and extract suffix
 * Handles various formats:
 * - 2020, 2020a (standard year with optional suffix)
 * - 2024, March 26 (year with month and day)
 * - 2024, March (year with month only)
 * - n.d., in press (special cases)
 */
function parseYear(yearStr: string): { year: string; suffix?: string } {
  // Handle year with month and/or day: "2024, March 26" or "2024, March"
  const dateMatch = yearStr.match(new RegExp(String.raw`^(\d{4})([a-z])?${ENTRY_DATE_TAIL}$`, 'i'));
  if (dateMatch) {
    return {
      year: dateMatch[1],
      suffix: dateMatch[2]?.toLowerCase()
    };
  }

  // Handle month-first format: "May 05, 2020" or "March 2024"
  const monthFirstMatch = yearStr.match(new RegExp(String.raw`^(?:${MONTH_NAMES})\s+(?:\d{1,2},\s*)?(\d{4})$`, 'i'));
  if (monthFirstMatch) {
    return { year: monthFirstMatch[1] };
  }

  // Handle standard year with optional suffix: "2020" or "2020a"
  const match = yearStr.match(/^(\d{4})([a-z])?$/i);
  if (match) {
    return {
      year: match[1],
      suffix: match[2]?.toLowerCase()
    };
  }

  // Handle special cases
  const special = readSpecialYear(yearStr);
  if (special) return special;

  return { year: yearStr };
}

/**
 * Extract list number from a reference prefix (1., [1], (1)) BEFORE stripping.
 */
function extractListNumber(raw: string): number | undefined {
  // Standard numbered: "1. ", "[1] ", "(1) " — limit to 4 digits to prevent bigint overflow
  // and "1) " before a name (0.7.96: an entry numbered "N)" kept its number in its text, unread).
  const m = raw.match(/^\s*(?:(\d{1,4})\.\s?|\[(\d{1,4})\]\.?\s?|\((\d{1,4})\)\s|(\d{1,3})\)\s+(?=[A-ZÀ-Ÿ]))/);
  if (m) {
    const num = parseInt(m[1] || m[2] || m[3] || m[4], 10);
    if (num > 0 && num <= 9999) return num;
  }
  // Number directly attached to author name: "1Burnett", "15Anderson"
  // Common in BJPsych and some other journals
  const m2 = raw.match(/^\s*(\d{1,3})(?=[A-ZÀ-Ÿ])/);
  if (m2) {
    return parseInt(m2[1], 10);
  }
  // Number with space before author: " 1 Straume" (BMJ Open style)
  const m3 = raw.match(/^\s*(\d{1,3})\s+(?=[A-ZÀ-Ÿ])/);
  if (m3) {
    return parseInt(m3[1], 10);
  }
  return undefined;
}

/**
 * Does a parsed reference's raw text actually read as an author BIOGRAPHY, not a
 * reference? Journals (esp. AOM: Academy of Management Annals / Perspectives /
 * Journal) print an "About the authors" block immediately after the reference
 * list. When a bio line carries a parenthetical year — "Herman Aguinis
 * (haguinis@gwu.edu) is the Avram Tucker Distinguished Scholar (2018)…",
 * "Jose R. Beltran (https://…) is an assistant professor…" — the reference
 * parser harvests the name as an author and the stray year as the year, emitting
 * a fabricated reference (an academic-integrity defect: a citation that does not
 * exist). citelink already strips bios in `extractReferenceSection` end-patterns,
 * but only in the INITIALS form ("Herman A. (email) is…"); the FULL-surname form
 * slipped through. This is the catch-all: reject any fully-parsed "reference"
 * whose raw matches an author-bio opening, keyed on the structural signature
 * (a contact paren + a biographical verb, or a "<Name> is a/an/the <role>"
 * grammar) — never on paper identity. Both signatures are bio-unique: a real
 * reference never carries an author-position email/URL followed by is/was/holds,
 * and a real reference's author block is "Surname, Initials" (comma after the
 * surname), which neither pattern matches.
 */
function looksLikeAuthorBio(raw: string): boolean {
  const s = (raw ?? '').trim();
  if (s.length < 16) return false;
  // 1) Name + (email / URL / www) in parens, then a biographical verb.
  //    "Herman Aguinis (haguinis@gwu.edu; www.hermanaguinis.com) is the …"
  //    "Jose R. Beltran (https://www.jrbeltran.org) is an assistant professor …"
  if (/^[A-ZÀ-Ÿ][A-Za-zÀ-ÿ'’.-]+(?:\s+[A-ZÀ-Ÿ][A-Za-zÀ-ÿ'’.-]*){1,5}\s*\([^)]*(?:@|https?:\/\/|www\.)[^)]*\)\s+(?:is|was|holds?|serves?|received|earned|has\s+been|currently)\b/i.test(s)) {
    return true;
  }
  // 2) "<First [Middle] Last> is a/an/the [<modifiers>] <academic role>" with no
  //    comma after the surname (real references put a comma there). Catches a bio
  //    that has no contact paren ("Anita Williams Woolley is an Associate
  //    Professor of Organizational Behavior …").
  if (/^[A-ZÀ-Ÿ][A-Za-zÀ-ÿ'’.-]+(?:\s+[A-ZÀ-Ÿ][A-Za-zÀ-ÿ'’.-]*){1,5}\s+(?:is|was)\s+(?:a|an|the)\s+(?:[A-Za-zÀ-ÿ]+\s+){0,4}(?:Professor|Scholar|Lecturer|Fellow|Researcher|Director|Chair|Dean|Provost|Candidate|Postdoc(?:toral)?|Scientist|Economist|Psychologist)\b/i.test(s)) {
    return true;
  }
  return false;
}

/**
 * A line that opens like a reference entry and carries its year: "Surname AB et al. (2018)",
 * "Surname MD, Other K. Title. 2019;", "Surname, A. (2018)", or an organisation "Ethics Committee
 * of X. (2019). Title". Used to keep such a line from being read as the end of the list.
 */
const PERSON_OPENING = /^[A-ZÀ-Ÿ][\wÀ-ÿā-ž'’-]+(?:\s+[A-ZÀ-Ÿ][\wÀ-ÿā-ž'’-]+)?(?:\s+[A-ZÀ-Þ]{1,3}(?:\s+et\s+al\.?|\s+and\s|\s*,\s|\s+\()|,\s+[A-ZÀ-Þ]\.)/;
const ORG_OPENING = new RegExp(
  String.raw`^(?!(?:Figure|Fig|Table|Appendix|Note|See|Supplementary|Supporting)\b)(?:[A-ZÀ-Ÿ][\w'’-]+(?:\s+(?:of|for|and|the|on|in|[A-ZÀ-Ÿ][\w'’-]+)){1,10}|${ORG_NAME_WITH_LOWER_CASE(10, String.raw`[A-ZÀ-Ÿ][\w'’-]+`)})\.?\s+\((?:19|20)\d{2}[a-z]?\)\.?\s+[A-Z“"‘']`,
);
function looksLikeReferenceOpening(line: string): boolean {
  if (ORG_OPENING.test(line)) return true;
  return PERSON_OPENING.test(line) &&
    /\((?:19|20)\d{2}[a-z]?\)|\b(?:19|20)\d{2}[a-z]?\s*[;.]/.test(line.slice(0, 260));
}

/**
 * PMC-hosted PDFs stamp a running page-header on EVERY page:
 *   "<Journal>. Author manuscript; available in PMC <Month> <Day>, <Year>."
 *   ("IEEE Access. Author manuscript; available in PMC 2026 February 25.")
 * docpluck's academic extraction preserves this header, and the reference parser
 * harvests "<Journal>" as an org author and the trailing PMC year as the year,
 * emitting a fabricated reference (an academic-integrity defect — a reference that
 * does not exist). The "available in PMC … <year>" phrasing is unique to the PMC
 * boilerplate; a real reference never carries it. Keyed on that signature, never on
 * paper identity. (regression testing 2026-06-25, ieee_access_2 — R-0177 audit.)
 */
function looksLikePmcManuscriptHeader(raw: string): boolean {
  return /\bauthor manuscript\b[^.]*\bavailable in pmc\b/i.test((raw ?? '').trim());
}

/**
 * An ORPHANED EDITOR LIST is the tail of an edited-book-chapter reference that got
 * split off into its own entry — typically when docpluck injects a running-header
 * page number mid-list, creating a spurious "bare year". A real chapter reads
 * "Author. Year. Chapter title. In <Eds.> (Eds.), Book: pages. City: Publisher."; the
 * orphan is just "<editor names> (Eds.), Book title: pages. City: Publisher. <year>"
 * — it BEGINS with the editor list (no leading "Author. Year. ChapterTitle.") and has
 * no chapter title of its own. citelink keys it as a phantom author+year reference.
 * Reject an entry whose author segment runs straight into "(Eds.),"/"(Ed.)," with no
 * preceding title and no DOI/URL. (regression testing cycle 7, amp_1 — the
 * "Baruch … (Eds.), Opening the black box of editorship … 2024" phantom split off the
 * Feldman 2008 chapter by a docpluck page-footer "2024"; R-0177 Sonnet re-audit.)
 */
function looksLikeOrphanedEditorList(ref: ParsedReference): boolean {
  const raw = (ref.raw ?? '').trim();
  if (ref.doi || ref.url) return false; // a real web/DOI entry is never this artifact
  if ((ref.title ?? '').trim()) return false; // a real chapter keeps its chapter title
  const edPos = raw.search(/\(Eds?\.\)\s*,/);
  if (edPos < 0) return false;
  // A REAL edited-book-chapter reference carries its publication YEAR before the editor
  // list: "Author. 2008. Chapter title. In <editors> (Eds.), …". The orphaned tail has
  // NO 4-digit year ahead of "(Eds.),"  — its only year is the trailing page-footer the
  // docpluck split attached. (A "." inside author initials — "A. M." — is NOT a sentence
  // break, so the year check is the reliable signal, not a period scan.)
  const head = raw.slice(0, edPos);
  return !/\b(?:19|20)\d{2}[a-z]?\b/.test(head);
}

/**
 * Repair a reference whose `title` is nothing but a URL / DOI.
 *
 * A website reference with an organizational author and no separate work title
 * ("ISARIC4C Comprehensive Clinical Characterisation Collaboration Website.
 * https://isaric4c.net.") has its only post-author text be the URL, so the title
 * extractor latches the URL into the `title` field — a URL is never a title, and
 * it scored as title-drift against the gold (whose title is the org-name "Website."
 * text before the URL). Reconstruct the title from the raw reference text up to the
 * URL/DOI (dropping a leading list number), leaving the URL in `ref.url`. No-op
 * unless the title is URL-only. (regression testing R-0177 audit 2026-06-26 —
 * nat_comms_2 ISARIC4C ref #47.)
 */
function repairUrlOnlyTitle(ref: ParsedReference): ParsedReference {
  const t = (ref.title ?? '').trim();
  if (!t) return ref;
  const isUrlOnly = /^(?:https?:\/\/|www\.|doi:|10\.\d)/i.test(t) || /^(?:dx\.)?doi\.org\//i.test(t);
  if (!isUrlOnly) return ref;
  const raw = (ref.raw ?? '').replace(/^\s*\[?\d{1,3}\]?\.?\s+/, '').trim();
  const urlStart = raw.search(/(?:https?:\/\/|\bwww\.|\bdoi:\s*\S|\b(?:dx\.)?doi\.org\/)/i);
  const before = urlStart > 0 ? raw.slice(0, urlStart).trim() : '';
  // Only use the pre-URL text when it carries real words (not itself a bare URL).
  if (before && /[A-Za-zÀ-ÿ]{3,}/.test(before)) {
    ref.title = before;
  } else {
    ref.title = '';
  }
  return ref;
}

/**
 * Parse all references from text
 */
/**
 * Trailing sentence punctuation and brackets after a DOI: ". , ;" and a dangling "[" always go;
 * ")" and "]" go only while the DOI holds more of them than of their openers.
 */
function stripUnopenedClosers(doi: string): string {
  let d = doi;
  const count = (ch: string) => d.split(ch).length - 1;
  for (;;) {
    const last = d.slice(-1);
    if (/[.,;[]/.test(last)) d = d.slice(0, -1);
    else if (last === ')' && count(')') > count('(')) d = d.slice(0, -1);
    else if (last === ']' && count(']') > count('[')) d = d.slice(0, -1);
    else return d;
  }
}

/**
 * Why a value read from a reference entry was not reported, counted by reason
 * ("doi:not-doi-shaped", "doi:labelled-not-doi"). Pass an empty object to `parseReferences`.
 */
export type ReferenceRejectCounts = Record<string, number>;

export function parseReferences(rawText: string, style?: CitationStyleType, rejects?: ReferenceRejectCounts): ParsedReference[] {
  return withRejectSink(rejects, () => parseReferencesCounted(rawText, style));
}

function parseReferencesCounted(rawText: string, style?: CitationStyleType): ParsedReference[] {
  // "Fernández‐González, F." and "O’Leary, N. A." (typographic hyphen / apostrophe inside the
  // name) were not split off as references at all: the entry-start patterns know only ASCII
  // "-" and "'". Same fold as the citation detectors, one character for one (debt d-dd6437).
  // The footer that carries the paper's own DOI is blanked first: a copy in the list was read as an
  // entry or joined the entry it interrupted (corpus diff 2026-12-06).
  const text = foldNameTypography(maskOwnDoiFooters(rawText));
  const refs = parseReferencesUnreconciled(text, style);
  // The paper's own DOI, from a footer the extraction joined to an entry, is no entry's DOI.
  const own = ownDoiOfPaper(rawText);
  if (own) for (const r of refs) if (r.doi?.toLowerCase() === own) delete r.doi;
  return reconcileListNumbering(refs, extractReferenceSection(text, style) ?? '', style);
}

const NUMBER_ONLY_LINE = /^\s*(?:\d{1,4}\.\s*){2,}$/;
/**
 * A "surname" that is a run of prose: three or more words in lower case after its first word
 * ("Although many researchers theorize that gesture"). Particles and an organisation's joining
 * words ("van der Berg", "National Bureau of Economic Research", "Committee on publication
 * ethics") break the run.
 */
const PROSE_AS_NAME = /^\S+(?:\s+\S+)*?(?:\s+(?!(?:of|and|for|the|on|in|to|at|with|a|an|de|der|den|van|von|la|le|du|da|di|del|y|&)\b)[a-z][a-z'-]*){3}/;
/**
 * An entry whose "author" is a run of prose and that carries no entry date of its own. A dated
 * entry whose name holds lower-case words ("BBC climate change poll. (2010).", "Índice de Paz
 * México. Identificar y medir … Institute for Economics & Peace. (2020).") is an entry: its date
 * follows the name or closes the entry. A note or a paragraph cites its years inside brackets
 * ("(e.g., McNeill, 1992)") and has neither (0.7.96 corpus comparison).
 */
/** A name with a verb of a sentence in it ("Phenotype definitions Discovery is conducted in the UK
 *  Biobank"): no person's or organisation's name says "is" or "were". */
const PROSE_VERB_IN_NAME = /\s(?:is|are|was|were|has|have|had|we|our)\s/;
function readsAsProseAuthor(ref: { authors: { lastName: string }[]; raw: string }): boolean {
  const name = ref.authors[0]?.lastName;
  if (!name || !(PROSE_AS_NAME.test(name) || PROSE_VERB_IN_NAME.test(name))) return false;
  const raw = ref.raw.trim();
  const at = raw.indexOf(name);
  const dateAfterName = at >= 0 && /^\.?\s*\((?:(?:19|20)\d{2}[a-z]?|n\.d\.|in press)/i.test(raw.slice(at + name.length));
  const dateAtEnd = /\((?:19|20)\d{2}[a-z]?\)\.?$/.test(raw);
  return !dateAfterName && !dateAtEnd;
}

/**
 * Two-column PDF layouts can print the list numbers as their own column, and text extraction
 * then emits them apart from their entries: a line "9. 10. 11. ... 39." and the entries with no
 * number at all (a numbered list read as 35 of 45, and "Citation [45] found but only 35
 * references listed"). Before this, an unnumbered entry took its POSITION as its number, so a
 * citation could be linked to the wrong work without any signal.
 *
 * Only for a numeric citation style (vancouver, ieee, nature, ama): in an author-year list a
 * stray "12. 13." line or a "3M Company" entry says nothing about numbering. In a numeric list
 * with an orphaned number line, or with any printed number beside an unnumbered entry:
 * - entries that are nothing but numbers are dropped (they are the orphaned column);
 * - a run of unnumbered entries between two known numbers gets the numbers in between, ONLY
 *   when the run is exactly as long as the gap (an orphaned number line bounds the end of the
 *   list); such entries carry `listNumberRecovered`;
 * - every other unnumbered entry carries `listNumberLost`, and nothing is guessed.
 * Lists with no numbering signal are returned unchanged.
 */
export function reconcileListNumbering(
  refs: ParsedReference[],
  refSection: string,
  style?: CitationStyleType,
): ParsedReference[] {
  if (!style || !['vancouver', 'ieee', 'nature', 'ama'].includes(style)) return refs;
  const orphans = new Set<number>();
  const collect = (line: string) => {
    for (const m of line.matchAll(/(\d{1,4})\./g)) orphans.add(parseInt(m[1], 10));
  };
  for (const line of refSection.split(/\r?\n/)) if (NUMBER_ONLY_LINE.test(line)) collect(line);
  const kept = refs.filter((r) => {
    if (!NUMBER_ONLY_LINE.test(r.raw)) return true;
    collect(r.raw);
    return false;
  });
  const explicit = kept.filter((r) => r.listNumber !== undefined);
  const unnumbered = kept.length - explicit.length;
  if (unnumbered === 0) return kept;
  // A list that printed no number at all keeps position as its numbering.
  if (orphans.size === 0 && explicit.length === 0) return kept;

  const ascending = explicit.every((r, i) => i === 0 || r.listNumber! > explicit[i - 1].listNumber!);
  const maxKnown = Math.max(0, ...explicit.map((r) => r.listNumber!), ...orphans);
  const out = kept.map((r) => ({ ...r }));
  let i = 0;
  while (i < out.length) {
    if (out[i].listNumber !== undefined) { i++; continue; }
    let j = i;
    while (j < out.length && out[j].listNumber === undefined) j++;
    const prev = i > 0 ? out[i - 1].listNumber! : 0;
    // The end of the list is known only from an orphaned number line.
    const next = j < out.length ? out[j].listNumber! : (orphans.size > 0 ? maxKnown + 1 : undefined);
    const fits = ascending && next !== undefined && next - prev - 1 === j - i;
    for (let k = i; k < j; k++) {
      if (fits) { out[k].listNumber = prev + 1 + (k - i); out[k].listNumberRecovered = true; }
      else out[k].listNumberLost = true;
    }
    i = j;
  }
  return out;
}

function parseReferencesUnreconciled(text: string, style?: CitationStyleType): ParsedReference[] {
  // Find the References/Bibliography section
  const refSection = extractReferenceSection(text, style);
  if (!refSection) {
    console.warn('No reference section found in document');
    return [];
  }

  // Split into individual references (usually by double newline or hanging indent)
  const rawRefs = splitIntoReferences(refSection, style);

  // Parse and deduplicate references
  const parsed = rawRefs
    .map(raw => parseReference(raw, style))
    .map(repairUrlOnlyTitle)
    .filter(ref => {
      // Strict validation: must have authors AND year to be considered valid
      // Or must have DOI/URL (web references)
      const isNumeric = style && ['vancouver', 'ieee', 'nature', 'ama'].includes(style);
      const hasValidStructure =
        (ref.authors.length > 0 && ref.year) || // Standard reference with author + year
        (ref.doi || ref.url) || // Web reference with DOI/URL
        (ref.listNumber !== undefined && ref.year) || // Numbered ref with year (numeric styles)
        (ref.listNumber !== undefined && isNumeric); // Numeric style: list number alone is sufficient (matching by position)

      // Additional check: filter out text that's clearly not a reference
      const rawLower = ref.raw.toLowerCase();
      const isMainText =
        rawLower.startsWith('in study') ||
        rawLower.startsWith('we extended') ||
        rawLower.startsWith('figure') ||
        rawLower.startsWith('table') ||
        rawLower.startsWith('note.') ||
        rawLower.startsWith('to guide') ||
        rawLower.match(/^\[-?\d+\.\d+/); // Confidence intervals

      // A note printed under the heading ("2. Participants who did not finish the task were
      // excluded … (see Smith, 2004) …") is read with a run of prose as its author (0.7.96). Only
      // in an author-year list: in a numbered one, dropping an entry would move every number.
      const proseAuthor = !isNumeric && readsAsProseAuthor(ref);
      return !rejectIf(!hasValidStructure, 'entry:no-author-and-year-or-link') &&
        !rejectIf(proseAuthor, 'entry:prose-as-author') &&
        !rejectIf(!!isMainText, 'entry:main-text') &&
        !rejectIf(looksLikeAuthorBio(ref.raw), 'entry:author-bio') &&
        !rejectIf(looksLikePmcManuscriptHeader(ref.raw), 'entry:manuscript-header') &&
        !rejectIf(looksLikeOrphanedEditorList(ref), 'entry:orphaned-editor-list');
    });

  // Deduplicate by raw text (case-insensitive, trimmed)
  // Include list number in key for numbered references (same paper at different positions is distinct)
  const seen = new Set<string>();
  const deduplicated: ParsedReference[] = [];

  for (const ref of parsed) {
    const textKey = ref.raw.trim().toLowerCase();
    const key = ref.listNumber !== undefined ? `#${ref.listNumber}:${textKey}` : textKey;
    if (!seen.has(key)) {
      seen.add(key);
      deduplicated.push(ref);
    }
  }

  // Fallback: if the declared style parser produced poor results,
  // the reference list might be in a different format (e.g., PMC reformats all refs
  // to Vancouver-like format). Try Vancouver parser as fallback.
  const goodRefs = deduplicated.filter(r => r.year && r.authors.length > 0).length;

  // Check for suspicious author names — if many authors have very short last names
  // (1-2 chars like "ND", "LK"), it means APA parser misinterpreted Vancouver-style
  // "LastName Initials" format as "LastName, Initials" and extracted initials as last names.
  let suspiciousAuthors = 0;
  let totalAuthors = 0;
  for (const ref of deduplicated) {
    for (const a of ref.authors) {
      totalAuthors++;
      if (a.lastName.length <= 2 && /^[A-Z]+$/.test(a.lastName)) {
        suspiciousAuthors++;
      }
    }
  }
  const hasSuspiciousAuthors = totalAuthors > 5 && suspiciousAuthors > totalAuthors * 0.2;

  const isNumericStyle = style && ['vancouver', 'ieee', 'nature', 'ama'].includes(style);
  const needsFallback = refSection.length > 500 && (
    deduplicated.length < 5 ||              // Very few refs parsed
    goodRefs < deduplicated.length * 0.3 || // Most refs are missing year or authors
    hasSuspiciousAuthors                     // Author names look like initials (misparse)
  );
  if (needsFallback) {
    // Try multiple alternative styles and pick the one with most valid refs.
    // This handles PMC reformatting (Vancouver), bare-year formats (AOM/ASA),
    // and numeric style misdetection (IEEE detected as Vancouver or vice versa).
    const fallbackStyles: CitationStyleType[] = isNumericStyle
      ? ['ieee', 'vancouver', 'apa']  // For numeric: try other numeric + APA
      : ['vancouver', 'apa', 'aom'];  // For author-year: try Vancouver + alternatives
    // Don't retry the same style that already failed
    const stylesToTry = fallbackStyles.filter(s => s !== style);

    // An entry counts only when its first author reads as a name: a numbered note under the
    // heading ("1. Although many researchers theorize that gesture and speech … (e.g., McNeill,
    // 1992)") gave the numbered reading one more entry than the author-year one, so it won and
    // every entry lost its co-authors and initials (0.7.96).
    const plausibleCount = (refs: ParsedReference[]) =>
      refs.filter((r) => r.year && r.authors.length > 0 && !readsAsProseAuthor(r)).length;
    if (plausibleCount(deduplicated) < goodRefs) countReject('entry:prose-as-author-not-counted');
    let bestFallbackRefs: ParsedReference[] = [];
    let bestFallbackGood = plausibleCount(deduplicated);

    for (const fbStyle of stylesToTry) {
      const fallbackRawRefs = splitIntoReferences(refSection, fbStyle);
      const fallbackParsed = fallbackRawRefs
        .map(raw => parseReference(raw, fbStyle))
        .map(repairUrlOnlyTitle)
        .filter(ref => {
          const hasValidStructure =
            (ref.authors.length > 0 && ref.year) ||
            (ref.doi || ref.url) ||
            (ref.listNumber !== undefined && ref.year);
          return hasValidStructure && !looksLikeAuthorBio(ref.raw);
        });
      const fallbackGoodRefs = plausibleCount(fallbackParsed);
      if (fallbackGoodRefs > bestFallbackGood) {
        bestFallbackGood = fallbackGoodRefs;
        bestFallbackRefs = fallbackParsed;
      }
    }

    if (bestFallbackRefs.length > 0) {
      const fallbackSeen = new Set<string>();
      const fallbackDedup: ParsedReference[] = [];
      for (const ref of bestFallbackRefs) {
        const textKey = ref.raw.trim().toLowerCase();
        const key = ref.listNumber !== undefined ? `#${ref.listNumber}:${textKey}` : textKey;
        if (!fallbackSeen.has(key)) {
          fallbackSeen.add(key);
          fallbackDedup.push(ref);
        }
      }
      return fallbackDedup;
    }
  }

  return deduplicated;
}

/**
 * Find the start position of the references section in the document text
 * Returns the character index where the references section begins, or null if not found
 * Only matches clear section headers (at start of line, possibly with formatting)
 * 
 * Supports various reference section headings including:
 * - References, Bibliography, Works Cited, Literature Cited
 * - Literature (standalone)
 * - Numbered sections (e.g., "1. References")
 * - Markdown headers (e.g., "# References")
 * - Underlined headers (e.g., "References\n---")
 */
const WIDENED_REFERENCE_HEADING =
  /(?:^|\n)[ \t]*(?:\d+(?:\.\d+)*\.?[ \t]*)?(?:References?|Referenser|Referências|Referencias|Références|Referenzen|Literaturverzeichnis|Bibliografía|Bibliografia|Bibliographie)[ \t]*(?::|[⁎*†‡]+|\(\d+\))?[ \t]*(?=\r?\n|$)/gi;

export function findReferenceSectionStart(text: string): number | null {
  // Look for common section headers - must be at start of line (possibly with whitespace)
  // and followed by newline or end of text
  const headerPatterns = [
    // Standard reference section headers
    /(?:^|\n)\s*(?:\d+\.?[ \t]*)?References\s*\n/i,           // "References" or "1. References" at start of line
    /(?:^|\n)\s*(?:\d+\.?[ \t]*)?Bibliography\s*\n/i,         // "Bibliography" or "1. Bibliography"
    /(?:^|\n)\s*(?:\d+\.?[ \t]*)?Works Cited\s*\n/i,          // "Works Cited"
    /(?:^|\n)\s*(?:\d+\.?[ \t]*)?Literature Cited\s*\n/i,     // "Literature Cited"
    /(?:^|\n)\s*(?:\d+\.?[ \t]*)?Literature\s*\n/i,           // "Literature" (standalone)
    /(?:^|\n)\s*(?:\d+\.?[ \t]*)?Cited Literature\s*\n/i,     // "Cited Literature"
    /(?:^|\n)\s*(?:\d+\.?[ \t]*)?Reference List\s*\n/i,       // "Reference List"
    /(?:^|\n)\s*(?:\d+\.?[ \t]*)?List of References\s*\n/i,   // "List of References"
    
    // End of document variants
    /(?:^|\n)\s*(?:\d+\.?[ \t]*)?References\s*$/i,            // "References" at end of document
    /(?:^|\n)\s*(?:\d+\.?[ \t]*)?Bibliography\s*$/i,          // "Bibliography" at end of document
    /(?:^|\n)\s*(?:\d+\.?[ \t]*)?Literature\s*$/i,            // "Literature" at end of document
    
    // Formatted headers
    /(?:^|\n)\s*#+\s*References\s*\n/i,                       // Markdown header: "# References"
    /(?:^|\n)\s*#+\s*Bibliography\s*\n/i,                     // Markdown header: "# Bibliography"
    /(?:^|\n)\s*#+\s*Literature\s*\n/i,                       // Markdown header: "# Literature"
    /(?:^|\n)\s*References\s*[-=]{2,}\s*\n/i,                  // Underlined: "References\n---"
    /(?:^|\n)\s*Bibliography\s*[-=]{2,}\s*\n/i,                // Underlined: "Bibliography\n---"
    /(?:^|\n)\s*Literature\s*[-=]{2,}\s*\n/i,                  // Underlined: "Literature\n---"
    /(?:^|\n)\s*R\s*E\s*F\s*E\s*R\s*E\s*N\s*C\s*E\s*S\s*\n/i, // Spaced "R E F E R E N C E S"
  ];

  // Collect ALL matching header positions — we'll pick the best one.
  // The actual reference section is usually the last one, but supplementary
  // material can contain a small secondary "References" section.
  const allCandidates: number[] = [];

  for (const pattern of headerPatterns) {
    const globalPattern = new RegExp(pattern.source, 'gi');
    let match;
    while ((match = globalPattern.exec(text)) !== null) {
      const idx = match.index ?? 0;
      // Deduplicate positions within 20 chars of each other
      if (!allCandidates.some(c => Math.abs(c - idx) < 20)) {
        allCandidates.push(idx);
      }
    }
  }

  // Headings printed another way (d-f6607d, found on the full corpus): a colon, the singular, a
  // footnote mark, a count, a two-level section number, a non-English word. These shapes are also
  // ordinary body lines ("Reference" heading a table column), so a candidate found only here
  // counts when reference entries follow it.
  for (const match of text.matchAll(WIDENED_REFERENCE_HEADING)) {
    const idx = match.index ?? 0;
    if (!allCandidates.some(c => Math.abs(c - idx) < 20) && entriesFollow(text, idx)) allCandidates.push(idx);
  }

  // A "Literature" heading is also a body-section title ("Literature" before a literature
  // review). Such a candidate counts only when reference entries follow it; otherwise, as the ONE
  // candidate, it put the reference section in the body: every later citation was read as part
  // of the reference list (d-c10254). Real "References"/"Bibliography" headings are not checked.
  for (let i = allCandidates.length - 1; i >= 0; i--) {
    const pos = allCandidates[i];
    const head = text.slice(pos, pos + 40).trim();
    if (/^(?:\d+\.?[ \t]*|#+\s*)?Literature\s*(?:[-=]{2,})?\s*(?:\n|$)/i.test(head) && !entriesFollow(text, pos)) {
      allCandidates.splice(i, 1);
    }
  }

  if (allCandidates.length > 0) {
    // Sort by position
    allCandidates.sort((a, b) => a - b);

    if (allCandidates.length === 1) {
      return allCandidates[0];
    }

    // When there are multiple candidates, pick the one with the most
    // reference-like entries in the following text. This avoids picking a
    // small supplementary "References" section over the main one.
    let bestIndex = allCandidates[allCandidates.length - 1]; // default: last
    let bestRefCount = 0;

    for (let ci = 0; ci < allCandidates.length; ci++) {
      const candidatePos = allCandidates[ci];
      // Sample the next 15000 chars after the heading, up to the next candidate: an early
      // candidate (a "Reference" column heading a table of studies) must not score the real
      // list that follows it (0.7.94 review).
      const next = allCandidates[ci + 1] ?? Infinity;
      const sample = text.slice(candidatePos, Math.min(candidatePos + 15000, next));
      // Count reference-like patterns: "(YYYY)" or "YYYY." or "[N]" at line starts
      const yearParenMatches = (sample.match(/\((?:19|20)\d{2}[a-z]?\)/g) || []).length;
      const yearDotMatches = (sample.match(/\b(?:19|20)\d{2}[a-z]?\./g) || []).length;
      const numberedMatches = (sample.match(/^\[\d+\]/gm) || []).length;
      const doiMatches = (sample.match(/doi\.org/gi) || []).length;
      const refCount = yearParenMatches + yearDotMatches + numberedMatches + doiMatches;

      if (refCount > bestRefCount) {
        bestRefCount = refCount;
        bestIndex = candidatePos;
      }
    }

    return bestIndex;
  }

  // Fallback: detect numbered reference lists without a header (e.g., PNAS format)
  // Look for a sequence of numbered entries like "1.\tAuthor..." starting in the last 40% of doc
  const minStart = Math.floor(text.length * 0.6);
  const tailText = text.slice(minStart);
  // Match "1." followed by tab/spaces and then an author initial pattern (e.g., "J. M. Wicherts")
  const numberedListMatch = tailText.match(
    /(?:^|\n)(1\.\s*\n?\s*(?:[A-ZÀ-Ÿ]\.\s*){1,3}[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+)/m
  );
  if (numberedListMatch && numberedListMatch.index !== undefined) {
    // Verify there's a "2." nearby (within 500 chars)
    const afterFirst = tailText.slice(numberedListMatch.index, numberedListMatch.index + 500);
    if (/\n2\.\s/m.test(afterFirst)) {
      return minStart + numberedListMatch.index;
    }
  }

  return null;
}

/**
 * Whether reference entries follow the heading at `pos`: at least two of the first 30 non-empty
 * lines after it open like an entry (a list number, or an author with a year), and prose does
 * not. Used to validate a heading word that is also a body-section title.
 */
function entriesFollow(text: string, pos: number): boolean {
  const lines = text.slice(pos).split('\n').slice(1).map(l => l.trim()).filter(Boolean).slice(0, 30);
  let entries = 0;
  for (const line of lines) {
    if (/^(?:\[\d{1,3}\]|\d{1,3}\.\s+[A-ZÀ-Ÿ])/.test(line) || AUTHOR_DATE_REFERENCE_START.test(line) ||
        looksLikeReferenceOpening(line)) entries++;
  }
  return entries >= 2 && entries * 4 >= lines.length;
}

/** Lines after a References header searched for a list that a heading block pushed down. */
const STACKED_HEADING_WINDOW = 120;
/** Reference starts required before the resumed scan trusts a position. */
const STACKED_HEADING_MIN_RUN = 3;
/** Non-start content lines allowed between two starts of the same run (wrapped references). */
const STACKED_HEADING_RUN_SPAN = 8;

/**
 * An author-date reference start: "Surname, I." / "Surname Name, I. I., &" with a year in parens.
 * U+0300-U+036F admits a combining accent: pdftotext writes "Albarracín" as "Albarracı" + U+0301.
 */
const AUTHOR_DATE_REFERENCE_START = new RegExp(
  String.raw`^[A-ZÀ-Ÿ][A-Za-zÀ-ÿā-ž\u0300-\u036f'’-]+(?:\s+[A-Za-zÀ-ÿā-ž\u0300-\u036f'’-]+)?,\s+(?:[A-ZÀ-Ÿ]\.\s*-?)+.*\((?:\d{4}[a-z]?(?:${ENTRY_DATE_TAIL})?|${UNDATED}|${IN_PRESS})\)`,
);
/**
 * Longer lines are not tested: a reference's first line is short, and the cap bounds the cost of
 * the `.*` scan on long prose or OCR lines (the initials group is flat, so it cannot backtrack
 * exponentially; a nested `(A.(-?A.)*)+` did, measured 2x per initial by the 2026-10-06 review).
 */
const AUTHOR_DATE_REFERENCE_START_MAX_LINE = 400;
const isAuthorDateReferenceStart = (line: string): boolean =>
  line.length <= AUTHOR_DATE_REFERENCE_START_MAX_LINE && AUTHOR_DATE_REFERENCE_START.test(line);

/**
 * Index of the first line in `lines` that opens a run of at least STACKED_HEADING_MIN_RUN
 * author-date reference starts, each within STACKED_HEADING_RUN_SPAN content lines of the
 * previous one, inside the first STACKED_HEADING_WINDOW lines. Null when there is no such run.
 */
function findStackedReferenceListStart(lines: string[]): number | null {
  const limit = Math.min(lines.length, STACKED_HEADING_WINDOW);
  for (let i = 0; i < limit; i++) {
    if (!isAuthorDateReferenceStart(lines[i].trim())) continue;
    let run = 1;
    let gap = 0;
    for (let j = i + 1; j < lines.length && run < STACKED_HEADING_MIN_RUN; j++) {
      const t = lines[j].trim();
      if (!t) continue;
      if (isAuthorDateReferenceStart(t)) {
        run++;
        gap = 0;
      } else if (++gap > STACKED_HEADING_RUN_SPAN) {
        break;
      }
    }
    if (run >= STACKED_HEADING_MIN_RUN) return i;
  }
  return null;
}

/**
 * Extract the reference section from document text
 * Only extracts text that actually looks like references
 */
/** A standard reference-list heading on its own line (the first patterns of findReferenceSectionStart). */
const STANDARD_REFERENCE_HEADING =
  /(?:^|\n)[^\S\n]*(?:\d+\.?[ \t]*)?(?:References|Bibliography|Works Cited|Literature Cited|Reference List|List of References)[^\S\n]*(?=\n|$)/gi;

/**
 * The reference section, plus every other reference section of the paper (d-a6b6fd): a paper can
 * print two lists ("References" for the software an appendix cites, then the main "References";
 * jesp.2022.104394: 21 + 54), and only the larger one was read, so every citation of the other
 * found no reference. A further section counts only under a standard heading that entries
 * follow, and is read up to the next heading. Author-year styles only: two numbered lists would
 * give two entries the same number.
 */
function extractReferenceSection(text: string, style?: CitationStyleType): string | null {
  const main = extractOneReferenceSection(text, style);
  if (main === null || (style && ['vancouver', 'ieee', 'nature', 'ama'].includes(style))) return main;
  const mainStart = findReferenceSectionStart(text);
  const headings = [...text.matchAll(STANDARD_REFERENCE_HEADING)].map((m) => m.index ?? 0);
  if (mainStart === null || headings.length < 2) return main;
  const before: string[] = [];
  const after: string[] = [];
  const mainHead = main.slice(0, 200).trim();
  for (const [i, pos] of headings.entries()) {
    if (Math.abs(pos - mainStart) < 20 || !entriesFollow(text, pos)) continue;
    const section = extractOneReferenceSection(text.slice(pos, headings[i + 1] ?? text.length), style);
    if (!section || section.trim().length < 40) continue;
    const head = section.slice(0, 200).trim();
    // a section the main one already read (it ran on past this heading), or the main one itself
    if (main.includes(head) || section.includes(mainHead)) continue;
    (pos < mainStart ? before : after).push(section);
  }
  return before.length + after.length ? [...before, main, ...after].join('\n\n') : main;
}

function extractOneReferenceSection(text: string, _style?: CitationStyleType): string | null {
  const startPos = findReferenceSectionStart(text);
  if (startPos === null) {
    return null;
  }

  // Look for the header pattern to get the content start
  const headerPatterns = [
    /(?:\d+\.?[ \t]*)?References\s*\n/i,
    /(?:\d+\.?[ \t]*)?Bibliography\s*\n/i,
    /(?:\d+\.?[ \t]*)?Works Cited\s*\n/i,
    /(?:\d+\.?[ \t]*)?Literature Cited\s*\n/i,
    /(?:\d+\.?[ \t]*)?Literature\s*\n/i,
    /(?:\d+\.?[ \t]*)?Cited Literature\s*\n/i,
    /(?:\d+\.?[ \t]*)?Reference List\s*\n/i,
    /(?:\d+\.?[ \t]*)?List of References\s*\n/i,
    /(?:\d+\.?[ \t]*)?References\s*$/i,
    /(?:\d+\.?[ \t]*)?Bibliography\s*$/i,
    /(?:\d+\.?[ \t]*)?Literature\s*$/i,
  ];

  let contentStart = startPos;
  for (const pattern of headerPatterns) {
    const match = text.slice(startPos).match(pattern);
    if (match) {
      contentStart = startPos + match.index! + match[0].length;
      break;
    }
  }

  // Extract text from content start, but stop when we hit non-reference content
  const remainingText = text.slice(contentStart);

  // Split into lines and find where references end
  const lines = remainingText.split('\n');
  // Scans `lines` from `fromLine` and returns the reference text it collects, or null when
  // what it collected does not look like a reference list.
  const collectFrom = (fromLine: number): string | null => {
    const referenceLines: string[] = [];

    // Patterns that indicate we've left the references section
    const endPatterns = [
      /^(Figure|Table|Figure \d+|Table \d+)/i,
      /^Appendix(?!\s+\w+\.\s*\(continued)/i,   // "Appendix" but NOT "Appendix A. (continued)"
      /^(In Study|We extended|For Study|This study|Our study)/i,
      /^(Note\.|See |Cf\.|e\.g\.|i\.e\.)/i,
      /^\[-?\d+\.\d+/i, // Confidence intervals like [0.00, 0.15]
      /^[-+]?\d+\.\d+\s*\[/i, // Numbers with CIs like 0.183 [0.04, 0.33]
      /^To guide|^In addition|^We propose/i, // Discussion text
      /^Supplementary\b/i, // Supplementary material section
      /^Supporting Information/i, // Supporting information section
      /^Online Supplement/i, // Online supplement section
      /^Supplemental Materials?/i, // Supplemental material(s)
      /^Author Bio/i, // Author biography section after references
      /^Author Note/i, // Author note section after references
      /^About the Author/i, // About the author section
      /^\w+\s+is\s+(?:a |an |the )?(?:Senior |Associate |Assistant |Full )?(?:Professor|Researcher|Lecturer|Fellow|Director|Doctoral|PhD|Postdoc)/i, // Author bio: "John is a Professor..."
      // Author bio: "Herman Aguinis (haguinis@gwu.edu) is the..." — name + email in parens
      /^[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+(?:\s+[A-ZÀ-Ÿ]\.?)+\s*\([^)]*@[^)]*\)\s+(?:is|was|has|holds)/i,
      // Author bio: "HERMAN AGUINIS is the..." — ALL CAPS name + "is"
      /^[A-Z]{2,}(?:\s+[A-Z]\.?)*(?:\s+[A-Z]{2,})+\s+(?:is|was|has|holds)\s/,
      // Author bio: "Ravi S. Ramani PhD received..." — name + degree
      /^[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+(?:\s+[A-ZÀ-Ÿ]\.?\s*)*(?:\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+)?\s+(?:PhD|Ph\.D|MD|MPH|MSc|MSW|DrPH|RN|FRCPC|FRCP)\b/i,
      // Author bio: "Name, Affiliation" or "Name is an? adjective? role at/in/for/with"
      /^[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+(?:\s+[A-ZÀ-Ÿ]\.?)+\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+\s+is\s+/,
      // Author contributions / conflict of interest sections
      /^(Competing Interests?|Conflicts? of Interest|Declaration of Interest|Disclosure|Funding|Data Availability|Ethics|ORCID)\b/i,
      // AOM-style author bios: "Name is at Department/School of..."
      /^[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+(?:\s+[A-ZÀ-Ÿ]\.?\s*)*(?:\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+)*\s+is\s+(?:at|with|in)\s+(?:the\s+)?(?:Department|School|Faculty|College|Division|Institute|Center|Centre)\b/i,
      // "Corresponding author:" section
      /^Corresponding author\b/i,
      // The article's own citation line ("Cite this article: Scheiring G, … (2024). …") is not a
      // reference entry (d-d40a62).
      /^(?:To\s+)?(?:Cite this (?:article|paper)|How to cite(?: this article)?)\b/i,
      // "Address:" or "E-mail:" or "Email:" bio contact info
      /^(?:Address|E-?mail|Tel|Fax|Contact)\s*:/i,
      // AOM "Accepted by Editor" or "Action Editor" lines
      /^(?:Accepted by|Action Editor|Handling Editor|Received|Revised|Published)\s*:?\s/i,
    ];

    // Running page-footer pattern — journal name + volume + year-in-parens +
    // article-number / page-range. PDFs of journal articles repeat this footer
    // on every page (e.g. "Journal of Experimental Social Psychology 96 (2021)
    // — 104154"); when one slips between two references the splitter treats it
    // as a new entry, producing a SECTION-BOUNDARY defect (cycle-1 chen spot check).
    // Filter ENTIRELY (don't push) so it doesn't disrupt the splitter.
    // Conservative: requires journal-like prefix (no comma — real references
    // start with "Last, F."), volume digits, year-in-parens, and a trailing
    // number / page range. cycle 18 (2026-05-26).
    const RUNNING_PAGE_FOOTER = /^[A-Z][A-Za-z'’&\-:.\s]{4,80}\s+\d{1,4}\s*\((19|20)\d{2}\)\s*[\s—\-–]*\s*\d{1,7}(?:[-–]\d{1,7})?\.?\s*$/;
    // Download-watermark pattern — "Downloaded from <URL> by <institution> on
    // <date>" appears on every page of UCPress / OUP / Wiley / etc. open-access
    // PDFs and was parsed as 3 separate references in the cycle-1 collabra
    // canary (HALLUCINATION class). Filter entirely, same way as the running
    // page-footer. cycle 18 (2026-05-26).
    const DOWNLOAD_WATERMARK = /^Downloaded\s+from\s+https?:\/\/\S+\s+by\s+.+\s+on\s+\d{1,2}\s+\w+\s+\d{4}\s*$/i;

    for (let lineIdx = fromLine; lineIdx < lines.length; lineIdx++) {
      const trimmed = lines[lineIdx].trim();

      // Drop running page footers and download watermarks entirely so they
      // don't disrupt the splitter.
      if (RUNNING_PAGE_FOOTER.test(trimmed) || DOWNLOAD_WATERMARK.test(trimmed)) {
        continue;
      }
      // A second list's heading inside the section ("References" between a software list and
      // the main list) was joined to the next entry: its author read "References Kim" (d-a6b6fd)
      if (lineIdx > fromLine && /^(?:\d+\.?[ \t]*)?(?:References|Bibliography|Works Cited|Literature Cited|Reference List|List of References)$/i.test(trimmed)) {
        continue;
      }

      // Skip empty lines, page numbers, pipe separators, and PMC manuscript artifacts
      if (/^\s*$/.test(trimmed) || /^\s*\|?\s*\d{1,4}\s*$/.test(trimmed) || trimmed === '|'
        || /^Page\s+\d+$/i.test(trimmed)
        || /^Author\s+Manuscript$/i.test(trimmed)
        || /Author manuscript;\s*available in PMC/i.test(trimmed)) {
        referenceLines.push(lines[lineIdx]);
        continue;
      }

      // Stop if we hit a clear non-reference pattern -- unless the line opens like a reference
      // entry. The degree-bio pattern read "Cattaneo MD et al. (2018)" as "Name MD …" and the
      // line was skipped, losing the entry (d-836380); a section word can open an organisation
      // reference too ("Ethics Committee of X. (2019). …").
      let shouldStop = false;
      for (const pattern of endPatterns) {
        if (looksLikeReferenceOpening(trimmed)) break;
        if (pattern.test(trimmed)) {
          shouldStop = true;
          break;
        }
      }

      if (shouldStop) {
        // Before stopping, look ahead to see if references continue after this line.
        // PMC manuscripts may have figure/table captions or other artifacts interleaved
        // with references. If the next non-empty content line looks like a reference,
        // skip this line instead of stopping.
        let refsFollowAfter = false;
        for (let ahead = 1; ahead <= 10 && lineIdx + ahead < lines.length; ahead++) {
          const nextLine = lines[lineIdx + ahead].trim();
          if (!nextLine || /^\s*\|?\s*\d{1,4}\s*$/.test(nextLine) || nextLine === '|'
            || /^Page\s+\d+$/i.test(nextLine)
            || /^Author\s+Manuscript$/i.test(nextLine)
            || /Author manuscript;\s*available in PMC/i.test(nextLine)
            || /^[A-Z]{2,}(?:\s+[A-Z]{2,})*\s+et\s+al\.?$/i.test(nextLine)) continue;
          // Check if next content line looks like a reference
          if (nextLine.match(/^[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+[,\s]/) &&
              (nextLine.match(/\(\d{4}[a-z]?\)/) || nextLine.match(/\b(19|20)\d{2}[a-z]?[;.]/))) {
            refsFollowAfter = true;
          }
          break;
        }
        if (refsFollowAfter) {
          // References continue — skip this line, don't stop
          continue;
        }
        break;
      }

      // Skip "AUTHOR et al." running page headers (common in PMC manuscripts)
      if (/^[A-Z]{2,}(?:\s+[A-Z]{2,})*\s+et\s+al\.?$/i.test(trimmed)) {
        continue;
      }

      // Stop if we hit another major section header (all caps or numbered)
      // BUT first look ahead to see if references continue after it (running page headers)
      if (trimmed.match(/^[A-Z][A-Z\s]{10,}$/) && !trimmed.match(/^[A-Z][a-z]+/)) {
        // Check next 5 non-empty lines: if any look like references, this is just a page header
        let looksLikePageHeader = false;
        for (let ahead = 1; ahead <= 10 && lineIdx + ahead < lines.length; ahead++) {
          const nextLine = lines[lineIdx + ahead].trim();
          if (!nextLine || /^\s*\|?\s*\d{1,4}\s*$/.test(nextLine) || nextLine === '|'
            || /^Page\s+\d+$/i.test(nextLine)
            || /^Author\s+Manuscript$/i.test(nextLine)
            || /Author manuscript;\s*available in PMC/i.test(nextLine)
            || /^[A-Z]{2,}(?:\s+[A-Z]{2,})*\s+et\s+al\.?$/i.test(nextLine)) continue;
          // Check if this content line looks like a reference (author pattern or numbered ref)
          if (nextLine.match(/^[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+[,\s]/) ||
              nextLine.match(/^\[\d+\]/) ||
              nextLine.match(/^\d+\.\s*[A-Z]/) ||
              nextLine.match(/\(\d{4}[a-z]?\)/) ||
              nextLine.match(/\b(19|20)\d{2}[a-z]?[;.]/)) {
            looksLikePageHeader = true;
            break;
          }
          // Not a reference start. If it's a CONTINUATION fragment, the all-caps
          // running header split a reference mid-entry (e.g. a "COGNITION AND
          // EMOTION\n1247" header landed inside the Hareli entry, between
          // "...forgiveness. Motivation" and the continuation lines "and Emotion,
          // 30(3), 189–197." then "006-9025-x" [a DOI suffix]). Such fragments
          // start lowercase, with a digit/page-number/volume token, with a DOI
          // suffix, or with an opening bracket — never with capitalized prose.
          // References DO resume a line or two later, so keep scanning the window
          // for the next genuine reference start rather than treating the header
          // as the end of the section. A capitalized non-reference line, by
          // contrast, is real post-references prose, so stop there as before.
          // (Numbered-reference starts like "1. Smith" / "[1]" already matched the
          // reference-start patterns above, so a digit here is a fragment, not a ref.)
          if (/^[a-zà-ÿ0-9&(\[\-–.]/.test(nextLine) || /^(?:and|der|van|de|von|et|of|the|in)\b/i.test(nextLine)) {
            continue;
          }
          break; // genuine capitalized post-references prose → references ended
        }
        if (!looksLikePageHeader) {
          break;
        }
        // It's a running page header — skip it, don't add to referenceLines
        continue;
      }

      // Stop if line looks like it's part of main text (too long, no reference structure)
      // Threshold 500 chars (was 200): pdftotext produces long continuation lines for titles
      // and journal names that are legitimate reference content, not body text.
      if (trimmed.length > 500 && !trimmed.match(/\b(19|20)\d{2}[a-z]?\b/) && !trimmed.match(new RegExp(String.raw`\((\d{4}[a-z]?|${UNDATED})`))) {
        // Very long line without a year - probably not a reference
        // But allow it if it has author pattern at start, DOI, PMC markers, or journal info
        if (!trimmed.match(/^[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+,?\s*[A-Z]/) && !trimmed.match(/^\[\d+\]/) && !trimmed.match(/^\d+\.\s/)
          && !trimmed.match(/\b10\.\d{4,}\//) && !trimmed.match(/doi\.org/i)
          && !trimmed.match(/\[DOI\]|\[PubMed\]|\[Google Scholar\]|\[PMC/)
          && !trimmed.match(/\d+\(\d+\)[,:]\s*[\d–\-]/)) {
          break;
        }
      }

      referenceLines.push(lines[lineIdx]);
    }

    const collected = referenceLines.join('\n').trim();

    // Validate that we actually found references (not just empty or main text)
    if (collected.length < 50) {
      return null; // Too short to be a real references section
    }

    // Check if it has at least some reference-like patterns
    const hasReferencePatterns =
      collected.match(new RegExp(String.raw`\((\d{4}[a-z]?|${UNDATED}|${IN_PRESS})\)`, 'i')) ||       // APA/Harvard/Nature: year in parens
      // Vancouver/AOM: bare year, also with a month before the volume ("2015 Jun;52(3)")
      collected.match(/\b(19|20)\d{2}[a-z]?(?:\s+[A-Z][a-z]{2,8}\.?(?:\s*\d{1,2})?)?[;.]/i) ||
      collected.match(/^[A-ZÀ-Ÿ][\wà-ÿā-ž'\s-]{1,40},\s*[A-Z]/m) ||     // APA author: Smith, J.
      collected.match(/^[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+\s[A-Z]{1,4}[,.]/m) ||    // Vancouver author: Smith JA,
      collected.match(/^\[\d+\]\.?\s/m) ||                                 // IEEE/Vancouver numbered: [1] or [1].
      // A numbered entry with a bare year ("1. Newm GE, Bloo P. 2014 Value …", Royal Society): no
      // pattern above matched it, so a short numbered list in that format was lost whole.
      collected.match(/^\d{1,3}\.\s+[A-ZÀ-Ÿ][^\n]*\b(?:19|20)\d{2}[a-z]?\b/m) ||
      collected.match(/doi\.org|https?:\/\//i);                         // DOI/URL

    if (!hasReferencePatterns) {
      return null; // Doesn't look like references
    }
    return collected;
  };

  let refSection = collectFrom(0);
  if (refSection === null) {
    // STACKED BACK-MATTER HEADINGS. Some journal layouts come out of pdftotext as a block of
    // headings -- "Notes", "6. References", "Funding", an author name -- followed by the
    // notes' bodies and only THEN the reference list. The scan above stops at "Funding"
    // before reaching a single reference, so the whole list was lost and the document
    // reported zero references (Efendic et al. 2022 replication print, 2026-10-06). Resume
    // at the first RUN of reference starts within a bounded window after the header -- a
    // run, not one line, so a stray sentence that opens "Surname, I. (2000)" cannot pull
    // the scan into body text.
    const resumeAt = findStackedReferenceListStart(lines);
    if (resumeAt !== null) refSection = collectFrom(resumeAt);
  }
  if (refSection === null) {
    return null;
  }

  // Clean up hyphenation and spacing common in PDF extractions
  const cleanedSection = refSection
    // Handle hyphenation at line breaks: "Educa-\ntional" -> "Educational"
    // A hyphen before a capital ("Smith-\nJones") or before a surname particle and a capital
    // ("Kordes-\nde Vaal") is part of a compound name and is KEPT (d-cba02b: "Kordesde Vaal").
    .replace(/([a-zA-ZÀ-Ÿà-ÿā-ž])-\s*\n\s*(?=[A-ZÀ-Ÿ]|(?:de|da|del|der|den|van|von|di|du|la|le|el|al|ten|ter)\s+[A-ZÀ-Ÿ])/g, '$1-')
    .replace(/([a-zA-ZÀ-Ÿà-ÿā-ž])-\s*\n\s*([a-zA-ZÀ-Ÿà-ÿā-ž])/g, '$1$2')
    // Join a numeric RANGE split across a line break: a page/year range like
    // "243–\n248." otherwise leaves the trailing number alone on its line, where
    // the numbered-reference splitter mistakes it for a new reference number
    // ("248. ...") — fabricating a bogus reference and stealing the real next
    // entry's number. Rejoin the range so it stays one token.
    .replace(/(\d)\s*[-–—]\s*\n\s*(\d)/g, '$1–$2')
    // Join a hyphenated alphanumeric compound split across a line break where the
    // tail is a NUMBER: "COVID-\n19", "SARS-CoV-\n2", "IL-\n6". The hyphen is
    // SEMANTIC (part of the term) so it is KEPT — unlike the word-hyphenation rule
    // above, which removes it. Without this the orphaned "19." starts its own line
    // and the numbered-reference splitter reads it as reference #19, truncating
    // the real entry (its year/journal lost) and fabricating a fragment. Same
    // failure family as the digit-range split (v0.7.10); surfaced on nat_comms_2
    // ref #2 (Xu …, COVID-19, year dropped). (session 2026-06-07b, N1.)
    // Not where a web address ends in "-" before the next entry's number ("www.example.org/a-"
    // then "22. Bhattacharyya M, …" on the next line lost entry 22, 0.7.96).
    .replace(/([A-Za-zÀ-Ÿà-ÿā-ž])-\s*\n\s*(\d)/g, (whole: string, letter: string, digit: string, at: number, all: string) =>
      /\/\S*$/.test(all.slice(Math.max(0, at - 200), at)) && /^\d{1,4}\.\s+\p{Lu}/u.test(all.slice(at + whole.length - 1)) ? whole : `${letter}-${digit}`)
    // Normalize line breaks
    .replace(/\r\n/g, '\n')
    // Remove multiple trailing spaces at end of lines
    .replace(/[ \t]+\n/g, '\n')
    // Join "and" connector across line breaks within reference author lists:
    // "Kotz, D. M. and\nBasu, D." → "Kotz, D. M. and Basu, D."
    // Pattern: capital letter (optionally with period), whitespace, "and", then newline
    .replace(/([A-Z]\.?\s+and)\s*\n\s*/g, '$1 ')
    // Join continuation lines: if a line ends with comma/semicolon, the next line continues it
    // "Allen, Danielle, Sarah Hubbard,\nShlomit Wagman" → joined
    // … but not a line that already holds its entry's date before a line that opens a whole new
    // entry ("… (2001). Young and old adults in Study B," / "Ybarra, O., … (2008).", 0.7.96).
    .replace(/([,;])\s*\n\s*/g, (whole: string, mark: string, at: number, all: string) =>
      datedEntryEndsHere(all.slice(all.lastIndexOf('\n', at) + 1, at)) && WHOLE_AUTHOR_DATE_OPENING.test(all.slice(at + whole.length)) ? `${mark}\n` : `${mark} `)
    // Join multi-line author lists: "and FirstName [Initial.]\nLastName"
    // Handles: "and Terttu\nKortelainen. 2019." or "and Christopher\nA. Bail. 2020."
    .replace(/(\band\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž]+(?:\s+[A-Z]\.)*)\s*\n\s*/g, '$1 ')
    // Join first names split from last names: ", FirstName [Initial.]\nLastName"
    // Handles: "Jung, Brian\nScassellati" or "Gridley, Julia Crouch, Alicia\nWang"
    .replace(/(,\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž]+(?:\s+[A-Z]\.)*)\s*\n\s*/g, '$1 ')
    // Join year on next line after author list: "...Beckham.\n2021." or "...Lupton.\n2024."
    .replace(/([A-Za-zÀ-Ÿà-ÿā-ž]\.)\s*\n\s*((?:19|20)\d{2})/g, '$1 $2')
    // Join lines starting with lowercase (journal/title continuations)
    // "scoping review. Int. J. Soc.\nRes. Methodol." → joined
    // ... but not an entry that opens with a lowercase name particle, a surname, initials and a
    // year ("de Abreu MS, Giacomini ACVV. 2019 ...", "van Dalen, H. (2010)"): joined, the entry
    // was lost into the one before it (d-3efbb4)
    .replace(/\n(?![^\S\n]*(?:(?:(?:van|in|op)[^\S\n]*['’‘]t|['’‘]t|(?:op[^\S\n]+de|auf[^\S\n]+der)(?=[^\S\n]+\p{Lu}\p{Ll})|de|da|di|du|van|von|(?:zu[rm]?|vom)(?=[^\S\n]+\p{Lu}\p{Ll})|der|den|del|dos|le|la|ter|ten)[^\S\n]+)+\p{Lu}[\p{L}'’-]+(?:[^\S\n]+\p{Lu}[\p{L}'’-]+)?,?[^\S\n]+\p{Lu}{1,4}[,.\s][^\n]*?\b(?:19|20)\d{2})([^\S\n]*[a-z])/gu, ' $1')
    // Join lines starting with URL, DOI, or "Retrieved"/"Accessed" (link continuations)
    .replace(/\n(\s*(?:https?:|doi[.:]|10\.\d|Retrieved|Accessed|Available))/gi, ' $1')
    .trim();

  return cleanedSection;
}

/** An entry whose date is already read and whose text since then is no author list ("Ybarra, O.,
 *  … (2001). Young and old adults in Study B,"). A line holding an earlier entry's date and then
 *  the next entry's authors ("… (2010). Title. de Hooge, I. E., Nelissen, R. M. A., &") is not. */
function datedEntryEndsHere(text: string): boolean {
  const dates = [...text.matchAll(/\((?:19|20)\d{2}[a-z]?\)\.\s/g)];
  if (dates.length === 0) return false;
  const last = dates[dates.length - 1];
  return !/\p{Lu}[\p{L}'’-]+,\s(?:\p{Lu}\.\s?){1,3}/u.test(text.slice((last.index ?? 0) + last[0].length));
}
/** A whole author-date opening: a surname, initials, then "(year)." on the same line. */
const WHOLE_AUTHOR_DATE_OPENING = /^\p{Lu}[\p{L}'’-]+,\s(?:\p{Lu}\.\s?){1,3}[^\n]{0,300}?\((?:19|20)\d{2}[a-z]?\)\./u;

/**
 * Get a style-specific split regex for refining reference boundaries
 */
function getAuthorYearSplitRegex(style?: CitationStyleType): RegExp {
  switch (style) {
    case 'vancouver':
    case 'ama':
      // Vancouver/AMA: "Smith JA, Jones BC." — no comma between last name and initials
      // Also handle bare numbered refs like "1Ruck Keene A," (no bracket/dot, common in PMC AMA format)
      // [N]. format (period after bracket) is common in PMC IEEE manuscripts
      return /\n(?=(?:\d+\.\s*|\[\d+\]\.?\s*|\d+(?=[A-ZÀ-Ÿ]))?[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+\s[A-Z]{1,4}[,.])/g;
    case 'ieee':
      // Handle both [N] and [N]. formats
      return /\n(?=\[?\d+\]?\.?\s)/g;
    case 'nature':
      // Nature uses APA author format but year at end
      return /\n(?=(?:\d+\.\s*)?[A-ZÀ-Ÿ][\wà-ÿā-ž'\s-]{1,60},\s*[A-Z]\.?\s*)/g;
    case 'aom':
    case 'asa':
    case 'chicago-ad':
      // Three author-name patterns to handle:
      // 1. With comma: "LastName, I." or "LastName, FirstName"
      // 2. No comma, initials: "LastName AB" (PMC Vancouver-reformatted)
      // 3. No comma, full name: "LastName FirstName" (ASA PMC manuscripts)
      // Each followed by bare year "Year." or parenthetical "(Year)"
      return new RegExp(
        String.raw`\n(?=(?:\d+\.\s*|\*\s*)?(?:[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+,\s+[A-ZÀ-Ÿ]|[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+\s+[A-ZÀ-Ÿ]{1,3}[,.\s]|[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž]{2,}).*?(?:\.\s*(?:19|20)\d{2}[a-z]?[.;:]|\b(?:19|20)\d{2}[a-z]?[.;:]|\((?:(?:19|20)\d{2}[a-z]?(?:${ENTRY_DATE_TAIL})?|${UNDATED}|${IN_PRESS})\)))`,
        'gi',
      );
    default:
      // APA/Harvard: existing pattern
      // Comma is optional before initial to handle PMC Vancouver-format authors (e.g., "Smith JA, Jones BC")
      // Asterisk prefix for meta-analysis markers
      // Also match bare year; for PMC Vancouver-format refs (e.g., "2008;42(6):1183", "Report 2022:")
      return new RegExp(
        String.raw`\n(?=(?:\d+\.\s*|\[\d+\]\s*|•\s*|[-–—]\s*|\*\s*)?[A-ZÀ-Ÿ][\wà-ÿā-ž'\s-]{1,60},?\s*[A-Z]\.?\s*(?:&|and|and\s+others)?.*?(?:\((?:\d{4}[a-z]?(?:${ENTRY_DATE_TAIL})?|${UNDATED}|${IN_PRESS})\)|\b(?:19|20)\d{2}[a-z]?[;.:]))`,
        'gi',
      );
  }
}

/**
 * Split a block that still contains MULTIPLE complete APA references concatenated
 * without a separating newline. This is a pdftotext extraction artifact: reference
 * entries get joined across a line, sometimes after a DOI with no trailing period
 * (e.g. "...75.6.1586 McCullough, M. E., & Rachal, K. C. (1997). Interpersonal
 * forgiving..."). Step 1c's inline splitter skips blocks that are mostly
 * newline-separated, so a few run-on lines survive intact and only the first
 * reference on the line is parsed — every later citation to the swallowed entries
 * then fails to match (chan_feldman_2025_cogemo: McCullough et al. cited 64×,
 * 0 matched, against docpluck-academic text — regression testing 2026-06-07b).
 *
 * Splits ONLY on the unambiguous APA entry opener: an author list
 * (Surname, Initials[, coauthors / & coauthor / et al.]) ending in a parenthetical
 * year followed by '.' or ',', where the boundary is preceded by a reference-end
 * signal (period, close-paren, or digit). That signature does not occur inside a
 * reference title, and the preceding-char guard avoids mid-sentence author mentions
 * ("...reply to Jones, K. (2019)..."). Returns [block] unchanged when no confident
 * interior boundary exists, so it is a no-op on already-clean references. The
 * continuation-merge pass in splitIntoReferences repairs any rare over-split.
 */
export function splitConcatenatedApaReferences(block: string): string[] {
  if (block.length < 120) return [block];
  // After the surname-comma, the given name is normally INITIALS ("Smith, J. A.").
  // Some APA reference lists spell the first name in full ("Hoffman, Martin L. (1981)",
  // "Tukey, John W. (1977)"): a Capitalized full word, optionally followed by a middle
  // INITIAL. Without admitting this, a full-first-name entry concatenated after a
  // DOI/URL-terminated previous reference is swallowed (chan_feldman: "…309601282
  // Hoffman, Martin L. (1981). …" lost the Hoffman entry into the Hittner reference).
  // The trailing `(year).`/`(year),` closer (see `opener` below) keeps this from
  // over-matching a mid-title "Word, Word". (regression testing cycle 7 — R-0177
  // chan deep audit.)
  const givenName = `(?:[A-Z]\\.(?:[-\\s]?[A-Z]\\.)*|[A-ZÀ-Ÿ][a-zà-ÿā-ž]+(?:\\s+[A-Z]\\.)*)`;
  const author =
    REF_SPLIT_PARTICLE +
    `[A-ZÀ-Ÿ][\\wà-ÿā-ž'-]+,\\s+${givenName}`;
  // An author-list connector: ",", "&", "and", "et al.", OR an APA-7 ellipsis
  // ("…" / "...") that precedes the FINAL author when a reference has 21+ authors
  // ("Munafò, M. R., Nosek, B. A., …, Ioannidis, J. P. (2017)."). Without the
  // ellipsis alternative, `personalList` stops at the "…", the opener never reaches
  // "(2017)", and the whole entry is swallowed into the previous reference
  // (chen_2021_jesp: Munafò 2017 lost into Müller 2007; regression testing
  // 2026-06-25 — TC-6).
  // The three-dot form is read only after a comma, ", ..." (0.7.98). Without the comma the
  // ellipsis is matched as the "…" glyph ONLY — docpluck emits the real U+2026
  // glyph for APA-7 truncation (verified across the corpus), and a literal "..."
  // three-dot form is ambiguous with sentence punctuation and would over-split.
  const listConn = `(?:,?\\s*…(?:\\s*,)?\\s*|,\\s+\\.\\s?\\.\\s?\\.(?:\\s*,)?\\s*(?:&\\s+)?|,\\s+(?:&\\s+|and\\s+)?)`;
  const personalList = `${author}(?:${listConn}(?:${author}|et\\s+al\\.?))*`;
  // Organizational author ending in an org-suffix word ("JASP Team", "R Core
  // Team", "... Collaboration") — these have no "Surname, Initials" shape, so the
  // personal-author boundary misses a concatenated org entry ("…doi… JASP Team.
  // (2023).") and it gets swallowed into the previous reference.
  // (regression testing 2026-06-07e — O4.)
  const orgAuthor =
    `[A-ZÀ-Ÿ][\\wÀ-ÿ&''.\\- ]*?\\b(?:Team|Group|Collaboration|Consortium|Network|Initiative|Project|Foundation|Association|Society|Research|REsearch)\\b\\.?` +
    // in lower case only after capitalised words ("R Core team"), never "The dream team (2012)" (0.7.98)
    `|(?:[A-ZÀ-Ÿ][\\wÀ-ÿ&'-]*\\s+){1,6}(?:team|collaboration|consortium)\\b\\.?`;
  // Parenthetical-acronym organizational author: "Collaborative Open-science
  // REsearch (CORE)." — the org NAME ends in a bracketed acronym rather than a
  // suffix word, so `orgAuthor` (which anchors on a trailing suffix word) misses it
  // and the entry is swallowed into the previous reference (xiao_2021: the CORE
  // (2020) entry lost into Cohen 1988, 73 refs vs 74 gold). A capitalized leading
  // run (incl. hyphen compounds "Open-science") followed by "(ACRONYM)." right
  // before the "(year)" is a distinctive org-author opener. (regression testing
  // R-0177 audit 2026-06-26 — xiao_2021 CORE.)
  // The leading run is word/&/hyphen characters joined by SINGLE spaces only — it
  // must NOT cross a ". " sentence boundary, or it greedily spans the previous
  // reference's publisher ("L. Erlbaum Associates. Collaborative … (CORE)") and the
  // split lands at the publisher instead of the org name. A bare period is therefore
  // excluded from the run, so the match starts at the org-name head word.
  const parenAcronymOrgAuthor =
    `[A-ZÀ-Ÿ][\\wÀ-ÿ&'-]*(?:\\s+[A-ZÀ-Ÿ][\\wÀ-ÿ&'-]*)*?\\s*\\([A-ZÀ-Ÿ]{2,}\\)\\.?`;
  // Acronym-colon organizational author: "KNAW: Royal Dutch Academy of Arts and
  // Sciences." — an uppercase acronym, colon, then a capitalized spelled-out org name
  // ending in a period. This is how parseAPAReference's acronymOrg branch keys such an
  // author (on the acronym), but its org name does NOT end in a "Team/Society/…"
  // suffix word, so `orgAuthor` above misses it and a concatenated acronym-org entry
  // gets swallowed into the previous reference (chen_2021_jesp: "…443-490. KNAW: Royal
  // Dutch Academy of Arts and Sciences. (2018). Replication studies:…" lost the KNAW
  // 2018 entry into the Sowden 2018 reference). The name run is non-greedy up to the
  // terminal period before "(year)". (regression testing 2026-06-25, chen — R-0177.)
  const acronymOrgAuthor = `[A-ZÀ-Ÿ]{2,}:\\s+[A-ZÀ-Ÿ][\\wÀ-ÿ&''.\\- ]*?\\.`;
  // A new reference opens with a personal / organizational author list immediately
  // followed by "(year).". Find every such opener that begins after whitespace, then
  // decide per-candidate whether the whitespace is a true reference boundary.
  // The year-paren after a personal author list MUST be followed by '.' or ',' — the
  // strict closer that keeps the high-frequency personal opener from splitting mid-title.
  // The ORG / acronym-org openers are narrow, distinctive shapes whose author already
  // ends in a strong reference-start signal (an org-suffix word + period, or
  // "ACRONYM: Name."), so they may ALSO open when the year-paren is followed merely by a
  // space + capital — covering a docpluck-dropped period after the year
  // ("…statistical analysis. Open Science Collaboration. (2015) Estimating the
  // reproducibility…": the OSC entry, concatenated onto an Olkin book chapter with no
  // period after "(2015)", was mis-split so the editor "In J. C. Stanley (Ed.)" became
  // the next author). (regression testing 2026-06-25, chan_feldman — R-0177 audit.)
  const yearClose = `\\((?:19|20)\\d{2}[a-z]?\\)`;
  const opener = new RegExp(
    `(\\s+)(?=(?:${personalList}\\s*${yearClose}[.,]` +
    `|(?:${orgAuthor}|${acronymOrgAuthor}|${parenAcronymOrgAuthor})\\s*${yearClose}(?:[.,]|\\s+[A-ZÀ-Ÿ])))`,
    'g'
  );
  const splitPoints: number[] = [0];
  let lastOpenedYearPos = -1;                    // year-paren index opened by the last accepted boundary
  let m: RegExpExecArray | null;
  while ((m = opener.exec(block)) !== null) {
    const pos = m.index + m[1].length;           // start of the candidate author list
    const before = block.slice(0, m.index);      // text up to (not including) the whitespace
    const prevChar = before.slice(-1);
    // (a) Original boundary: the previous reference ends in ')' '.' or a digit — a
    //     "(year)." closer, a page number, or a DOI/URL ending in a digit. Behavior
    //     here is identical to the prior lookbehind, so clean refs are unaffected.
    const endsClean = /[).\d]/.test(prevChar);
    // (b) URL-terminated reference. docpluck extracts a trailing URL / DOI WITHOUT a
    //     closing period and frequently with injected spaces ("package=RoBMA",
    //     "osf.io/75bqn", "osf.io/tkm pc", "OSF.IO/A2TGB"), so the char before the
    //     next reference is a LETTER and (a) misses the boundary — the next entry is
    //     swallowed whole (collabra: 3 "Bartoš, F., Maier, M., … (2022)" refs +
    //     McKenzie 2018 lost into the preceding URL-ending ref). Allow the split when
    //     the reference being closed carries a URL — but NOT when the whitespace sits
    //     INSIDE an author list (preceded by ',' '&' or an 'and'/initial connector),
    //     which would orphan the real first author onto the previous reference.
    //     The strong opener lookahead (full author list + "(year).") is the primary
    //     false-positive guard. (regression testing 2026-06-08c — O1 root.)
    const prevToken = (before.match(/(\S+)\s*$/) || [])[1] || '';
    // The reference being closed must END at this boundary with a URL/DOI — not
    // merely contain one earlier. A URL far back with author tokens between it and
    // the boundary means we are INSIDE the next reference's own author list (e.g. a
    // long multi-author entry whose start could not be split off, or a particle
    // surname like "van't Veer"), where a split would FRAGMENT a multi-author entry
    // (collabra: a 13-author Isager 2021 ref split at "van't| Veer"). Anchor the URL
    // to the end of the text-so-far, allowing a few space-broken URL tokens (docpluck
    // splits long URLs across spaces: "osf.io/tkm pc", "doi.org/1 0.17605/…").
    const endsWithUrl = /(?:https?:\/\/|\bdoi\.org|\bwww\.)\S*(?:[ \t]\S*){0,4}$/i.test(before);
    // Even with a trailing URL, do NOT split where the whitespace sits inside an
    // author list (preceded by ',' '&' or an 'and'/initial connector) — that would
    // orphan the real first author onto the previous reference.
    const isListConnector =
      prevChar === ',' || prevChar === '&' ||
      /,$/.test(prevToken) || /^(?:and|et|al\.?|&)$/i.test(prevToken) ||
      /^[A-Z]\.?$/.test(prevToken);
    if (OSF_ID_AFTER_LINK(before.slice(-10), block.slice(pos, pos + 6))) continue;
    const listStart = shortenedListStart(before, splitPoints[splitPoints.length - 1]);
    if (listStart >= 0) {
      if (listStart > splitPoints[splitPoints.length - 1]) splitPoints.push(listStart);
      continue;
    }
    if (endsClean || (endsWithUrl && !isListConnector)) {
      // A multi-word ORG author ("Open Science Collaboration. (2015).") yields a
      // SECOND, nested opener match at every internal capitalized word that is itself
      // a valid org-suffix tail ("Science Collaboration. (2015)."). Both point at the
      // SAME "(year)", so the nested match would split the org name and drop its head
      // word ("Open"), surviving as a spurious "Science Collaboration" entry while the
      // 5-char "Open " head is filtered as too short. Reject any candidate that opens
      // the SAME year-paren as the previously accepted boundary — keep the leftmost
      // (full-name) opener only. (regression testing R-0177 audit 2026-06-26 —
      // xiao_2021 Open Science Collaboration.)
      const yearAfter = block.slice(pos).search(/\((?:19|20)\d{2}[a-z]?\)/);
      const yearPos = yearAfter >= 0 ? pos + yearAfter : -1;
      const sameYearAsPrev =
        yearPos >= 0 && yearPos === lastOpenedYearPos && splitPoints.length > 1;
      if (pos > splitPoints[splitPoints.length - 1] && !sameYearAsPrev) {
        splitPoints.push(pos);
        lastOpenedYearPos = yearPos;
      }
    }
  }
  if (splitPoints.length <= 1) return [block];
  const parts: string[] = [];
  for (let i = 0; i < splitPoints.length; i++) {
    const start = splitPoints[i];
    const end = i + 1 < splitPoints.length ? splitPoints[i + 1] : block.length;
    const part = block.slice(start, end).trim();
    if (part.length > 20) parts.push(part);
  }
  return parts.length > 1 ? parts : [block];
}

/**
 * Split a run-on Harvard reference block into individual references.
 *
 * The Harvard sibling of `splitConcatenatedApaReferences`. docpluck's academic
 * normalization flows the reference SECTION into one paragraph for Harvard-style
 * papers (it preserves the per-entry newlines for APA, but Harvard's tighter
 * line spacing gets joined) — so citelink receives all entries on one line and
 * the newline-based splitters above produce a handful of mega-references
 * (bjps_1: 9 globs of 109 refs, refs.f1 0.051). The APA splitter cannot help:
 * its opener requires `Surname, A.` (comma after surname + period initials),
 * which Harvard's `Adler D and Ansell B (2020)` / `Algan Y et al. (2017)` /
 * `Betz H-G (1993)` never have. (regression testing 2026-06-12 — bjps_1.)
 *
 * A new Harvard entry opens with an author list (`Surname Initials`, no comma,
 * no period after the initials, possibly hyphenated initials "H-G", joined by
 * "and"/"&" or terminated by "et al.") immediately followed by `(year)`. The
 * boundary guards mirror the APA splitter exactly: only split where the previous
 * reference ends clean (`.`/`)`/digit) or in a trailing URL/DOI, and never where
 * the whitespace sits INSIDE an author list (preceded by a connector), which
 * would orphan the real first author onto the previous reference (e.g. the
 * second author of "Amengay A and Stockemer D (2019)").
 */
export function splitConcatenatedHarvardReferences(block: string): string[] {
  if (block.length < 120) return [block];
  const particle = REF_SPLIT_PARTICLE;
  // Surname: a capitalized word, optionally followed by up to two more
  // capitalized words to admit multi-word surnames ("Santos Silva", "Ross
  // Russell") — without this, the second author of "Barros L and Santos Silva M
  // (2019)" fails to match, the author-list match aborts, and the whole boundary
  // is missed (Barros globbed into the previous reference). Hyphenated and
  // particle surnames are already covered by the char class + `particle`.
  const surname = `[A-ZÀ-Ÿ][\\wà-ÿā-ž'’-]+(?:\\s+[A-ZÀ-Ÿ][\\wà-ÿā-ž'’-]+){0,2}`;
  // Initials with NO trailing period, 1-4 letters, hyphen allowed ("D", "DH", "H-G").
  const initials = `[A-Z](?:[-.]?[A-Z]){0,3}`;
  const oneAuthor = `${particle}${surname}\\s+${initials}`;
  const authorList = `${oneAuthor}(?:\\s+(?:and|&)\\s+${oneAuthor}|\\s+et\\s+al\\.?)*`;
  // A new reference opens with a Harvard author list immediately followed by
  // "(year)" — and, crucially, the year-paren is followed by a SPACE + the
  // title's first capital, NOT a "." (that "(year)." shape is APA — defer to the
  // APA splitter so the two never double-fire on the same boundary).
  // After "(year)" a Harvard title begins: usually a capital letter, but also a
  // digit, a quote, or a hashtag ("#EleNão: Economic Crisis…"). Accept that set
  // so a title starting with a non-letter is not missed (Barros 2019). A space
  // (no title char) still requires a following title token, never a bare year.
  const opener = new RegExp(
    `(\\s+)(?=${authorList}\\s+\\((?:19|20)\\d{2}[a-z]?\\)\\s+[A-ZÀ-Ÿ0-9“”"'‘’#])`,
    'g'
  );
  const splitPoints: number[] = [0];
  let m: RegExpExecArray | null;
  while ((m = opener.exec(block)) !== null) {
    const pos = m.index + m[1].length;
    const before = block.slice(0, m.index);
    const prevChar = before.slice(-1);
    const prevToken = (before.match(/(\S+)\s*$/) || [])[1] || '';
    // (a) Previous reference ends clean: a page number, "(year)" closer, or a
    //     terminal period — Harvard entries end "…344-65." / "…104000." / "…e2111611118.".
    const endsClean = /[).\d]/.test(prevChar);
    // (b) URL/DOI-terminated working-paper entry with no trailing period
    //     ("…Available from SSRN https://ssrn.com/abstract=3766022 …").
    const endsWithUrl = /(?:https?:\/\/|\bdoi\.org|\bwww\.|\bssrn\b)\S*(?:[ \t]\S*){0,4}$/i.test(before);
    // Never split INSIDE an author list (a connector or a bare initial just
    // before the boundary) — that orphans the real first author. This is what
    // keeps "Amengay A and Stockemer D (2019)" / "Amsalem E and Zoizner A (2022)"
    // as single two-author references rather than splitting at the second author.
    const isListConnector =
      prevChar === ',' || prevChar === '&' ||
      /,$/.test(prevToken) || /^(?:and|et|al\.?|&)$/i.test(prevToken) ||
      /^[A-Z](?:[-.]?[A-Z]){0,3}$/.test(prevToken);
    const listStart = shortenedListStart(before, splitPoints[splitPoints.length - 1]);
    if (listStart >= 0) {
      if (listStart > splitPoints[splitPoints.length - 1]) splitPoints.push(listStart);
      continue;
    }
    if ((endsClean || endsWithUrl) && !isListConnector) {
      if (pos > splitPoints[splitPoints.length - 1]) splitPoints.push(pos);
    }
  }
  if (splitPoints.length <= 1) return [block];
  const parts: string[] = [];
  for (let i = 0; i < splitPoints.length; i++) {
    const start = splitPoints[i];
    const end = i + 1 < splitPoints.length ? splitPoints[i + 1] : block.length;
    const part = block.slice(start, end).trim();
    if (part.length > 20) parts.push(part);
  }
  return parts.length > 1 ? parts : [block];
}

/**
 * Split a run-on AOM (Academy of Management) reference block into individual
 * references.
 *
 * The bare-year sibling of `splitConcatenatedApaReferences`. AOM style writes
 * the author list with a comma + period-initials exactly like APA
 * ("Egghe, L. 2006.", "Certo, S. T., Sirmon, D. G., & Brymer, R. A. 2010.") but
 * the year is a BARE "2006." — NOT the parenthesized "(2006)." that both the APA
 * and Harvard openers require. So when docpluck flows two AOM entries onto one
 * line ("Egghe, L. 2006. …131-152. Elsevier. 2016. CiteScore…"), neither
 * existing splitter fires and the second+ entries are swallowed into the first
 * (amp_1: Elsevier 2016/2021 lost into Egghe; van Raan 2006 lost into the
 * preceding entry). (regression testing 2026-06-25 — TC-1/TC-2.)
 *
 * A new AOM entry opens with one of:
 *   • a personal author list (`Surname, I. I.`, particles allowed, joined by
 *     `,`/`&`/`and`), OR
 *   • a single-/multi-word ORG author with no comma-initials ("Elsevier.",
 *     "Academy of Management.")
 * immediately followed by a BARE `Year[a-z]?.` and then the title's first
 * capital. The boundary guards mirror the APA/Harvard splitters EXACTLY (only
 * split where the previous reference ends clean `.`/`)`/digit or in a trailing
 * URL/DOI, and never inside an author list), so a clean one-per-line AOM section
 * is untouched. Blast radius is AOM-only: the multi-entry-per-line pattern does
 * not occur in any APA/Vancouver/IEEE/Nature/Harvard fixture (measured
 * 2026-06-25 across the full Scimeto corpus).
 */
export function splitConcatenatedAomReferences(block: string): string[] {
  if (block.length < 120) return [block];
  // docpluck's 2-column AOM extraction preserves a per-entry bullet marker as a
  // literal `*` between concatenated references on the same line ("…623-639.
  // *Aguinis, H., & Vandenberg, R. J. 2014. …"). The `*` sits BETWEEN the previous
  // entry's terminal period and the next author, so the bare-year opener below —
  // whose lookahead expects an author CAPITAL right after the whitespace — never
  // fires, and the concatenation stays one giant block. The `*` never occurs
  // mid-word in the corpus (0 inline `\w\*\w` across every fixture), so it is
  // unambiguously a boundary artifact: drop a ` *`-style marker to a plain space so
  // the existing splitter sees the real `Author Year. Title` boundary.
  // (regression testing cycle 7, annals_2 — the Aguinis & Vandenberg 2014
  // "An ounce of prevention" entry and ~65 other ` *Surname,` boundaries.)
  block = block.replace(INLINE_ENTRY_MARKER, ' ');
  const particle = REF_SPLIT_PARTICLE;
  const surname = `[A-ZÀ-Ÿ][\\wà-ÿā-ž'’-]+`;
  // Personal author: "Surname, I." / "van Raan, A. F." — comma then 1+ initials.
  const personalAuthor = `${particle}${surname},\\s+[A-Z]\\.(?:[-\\s]?[A-Z]\\.)*`;
  const personalList = `${personalAuthor}(?:,\\s+(?:${LIST_ELLIPSIS}\\s*)?(?:&\\s+|and\\s+)?(?:${personalAuthor}|et\\s+al\\.?))*`;
  // Organizational author: 1-4 capitalized words ending in a period, no
  // comma-initials ("Elsevier.", "Academy of Management.", "World Bank.").
  // Bounded word count so a title fragment ending in "Word." + a year is not
  // mistaken for an org opener.
  // Never "Avakian and Roberts." — two surnames joined is a narrative citation (0.7.96).
  // Not `orgNameShape`: here a name word needs two letters, so "Smith J." (a person and an
  // initial) never reads as an organisation before a bare year, and at most four name words.
  const orgAuthor = `(?!${NARRATIVE_PAIR_OPENING.source.slice(1)})[A-ZÀ-Ÿ][\\wÀ-ÿ&’'-]+(?:\\s+(?:of|and|the|&)?\\s*[A-ZÀ-Ÿ][\\wÀ-ÿ&’'-]+){0,3}\\.`;
  // Opener: an author list / org immediately followed by a BARE year+period and
  // then a title capital (a space, then a capital/digit/quote — never another
  // year). The bare-year shape `\b(19|20)\d{2}[a-z]?\.\s` is the AOM marker the
  // APA/Harvard openers (which demand "(year)") cannot see.
  //
  // "n.d." (no date) counts as the date token too, with its optional
  // disambiguating letter suffix ("n.d.a."). Requiring 4 digits meant an UNDATED
  // reference could not open an entry, so annals_3's two concatenated
  // "Merriam-Webster. n.d.a. System. …" / "n.d.b. Transaction. …" dictionary
  // entries were swallowed into the preceding Maula 2023 reference and neither
  // was ever parsed. (regression testing 2026-08-04, annals_3.)
  const dateToken = `(?:(?:19|20)\\d{2}[a-z]?|${UNDATED})\\.`;
  const opener = new RegExp(
    `(\\s+)(?=(?:${personalList}|${orgAuthor})\\s+${dateToken}\\s+[A-ZÀ-Ÿ0-9“”"'‘’#])`,
    'g'
  );
  const splitPoints: number[] = [0];
  let m: RegExpExecArray | null;
  while ((m = opener.exec(block)) !== null) {
    const pos = m.index + m[1].length;
    const before = block.slice(0, m.index);
    const prevChar = before.slice(-1);
    const prevToken = (before.match(/(\S+)\s*$/) || [])[1] || '';
    // (a) Previous reference ends clean: a page number, a year closer, or a
    //     terminal period — AOM entries end "…131-152." / "…491-502.".
    const endsClean = /[).\d]/.test(prevChar);
    // (b) URL/DOI-terminated entry with no trailing period (AOM "Retrieved from
    //     https://…" working references).
    const endsWithUrl = /(?:https?:\/\/|\bdoi\.org|\bwww\.)\S*(?:[ \t]\S*){0,4}$/i.test(before);
    // Never split INSIDE an author list (a connector or a bare initial just
    // before the boundary) — that would orphan the real first author onto the
    // previous reference.
    const isListConnector =
      prevChar === ',' || prevChar === '&' ||
      /,$/.test(prevToken) || /^(?:and|et|al\.?|&)$/i.test(prevToken) ||
      /^[A-Z]\.?$/.test(prevToken);
    // Never split immediately AFTER a lowercase surname particle ("van", "von",
    // "de", "del", "der", "di", "da", "dos", "la", "le", "el", "ten", "bin", …).
    // Because the opener's particle prefix is optional, the regex ALSO matches the
    // whitespace between a particle and its surname ("van| Raan, A. F. 2006."),
    // which would orphan the particle onto the previous reference and key the
    // author as "Raan" instead of "van Raan". The correct boundary (before "van")
    // is matched separately and kept. (regression testing 2026-06-25 — TC-2:
    // "van Raan" was being split to "Raan" when it followed a URL-terminated ref.)
    const orphansParticle =
      /^(?:van|von|de[lnr]?|di|du|da|dos|das|la|le|el|al|ten|bin|abd|abu|della|van't)$/i.test(prevToken);
    const listStart = shortenedListStart(before, splitPoints[splitPoints.length - 1]);
    if (listStart >= 0) {
      if (listStart > splitPoints[splitPoints.length - 1]) splitPoints.push(listStart);
      continue;
    }
    if ((endsClean || endsWithUrl) && !isListConnector && !orphansParticle) {
      if (pos > splitPoints[splitPoints.length - 1]) splitPoints.push(pos);
    }
  }
  if (splitPoints.length <= 1) return [block];
  const parts: string[] = [];
  for (let i = 0; i < splitPoints.length; i++) {
    const start = splitPoints[i];
    const end = i + 1 < splitPoints.length ? splitPoints[i + 1] : block.length;
    const part = block.slice(start, end).trim();
    if (part.length > 20) parts.push(part);
  }
  return parts.length > 1 ? parts : [block];
}

/**
 * Split reference section into individual references
 * Uses an aggressive recursive splitting strategy to handle lost line breaks.
 */
/**
 * A new unnumbered entry in a numeric list: the previous line ends an entry (".", ")"), and this
 * one opens with "Surname AB," / "Two Word AB," / "de Abreu MS," / "Surname A et al." and has a year
 * ("Cote J, Clobert J. 2007 Social ..."), or with a surname the text extraction glued to its year
 * ("Hadfield2010 MCMCglmm: ...", initials lost).
 */
const UNNUMBERED_NUMERIC_ENTRY =
  /(?=\n)(?<=[.)][^\S\n]*)\n(?=[^\S\n]*(?:(?:de|da|di|du|van|von|der|den|del|dos|le|la|ter|ten)[^\S\n]+)*(?:(?:\p{Lu}[\p{L}'’-]+[^\S\n]+){1,3}\p{Lu}{1,4}(?:,[^\S\n]+(?:(?:de|da|di|du|van|von|der|den|del|dos|le|la|ter|ten)[^\S\n]+)*\p{Lu}|[^\S\n]+et[^\S\n]+al\.|\.[^\S\n]+(?=(?:19|20)\d{2}))[^\n]*?\b(?:19|20)\d{2}[a-z]?\b|\p{Lu}\p{Ll}+(?:19|20)\d{2}[^\S\n]))/u;

/**
 * The same split after a line that ends with no "." or ")" ("... NatCen Social Research", a
 * report with no closing stop), for the openers no wrapped line takes: two authors with their
 * initials ("Stewart C, Piernas C, ...") or one author, initials, a full stop and the year
 * ("Wickham H. 2016"), with a year on the line; or an organisation of two to seven capitalised
 * words with no full stop inside, then ". YEAR" and a capitalised title ("Truven Health
 * Analytics. 2016 Truven health ..."; a wrapped journal line, "Am J. Epidemiol. 2010 170", has a
 * stop inside and a volume after the year; "N Engl J Med. 2010 Mar 4;362" has one-letter words
 * and a month after the year, so an organisation's words have two letters or more and its title
 * is no month (consult 2026-12-06)). Without it the entry was read into the one before
 * it, in a short block in every release and in a long one in 0.7.95's first build.
 */
/** One surname and a name suffix before ". YEAR" ("Smith Jr. 2001"): a person, keyed on the surname. */
const SUFFIXED_SURNAME = /^(\p{Lu}[\p{L}'’-]+)\s+(?:Jr|Sr)$/u;

const UNNUMBERED_NUMERIC_ENTRY_STRONG =
  /\n(?=[^\S\n]*\p{Lu}[\p{L}'’-]+(?:[^\S\n]+(?:(?:and|of|for|the|&)[^\S\n]+)?\p{Lu}[\p{L}'’-]+){1,6}\.[^\S\n]+(?:19|20)\d{2}[a-z]?[^\S\n]+(?!(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?|Spring|Summer|Fall|Autumn|Winter)\b)\p{Lu}\p{Ll})|\n(?=[^\S\n]*(?:(?:de|da|di|du|van|von|der|den|del|dos|le|la|ter|ten)[^\S\n]+)*(?:\p{Lu}[\p{L}'’-]+[^\S\n]+){1,3}\p{Lu}{1,4}(?:,[^\S\n]+(?:(?:de|da|di|du|van|von|der|den|del|dos|le|la|ter|ten)[^\S\n]+)*(?:\p{Lu}[\p{L}'’-]+[^\S\n]+){1,3}\p{Lu}{1,4}\b|\.[^\S\n]+(?=(?:19|20)\d{2}\b))[^\n]*?\b(?:19|20)\d{2}[a-z]?\b)/u;
// A person's full name, a bare year and a title that opens in lowercase ("Hadley Wickham. 2016
// ggplot2: ..."), merged into the entry before it until 0.7.95 (d-706a8e). Two name words only, so a
// wrapped journal line ("N Engl J Med. 2010 Mar") is no entry; and only after a line that ended an
// entry, so a journal line under an unfinished title ("Social Psychology. 2010 special issue") stays.
const FULL_NAME_LOWERCASE_TITLE =
  String.raw`\p{Lu}\p{Ll}+[^\S\n]+\p{Lu}\p{Ll}+\.[^\S\n]+(?:19|20)\d{2}[a-z]?[^\S\n]+(?!(?:in|suppl|vol|no|pp|online|epub|ahead|e)\b)\p{Ll}[\p{L}\d-]*:?[^\S\n]+\p{L}`;
const FULL_NAME_LOWERCASE_TITLE_LINE = new RegExp(`^${FULL_NAME_LOWERCASE_TITLE}`, 'u');

/** A whole entry, however short: an author, a date in parentheses, then a title ending in a stop. */
const SHORT_COMPLETE_ENTRY = new RegExp(
  String.raw`^\S.*?(?:\((?:(?:19|20)\d{2}[a-z]?|${UNDATED}|${IN_PRESS})(?:-[a-z])?(?:,\s[^)]{1,20})?\)\.?|\.\s(?:19|20)\d{2}[a-z]?\.)\s+\S.*(?:[.?!]["”’\]]?|\])$` +
    // Vancouver prints the year after the journal: "Lee K. Foo. Nat. 2019;4:5."
    String.raw`|^\S.*\.\s(?:19|20)\d{2}(?:\s[A-Z][a-z]{2}(?:\s\d{1,2})?)?;\S*\.$`,
  'i',
);
/** A whole entry up to a point: a date, a title, then its source ("Reply. Comment on Jones (2018)." is one title). An organisation opens an entry only after one. */
// A title may end the entry with only a note in brackets, no source after it: "(A. Evans, Ed.).",
// "(Vol. 2).", "(Original work published 1340)." (0.7.96). A bracket that starts with a year is
// a dated work the title names ("Comment on Jones (2018).") and ends nothing.
/** A running head of surnames ("Sun, Vazire ", "Sun and Vazire ") right before a "Surname, I." opening. */
const RUNNING_HEAD_BEFORE_OPENING =
  /^[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+(?:,| and| &) [A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+\s+(?=[A-ZÀ-Ÿ][\wà-ÿā-ž'-]+, (?:[A-ZÀ-Þ]\.\s?)+[,&(]?)/u;
/** A Vancouver author list at the start of an entry, before its title: "Gardner B. ", "Seger CA, Spiering BJ. ". */
const VANCOUVER_LEAD_AUTHORS =
  /^((?:[A-ZÀ-Ÿ][\p{L}'’-]+(?: [A-ZÀ-Ÿ][\p{L}'’-]+)? [A-Z]{1,4})(?:, (?:[A-ZÀ-Ÿ][\p{L}'’-]+(?: [A-ZÀ-Ÿ][\p{L}'’-]+)? [A-Z]{1,4}))*(?:,? et al)?)\.\s+[\p{Lu}"'‘“(\d]/u;
const ENDS_WITH_DATED_ENTRY = new RegExp(
  String.raw`(?:\((?:(?:19|20)\d{2}[a-z]?|${UNDATED}|${IN_PRESS})[^)]{0,20}\)\.?|\.\s(?:19|20)\d{2}[a-z]?\.)\s+\S(?:.*?[.?!]\s+\S.{2,}|.*\((?!\s*(?:19|20)\d{2})[^()]{2,60}\)\.)$` +
    // A Vancouver entry dated after its journal ends with the locator: "Behavior Research Methods.
    // 2007; 39 (2) 175-191." or "J Foo. 2019;12(3):45-67." (0.7.96, d-27c18e).
    String.raw`|\S.*\.\s(?:19|20)\d{2}[a-z]?(?:\s[A-Z][a-z]{2}(?:\s\d{1,2})?)?;\s*\d+\s*(?:\(\s*[\w-]+\s*\))?\s*:?\s*[\w–-]+\.(?:\s.*)?$`,
  'is',
);
/** An undated or forthcoming date in parentheses within an entry's first words: "Smith, J. (n.d.-a).", "Lee, K. (in press)." */
// Only a name may stand before the date: letters, initials, commas, "&". A digit, a colon or a
// bracket before it means the chunk opens with the tail of the entry before ("... (pp. 11-36). New
// York, NY: Academic Press. BBC. (n.d.).", "London, England: Author. ASFAR. (n.d.)."), which must
// stay with that entry (0.7.96 corpus comparison).
/**
 * A chunk that opens with the end of the entry before it: a source, then a phrase that only ever
 * ends an entry, then another entry ("The Social Science Journal. Advance online publication.
 * Defense Logistics Agency. (2019)."). Group 1 is the head to move back. No date or bracket in it.
 */
const ENTRY_ENDING_HEAD =
  /^([^()\d]{0,150}?\b(?:Advance online publication|Manuscript submitted for publication|Manuscript in preparation|Manuscript under review|Unpublished manuscript)\.)\s+(?=\p{Lu}[^]{0,150}?\((?:19|20)\d{2}[a-z]?[),])/u;
/** An entry that ends inside a web address: its last word is a link, cut after "/", "_" or "-". */
const URL_CUT_AT_END = /(?:https?:\/\/|www\.)\S*[/_-]$|\s(?:[\w.-]+\/)+[\w.-]*[/_-]$/;
/** The rest of that address opening the next chunk: one word with no bracket, before a capital. */
// Never a list number ("22. Bhattacharyya M, …" opens entry 22, 0.7.96).
const URL_TAIL_HEAD = /^(?!\[?\d{1,4}[.\])]\s)([^\s(),;]*[/_.][^\s(),;]*)\s+(?=\p{Lu})/u;
// An organisation's acronym in brackets may end the name ("General Data Protection Regulation (GDPR).
// (n.d.)."); with it the entry read as undated and was merged into the one before (d-27c18e).
const PAREN_UNDATED_OPENING = new RegExp(String.raw`^[\p{L}\p{M}\s.,&'’-]{1,120}?(?:\(\p{Lu}[\p{Lu}&-]+\)\.?\s*)?\((?:${UNDATED}|${IN_PRESS})\)`, 'iu');
/**
 * A meta-analysis marker glued before the next entry in a list printed as one run of text
 * ("…(Original work published 1985) *Gelman, A., …"). It is stripped at a line start already
 * (REFERENCE_PREFIX_PATTERNS); every splitter drops it inline too, so the opening reads as one.
 */
const INLINE_ENTRY_MARKER = /\s\*(?=[A-ZÀ-Ÿ])/g;
/** A part of a work with its number or letter and a stop ("Volume I.", "Part E.", "Chapter 3."): never an entry's opening. */
const BIBLIOGRAPHIC_PART_OPENING =
  /^(?:Volume|Vol|Part|Chapter|Section|Appendix|Supplement|Issue|Book|Table|Figure|Edition|Number|No)\.?\s+(?:[IVXLC]+|\d+|[A-Z])\.\s/;
/**
 * A place of publication before its publisher ("London, England: Sagwan Press.", "Berlin, Germany:")
 * reads as "Surname, Firstname" but sits inside the entry it belongs to (0.7.96).
 */
const PLACE_OF_PUBLICATION_OPENING = /^[A-ZÀ-Ÿ][\wà-ÿā-ž'-]+,\s+(?:The\s+)?[A-ZÀ-Ÿ][a-zà-ÿā-ž]+(?:\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž]+)?:\s/;
/** A place of publication and its publisher, up to the stop after the publisher: "Oxford, England: Blackwell. ". */
const PLACE_AND_PUBLISHER = /^[^:()]{1,60}:\s[^.()]{1,80}\.\s+(?=\p{Lu})/u;
/**
 * A surname with a capitalised particle ("De Roni P,", "Van Dongen HP.", "De Roni, P.") opens an
 * entry as a plain surname does (0.7.96). Only with initials after it: "De Gruyter, Berlin" is a
 * publisher and its place.
 */
/** The capitalised particles a surname may open with ("De Roni", "Van der Meer"). */
const SURNAME_PARTICLE = String.raw`(?:De|Di|Da|Du|Van|Von|Le|La|Del|Della|Dos|Das|Van\sder|Van\sden|Von\sder)`;
const PARTICLE_SURNAME_OPENING = new RegExp(
  String.raw`^${SURNAME_PARTICLE}\s[A-ZÀ-Ÿ][\wà-ÿā-ž'-]+(?:,\s+[A-ZÀ-Þ]\.|\s+[A-ZÀ-Þ]{1,3}(?:[,.]|\s+et\s+al\b))`,
);
/** An organisation name then its date and the start of a title: an entry's opening, in every author-year style. */
const ORG_ENTRY_OPENER = new RegExp(
  String.raw`^(?!In\s)${ORG_NAME_IN_TEXT}(?:\.?\s*\((?:${ENTRY_PAREN_DATE})\)\.|\.\s+(?:19|20)\d{2}[a-z]?\.)\s+[A-ZÀ-Ÿ\d"“]`,
  'u',
);
/**
 * A person's entry opening with its year: "Kass, R. (1995).", "Muir WM, Smith J. 2008 ",
 * "Muir WM et al. 2008 ", or two Vancouver names whose year comes after the journal ("Grolnick WS,
 * Ryan RM, Deci EL. Inner resources … 1991;"). Like an organisation's, it opens an entry even right after a page range
 * or an article number, where a list printed as one run of text puts it (0.7.96).
 */
const PERSON_ENTRY_OPENER = new RegExp(
  String.raw`^(?:${SURNAME_PARTICLE}\s)?\p{Lu}[\p{L}'’-]+(?:(?:,\s(?:\p{Lu}\.\s?)+|\s\p{Lu}{1,3}(?:[,.]|\set\sal\b))[^()]{0,250}?(?:\((?:19|20)\d{2}[a-z]?\)\.|\.\s(?:19|20)\d{2}[a-z]?[.;\s])|\s\p{Lu}{1,3},\s\p{Lu}[\p{L}'’-]+\s\p{Lu}{1,3}[,.])`,
  'u',
);
/**
 * Two surnames joined by "and" or "&" before a date ("Avakian and Roberts (2012a).") is a narrative
 * citation, not an organisation: a prose note printed inside a reference list took that shape and
 * became an entry of its own, taking the citations of the real "Avakian, S., & Roberts, J." (0.7.96).
 */
const NARRATIVE_PAIR_OPENING = /^[A-ZÀ-Ÿ][\wÀ-ÿ'’-]*\s+(?:and|&)\s+[A-ZÀ-Ÿ][\wÀ-ÿ'’-]*\.?\s*(?:\(|(?:19|20)\d{2})/u;
/** Harvard prints no stop after the date: "JASP Team (2023) JASP". */
const ORG_ENTRY_OPENER_HARVARD = new RegExp(
  String.raw`^(?!In\s)${ORG_NAME_IN_TEXT}\s*\((?:${ENTRY_PAREN_DATE})\)\s+[A-ZÀ-Ÿ\d"“]`,
  'u',
);
/** Where a dated entry opens: a name's last letter, then "(YEAR)" or, in the bare-year styles, ". YEAR. ". */
const DATED_ENTRY_OPENING = new RegExp(String.raw`[\p{L}.]\s*\((?:${ENTRY_PAREN_DATE})\)|\p{L}\.\s(?:19|20)\d{2}[a-z]?\.\s`, 'giu');
const FULL_NAME_LOWERCASE_TITLE_ENTRY = new RegExp(String.raw`(?=\n)(?<=[.)\d][^\S\n]*)\n(?=[^\S\n]*` + FULL_NAME_LOWERCASE_TITLE + ')', 'u');
/**
 * A Vancouver author list and a bare year ("Lee J, Kim K. 2016 mRNA ...", "Hou K et al. 2022 ...")
 * after a line that ended an entry. The author-year reader's own split wants a year followed by
 * ".", ";" or ":", so in a short list such an entry was joined onto the one above (d-706a8e).
 */
const VANCOUVER_BARE_YEAR_ENTRY =
  /(?=\n)(?<=[.)\d][^\S\n]*)\n(?=[^\S\n]*\p{Lu}[\p{L}'’-]+[^\S\n]+\p{Lu}{1,3}(?:,[^\S\n]+\p{Lu}[\p{L}'’-]+[^\S\n]+\p{Lu}{1,3})*(?:,?[^\S\n]+et[^\S\n]+al)?\.[^\S\n]+(?:19|20)\d{2}[a-z]?[^\S\n]+\S)/u;

/** An author list that goes on past the end of its line: "&", "and", an initial and its comma
 *  ("B.,", "AB,") or a surname particle ("Van", "de"). */
const UNFINISHED_AUTHOR_LIST_END =
  /(?:\s&|\sand|(?<!\p{L})\p{Lu}{1,3}\.?,|(?<!\p{L})(?:[Vv]an|[Vv]on|[Dd]e|[Dd]er|[Dd]en|[Dd]el|[Dd]ella|[Dd]i|[Dd]u|[Dd]a|[Ll]e|[Ll]a|[Tt]en|[Tt]er|dos|das))$/u;

/** A piece that is nothing but names, initials and their joins ("Fox, M. D., Snyder, A. Z., Van
 *  Essen, D. C., Raichle, M. E. &"): the author list is still running. A title ending in "and"
 *  ("Young and old adults' concerns about morality and") is no author list. */
const AUTHOR_LIST_ONLY =
  /^(?:(?:\p{Lu}[\p{L}'’-]*\.?|(?:\p{Lu}\.-?){2,3}|van|von|de|der|den|del|della|di|du|da|le|la|ten|ter|dos|das|&|and|et|al\.)[,;]?(?:\s+|$))+$/u;

/** A name with its initials, then another author or the year: "Rose KD. 2005 ", "Kivell TL,
 *  Deane AS", "Holland, P. W., Marletaz, F.". A journal's name has no second name with initials:
 *  "Culture, Health & Sexuality. 2016;", "Series B, Biological sciences", "World J. Gastroenterol.". */
const VANCOUVER_NAME_OPENING =
  /^(?:[A-Z][a-z]{0,3}\s)?\p{Lu}[\p{L}'’-]+(?:\s\p{Lu}{1,3}(?:,\s\p{Lu}[\p{L}'’-]+\s\p{Lu}{1,3}[,.\s]|\.\s(?:19|20)\d{2}[a-z]?\s)|,\s(?:\p{Lu}\.\s?){1,3}(?:,|\s&))/u;

function splitIntoReferences(refSection: string, style?: CitationStyleType): string[] {
  // Normalize line breaks. An author list cut from its "(year)." by a blank line ("…, &
  // Wicherts, J. M.⏎⏎(2016). The prevalence … (1985-2013). Behavior …") is one entry: split
  // there, the authors were lost and the fragment took the year range in its title as its year
  // (d-31811c).
  const section = refSection
    .replace(/\r\n/g, '\n')
    .replace(/([A-Za-zÀ-ÿ'’-]+,\s*(?:[A-Z]\.\s?){1,4})[ \t]*\n[ \t]*\n[ \t]*(?=\((?:19|20)\d{2}[a-z]?(?:,[^)]{0,20})?\)\.)/g, '$1 ');

  // Run-on Harvard reference list short-circuit. docpluck's academic
  // normalization flows the WHOLE Harvard reference section into one paragraph
  // (it keeps per-entry newlines for APA but joins Harvard's tighter spacing).
  // The generic author-year / inline splitters below are built for
  // newline-separated entries and FRAGMENT a run-on Harvard list at the "(year)"
  // between author and title ("Caprettini B et al. (2021)" | "Redistribution,
  // …Caselli M et al. (2020)…"), which then defeats the per-block Harvard
  // splitter. When the section is Harvard-family AND clearly run-on (few
  // newlines per "(year)" marker), split the whole section with the purpose-built
  // Harvard splitter up front and use that result directly. (regression testing
  // 2026-06-12 — bjps_1: 9→~107 refs, refs.f1 0.05→~0.97.)
  if (style && ['harvard', 'asa', 'chicago-ad', 'aom'].includes(style)) {
    const yearMarkers = (section.match(/\((?:19|20)\d{2}[a-z]?\)/g) || []).length;
    const newlines = (section.match(/\n/g) || []).length;
    if (yearMarkers >= 5 && newlines < yearMarkers * 0.5) {
      const harvardParts = splitConcatenatedHarvardReferences(section.replace(/\n/g, ' '))
        .map(p => p.trim())
        .filter(p => p.length > 20);
      if (harvardParts.length >= yearMarkers * 0.7) {
        return harvardParts;
      }
    }
  }

  // 1. Initial rough split by double newlines or clear numbering
  // Also handles "1Burnett" and " 1 Author" formats
  //
  // Bracket-numbered lists ([1], [2], …) must split ONLY on the bracket markers.
  // A bare "N." at line start in such a list is a volume/edition number wrapped
  // inside an entry — e.g. IEEE ref [17] "…The Petri Net Approach, vol.\n16. Cham,
  // Switzerland: Springer, 2010." — and the bare-"N." / digit-glued alternatives
  // would FALSE-split it at "16. Cham", spawning a phantom author-less reference
  // and a duplicate listNumber (ieee_access_2; regression testing 2026-06-10).
  // Only treat the list as bracket-numbered when brackets clearly dominate, so
  // bare-numbered lists with a stray "[12]" inside an entry (plos_med_1: 4
  // brackets vs 33 bare markers) keep their full splitter.
  const bracketMarkers = (section.match(/\n\s*\[\d+\]/g) || []).length;
  const bareMarkers = (section.match(/\n\s*\d{1,3}\.\s/g) || []).length;
  const isBracketNumbered = bracketMarkers >= 3 && bracketMarkers >= bareMarkers;
  // A list numbered "(1)", "(2)": only then is "(2)" at a line start a boundary; a wrapped title line
  // "(2) Revisited: ..." inside an entry is not (0.7.96).
  const isParenNumbered =
    (section.match(/^\s*\(\d{1,3}\)\s+[A-ZÀ-Ÿ]/gm) || []).length >= 2 && /^\s*\(1\)\s/m.test(section);
  const numberedSplitPattern = isBracketNumbered
    ? /\n\s*(?=\[\d+\]\.?\s*)/g
    : isParenNumbered
      ? /\n\s*(?=\(\d{1,3}\)\s+[A-ZÀ-Ÿ])/g
      : /\n\s*(?=\d{1,3}\.(?:\s+|(?=[A-Za-zÀ-Ÿ]))|\[\d+\]\.?\s*|\d{1,3}(?=[A-ZÀ-Ÿ][a-zà-ÿā-ž])|\d{1,3}\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž])/g;
  let blocks = section.split(/\n\s*\n/).flatMap(b => b.split(numberedSplitPattern)).map(b => b.trim()).filter(b => b.length > 20);

  // 1b. Handle pdftotext output: if the split produced only one giant block
  // (no double newlines), use line-by-line joining. pdftotext wraps at page width
  // (~80 chars) so references are single-newline-separated with continuation lines
  // starting with uppercase words (titles, journals) that aren't new references.
  // 1b. Handle pdftotext output: references may be single-newline-wrapped across lines.
  // After header/footer stripping, double newlines may appear where headers were removed,
  // creating multiple blocks. Apply line-by-line joining to each large block.
  // A numbered style's list is split by its numbers; one printed without them ("Lee K. Foo. Nat.
  // 2019;4:5." on one line, the next entry on the next) is read line by line like any other (0.7.96).
  const isNumeric = style && ['vancouver', 'ieee', 'nature', 'ama'].includes(style);
  const listIsNumbered = isParenNumbered || /^\s*(?:\[\d{1,3}\]|\d{1,3}[.)]?\s)/m.test(section);
  if (!isNumeric || !listIsNumbered) {
    // Match author patterns at line start:
    // - APA: "Smith, J." or "Smith, John" (comma after last name)
    // - Vancouver/British: "Smith J," or "Smith AB," (space between name and initials)
    // - Org with year: "WHO (2020)"
    // Match author patterns at line start. Handles:
    // - Simple: "Smith, J." or "Smith, John"
    // - Particle names: "De Martino, B." "van Dalen, H." "O'Brien, K."
    // - Org authors: "WHO (2020)"
    // - Vancouver: "Smith J," "Smith AB,"
    // Particle prefixes (case-insensitive): De, Van, Von, Di, Le, La, El, Al-, O', ten, Mc, Mac, Del, Della, Dos, Das, Den, du, van't, Kordes-de, etc.
    // Pattern: optional particle prefix(es) + Uppercase surname + comma/space + initial
    const particlePrefix = REF_SPLIT_PARTICLE;
    // Also handle hyphenated compound particles like "Kordes-de Vaal"
    const compoundParticle = `(?:[A-ZÀ-Ÿ][\\wà-ÿā-ž'-]+-(?:de|van|von|di|le|la)\\s+)?`;
    // Build pattern based on style — ASA gets extra no-comma full-name pattern
    const asaNoCommaPattern = (style === 'asa')
      ? `|${compoundParticle}${particlePrefix}[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+\\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž]{2,}`   // ASA no-comma: "LastName FirstName"
      : '';
    // A PARTICLE-LESS two-word surname opens a reference line too: "Strohkorb Sebo,
    // S., Traeger, M., …". `particlePrefix` only knows Van/Von/De/Ben/…, so it cannot
    // consume "Strohkorb", and the comma-form alternative below (which expects the
    // comma right after ONE surname word) fails at position 0. The line was therefore
    // not recognized as a new reference and got JOINED onto the previous entry — in
    // annals_1 the 2016 "Strohkorb, S., …" reference absorbed the trailing word
    // "Strohkorb", and the 2018 reference began at "Sebo, S., …". The in-text
    // "Strohkorb Sebo … (2018)" then had no correctly-keyed target and resolved
    // against the WRONG same-surname 2016 reference.
    //
    // Requiring a following `, Initial.` keeps this tight: an ordinary two-word
    // sentence fragment wrapping onto a continuation line does not match, so genuine
    // continuation lines are still joined. (regression testing 2026-08-04, annals_1
    // — R-0177 Sonnet audit, "Strohkorb Sebo".)
    const compoundSurnameNoParticle =
      `[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+\\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+,\\s*[A-Z]\\.`;
    const newRefLinePattern = new RegExp(
      `^(?:\\*\\s*)?(?:` +
      `${compoundParticle}${particlePrefix}[A-ZÀ-Ÿ][\\wà-ÿā-ž'-]+,\\s*[A-ZÀ-Þ](?:\\.|[a-zà-ÿā-ž])|` +  // With comma: "LastName, I." or "LastName, First" (an initial may be accented: "Kovács, Á. M.")
      `${compoundParticle}${particlePrefix}[A-ZÀ-Ÿ][\\wà-ÿā-ž'-]+\\s+[A-ZÀ-Þ]{1,3}[,.\\s]|` +          // Vancouver: "LastName ABC,"
      compoundSurnameNoParticle +
      asaNoCommaPattern +
      `)|^(?:\\*\\s*)?[A-ZÀ-Ÿ]{2,}[.\\s]+\\((?:19|20)\\d{2}` +
      // An organisation of several words, or a date of "n.d." / "in press": "World Health
      // Organization. (n.d.).", "Open Science Framework. (2020)." Without it the line was
      // joined onto the entry before it (d-cbaf3d).
      `|^(?:\\*\\s*)?${ORG_NAME_AT_LINE_START}\\.?\\s*\\((?:(?:19|20)\\d{2}[a-z]?|${UNDATED}|${IN_PRESS})\\)` +
      // Acronym-colon org author: "KNAW: Royal Dutch Academy of Arts and
      // Sciences. (2018)." The year is NOT adjacent to the acronym (it follows
      // the spelled-out name), so the WHO-style "ACRONYM. (year)" alternative
      // above misses it and the entry gets merged into the previous reference.
      // An all-caps acronym + colon + a capitalized word at line start is a
      // distinctive org-author reference opener. (regression testing session
      // 2026-06-07b cycle 5; surfaced on chen_2021_jesp "KNAW: …".)
      `|^(?:\\*\\s*)?[A-ZÀ-Ÿ]{2,}:\\s+[A-ZÀ-Ÿ]` +
      // In the bare-year styles an organisation opens its entry with "Name. YEAR." ("JASP Team.
      // 2023. JASP (Version 0.16)."); the line was joined onto the entry before (0.7.96).
      (style && ['asa', 'aom', 'chicago-ad'].includes(style)
        ? `|^(?:\\*\\s*)?(?!${NARRATIVE_PAIR_OPENING.source.slice(1)})${ORG_NAME_AT_LINE_START}\\.\\s+(?:19|20)\\d{2}[a-z]?\\.\\s`
        : '')
    );
    const allJoinedRefs: string[] = [];

    for (const block of blocks) {
      // Only apply line-by-line joining to blocks that contain single-newline-wrapped content.
      //
      // The <200-char skip assumes a short block cannot need joining, but ONE
      // reference whose AUTHOR LIST wraps is legitimately shorter than that. When a
      // BLANK line precedes such an entry, `section.split(/\n\s*\n/)` makes it its
      // own ~159-char block, joining is skipped, and the wrapped list is never
      // rejoined — so the entry keys on the author after the break instead of the
      // first one. annals_2 prints exactly this (the "*" marks a reviewed study):
      //
      //     *Casper, W. J., Eby, L. T., Bordeaux, C., Lockwood, A., &
      //     Lambert, D. A. 2007. Review of research methods in IO/OB work-family…
      //
      // which parsed as "Lambert 2007", so the in-text "Casper, Eby, …, & Lambert
      // (2007)" had no correctly-keyed reference to resolve to. The SAME entry after
      // a single newline joins fine (it lands in a ≥200-char block with its
      // predecessor), which is why a synthetic single-newline test passes while the
      // real document stays broken.
      //
      // The continuation line CANNOT be identified by shape: "Lambert, D. A. 2007."
      // is indistinguishable from a genuine reference opener. The reliable signal is
      // on the line BEFORE the break — an author list that is grammatically
      // INCOMPLETE, ending in "&" / "and" / a comma / an initial. A reference never
      // ends that way, so such a line must continue onto the next one.
      const hasDanglingAuthorLine = block
        .split('\n')
        .slice(0, -1)
        .some(l => /(?:,|&|\band)\s*$|,\s*[A-Z]\.\s*$/.test(l.trim()));
      // A short block is read line by line too when a line before the last is a whole entry
      // ("Lee K. Foo. Nat. 2019;4:5." then "Kim J. Bar. Cell. 2018;1:2.", 0.7.96). Only a
      // line within the 40-character completeness bar counts: a longer one ("Bauer, P. J. (2007).
      // Event Memory. In W. Damon, R. M.") is a wrapped entry, judged below as before.
      const hasShortCompleteLine = block
        .split('\n')
        .slice(0, -1)
        .some(l => l.trim().length <= 40 && SHORT_COMPLETE_ENTRY.test(l.trim()));
      if (!block.includes('\n') || (block.length < 200 && !hasDanglingAuthorLine && !hasShortCompleteLine)) {
        allJoinedRefs.push(block);
        continue;
      }

      const bLines = block.split('\n');
      let current = bLines[0] || '';

      for (let i = 1; i < bLines.length; i++) {
        const line = bLines[i].trim();
        if (!line) continue;
        // A person's full name, a bare year and a title in lowercase ("Hadley Wickham. 2016
        // ggplot2: ...") opens an entry when the line before ended one; it was joined onto that
        // entry until 0.7.95 (d-706a8e). A wrapped journal line follows an unfinished title.
        const fullNameOpener = FULL_NAME_LOWERCASE_TITLE_LINE.test(line) && /[.)\d]\s*$/.test(bLines[i - 1]);
        if (newRefLinePattern.test(line) || fullNameOpener) {
          // Check if the new line is actually a continuation (starts with "&" or "and")
          if (/^(?:&|and\b)/i.test(line)) {
            current += ' ' + line;
            continue;
          }
          const currentTrimmed = current.trim();
          // Relaxed completeness check: 40+ chars (was 80), also accept bare years like "2020." "2020;"
          // A short entry is complete too when its date is followed by a finished title: "JASP
          // Team. (2023). JASP (Version 0.16)." (39 characters) took the next entry in (0.7.96).
          const looksComplete = (currentTrimmed.length > 40 || SHORT_COMPLETE_ENTRY.test(currentTrimmed)) &&
            // an undated or forthcoming entry ("(n.d.)", "(in press)") is complete too (d-cbaf3d)
            (new RegExp(String.raw`\((?:\d{4}[a-z]?|${UNDATED}|${IN_PRESS}(?:-?[a-z])?)\)`, 'i').test(currentTrimmed) || /\b(19|20)\d{2}[a-z]?[.;,)\s]/.test(currentTrimmed)) &&
            // An entry cut after "," or "&" goes on, unless it has its date and the line opens a
            // whole entry ("… adults in Study B," / "Ybarra, O., … (2008).", 0.7.96).
            (!/[,&]\s*$/.test(currentTrimmed) || (datedEntryEndsHere(currentTrimmed) && WHOLE_AUTHOR_DATE_OPENING.test(line)));
          if (looksComplete) {
            if (currentTrimmed.length > 20) allJoinedRefs.push(currentTrimmed);
            current = line;
          } else {
            current += ' ' + line;
          }
        } else {
          current += ' ' + line;
        }
      }
      if (current.trim().length > 20) allJoinedRefs.push(current.trim());
    }

    if (allJoinedRefs.length >= 2) {
      // Don't return yet — pass through step 1c for inline splitting of any
      // large blocks that step 1b couldn't separate (e.g., different author formats)
      blocks = allJoinedRefs;
    }
  }

  // 1c. Inline splitting: handle references concatenated without proper newlines.
  // Some PDFs (SSRN, certain publishers) output all references as one continuous text block.
  // Also catches blocks where line-by-line joining merged refs that should be separate.
  // Split at ". Author, I." boundaries where a year follows within ~300 chars.
  blocks = blocks.flatMap(rawBlock => {
    // A marked entry ("… 1985) *Gelman, A., …") opens like any other (0.7.96).
    const block = rawBlock.replace(INLINE_ENTRY_MARKER, ' ');
    // Skip small blocks. For blocks with many well-separated newlines, skip inline splitting
    // to avoid false splits (the newline-based step 2 handles them properly).
    const newlineCount = (block.match(/\n/g) || []).length;
    // A short block holding two dated entries is split too: "JASP Team. (2023). JASP (Version
    // 0.16). Jeffreys, H. (1939). Theory of probability ..." is 118 characters (0.7.96). Each
    // candidate is still validated below (an author pattern and a year).
    const twoDatedEntries = (block.match(DATED_ENTRY_OPENING) || []).length >= 2;
    if ((block.length < 200 && !twoDatedEntries) ||(newlineCount > 5 && block.length / (newlineCount + 1) < 200)) {
      return [block];
    }

    // Two-pass approach: find candidate split points, then validate each one.
    // Pass 1: find positions where a new reference likely starts.
    // Pattern: after period/paren/bracket preceded by 2+ lowercase/digit chars (sentence end,
    // not author initial like "S."), followed by space and an uppercase letter.
    const candidates: number[] = [];
    // A BRACKET-numbered reference ("[22] W. O. Kermack …") is delimited only by
    // its "[N]" marker, never by an internal sentence period — a real next entry
    // begins at "[23]", not mid-text. When the block carries a "[N]" marker, a
    // journal name with an internal period ("Proceedings of the royal society of
    // london. Series A, …") otherwise reads as sentence-end + "Series A," →
    // "Surname A," and FALSE-split the entry at its journal name, orphaning the
    // tail and its year (ieee_access_2 Kermack [22] 1927 — regression testing
    // cycle 6). For such blocks, only split where a "[N]" marker actually begins.
    // (Bare-numbered Vancouver run-ons with no brackets — "…J Foo. 2019. Brown KL,
    // …" — still split on the author pattern below; they have no marker to anchor.)
    const blockIsBracketNumbered = /\[\d+\]/.test(block);
    // Match sentence endings: 2+ lowercase/digit chars then one or more closing punctuation
    // (.)\] etc.), then whitespace before uppercase. The + handles "89). " and "38]. " patterns.
    // A bracketed note may end in an abbreviation's stop or one digit ("(A. Evans, Ed.).",
    // "(Vol. 2).", 0.7.96). Not any capital: "(HHEM). Part E." is inside one entry.
    // A page range may end in one digit ("4, 5-6. World Health Organization. (2018).", 0.7.96);
    // the page-range rule below keeps that point for an organisation opening only.
    // An entry that ends in its DOI, URL or PubMed number has no stop after it ("… doi:
    // 10.1056/NEJMoa1011205 CDC (1981b). …", "… 161.html U.S. Census Bureau. (2009). …", 0.7.96).
    // Nor does a web address cut at a line break ("… -lei sten/ Statista. (2019c, …).") or the
    // original date of an ancient work ("(Original work published ~500 BC) Statista.", 0.7.96).
    // A DOI or web address may end in one letter or digit after a dot and then close a bracket or
    // the sentence ("(doi:10.1111/j.1532-7078.2007.tb00230.x) Meyer M, …", 0.7.96); the
    // two-character sentence end above never saw it. A web address cut after its "/" whose last
    // part was printed apart ("https://hrs.isr.umich.edu/ about U.S. Bureau of Economic Analysis.
    // (2024, March 13).") ends at that part (0.7.96).
    const candidatePattern =
      /(?:(?:[a-z0-9]{2}|[-–]\d|[a-z]\.\)|\s\d\))[\.\)\]]+|\b(?:BCE?|B\.C\.(?:E\.)?|AD|A\.D\.|CE|C\.E\.)\)\.?|(?:\b10\.\d{4,9}\/\S+|https?:\/\/\S+|\bPMID:\s*\d+)(?<![.,;:)\]])[)\]]?\.?|https?:\/\/\S+\/\s[a-z][\w.~%\/-]*|[a-z0-9]\/)\s+(?=[A-ZÀ-Ÿ])/g;
    let m: RegExpExecArray | null;
    while ((m = candidatePattern.exec(block)) !== null) {
      // Split position is right before the uppercase letter
      let splitPos = m.index + m[0].length;
      if (OSF_ID_AFTER_LINK(block.slice(m.index, splitPos).trimEnd(), block.substring(splitPos, splitPos + 6))) {
        splitPos += 6;
        if (!/^[A-ZÀ-Ÿ]/.test(block.charAt(splitPos))) continue;
      }
      // Bracket-numbered block: only a real "[N]" marker (preceded by whitespace,
      // which the candidate pattern's sentence-end can't satisfy) is a boundary —
      // so reject every internal sentence-period candidate here.
      if (rejectIf(blockIsBracketNumbered && !/^\[\d+\]/.test(block.slice(splitPos)), 'split:bracket-numbered-sentence-end')) continue;
      // Skip splitting at volume/page range boundaries: "94–107. Author" or "e123). Author"
      // These are within a single reference (page ranges), not between two references.
      // NOTE: Do NOT skip year boundaries ("2005. Author") — those ARE valid splits between refs.
      // When the entry ends in its DOI or web address, the digits inside it ("10.1037/0022-3514.
      // 70.5.945.") are no page range or article number: the address is the whole match, so it is
      // left out (0.7.96 corpus comparison: "… 945. Connell, R, W (1995)." stayed merged).
      const endsInLink = /^(?:10\.\d|https?:\/\/|PMID)/i.test(m[0]);
      const preText = endsInLink ? '' : block.substring(Math.max(0, m.index - 10), m.index + m[0].length);
      // An organisation opening is judged in pass 2 even here: an entry ends in its pages
      // ("…3, 1-9. Office of Management and Budget. (2018). …", 0.7.96).
      const orgHere = ORG_ENTRY_OPENER.test(block.substring(splitPos, splitPos + 300)) ||
        ORG_ENTRY_OPENER_HARVARD.test(block.substring(splitPos, splitPos + 300));
      // So is an opening behind a running head ("…, 173-186. Sun, Vazire Wilson, R. E., …").
      const headHere = RUNNING_HEAD_BEFORE_OPENING.test(block.substring(splitPos, splitPos + 120));
      // And a person's opening with its year ("…, 473-480. Muir WM et al. 2008 …", 0.7.96).
      const personHere = PERSON_ENTRY_OPENER.test(block.substring(splitPos, splitPos + 300));
      if (rejectIf(/\d{1,4}[-–]\d{1,4}[\.\)]/.test(preText) && !orgHere && !headHere && !personHere, 'split:after-page-range')) continue;
      if (rejectIf(/[pe]\d{2,}[\.\)]/.test(preText) && !orgHere && !headHere && !personHere, 'split:after-article-number')) continue;
      candidates.push(splitPos);
    }

    if (candidates.length === 0) {
      return [block];
    }

    // Pass 2: validate each candidate — the text starting at splitPos must look like
    // a new reference author pattern followed by a year within ~300 chars.
    // Handles: APA "Smith, J.", ASA "Smith, John", Vancouver "Smith J,"
    // Also: no-period initials "Smart, C," (some British journals)
    // Vancouver author initials must be followed by a COMMA (next author) or a
    // PERIOD (end of author list → title) — NOT a bare space. A bare space let a
    // multi-word JOURNAL abbreviation masquerade as "Surname Initial": "Eur J
    // Obstet…" / "Int J Gynaecol…" (J = "Journal") matched "Surname=Eur, init=J",
    // so step 1c FALSE-split a Vancouver entry at its title→journal period and
    // dropped the (yearless) author+title half, leaving the journal as an
    // author-less reference (plos Cornelissen #9, Munro #25). Requiring [,.]
    // after the initials keeps every real "Smith JA," / "Smith JA. Title" start.
    // (regression testing 2026-06-07e — O1-residual.)
    // A Vancouver-style lead author with "et al." ("Muir WM et al. 2008 …") opens an entry as
    // "Muir WM," and "Muir WM." do; without it the entry stayed inside the one before (0.7.96).
    // An initial may be accented ("Kovács, Á. M.", 0.7.96).
    const refStartPattern = /^[A-ZÀ-Ÿ][\wà-ÿā-ž'-]+(?:,\s+[A-ZÀ-Þ](?:\.|[a-zà-ÿā-ž]{1,20}|,)|\s+[A-ZÀ-Þ]{1,3}(?:[,.]|\s+et\s+al\b))/;
    // A numbered (IEEE/Vancouver) reference's conference/journal info embeds a
    // capitalized word followed by a publication month + year — e.g. the venue
    // "…Int. Conf. Netw., Sens. Control, Apr. 2015, pp. 492-497" reads, to the
    // comma-form of refStartPattern, as "Surname=Control, Firstname=Apr … 2015",
    // so step 1c FALSE-split reference [5] at "Control", spawning a phantom
    // author-less "Control 2015" reference and losing Wang's year (the split
    // also shifted every later numeric index, mis-matching [16]/[17]). A real
    // "Surname, Firstname … year" reference start never names a MONTH as the
    // first name. Reject any candidate whose word after the comma is a month
    // (full or abbreviated). (regression testing 2026-06-10 — ieee_access_2.)
    // "Surname, Month <digits>" is a publication DATE ("Control, Apr. 2015"),
    // not a "Surname, Firstname" reference start. The trailing \d (a day or year
    // right after the month) is what tells a date from a real first name that
    // merely happens to be a month — "Maybury, June A." has a capital initial,
    // not a digit, after "June", so it is NOT rejected.
    const MONTH_DATE_AFTER_COMMA =
      new RegExp(String.raw`^[A-ZÀ-Ÿ][\wà-ÿā-ž'-]+,\s+(?:${MONTH_NAMES}|${MONTH_ABBREVIATIONS})\.?,?\s+\d`);
    // For HARVARD-family styles the reference year is a PARENTHETICAL "(year)"
    // immediately after the author list ("Baccini L and Sattler T (2021) …"). A
    // title phrase that merely reads as "Surname, Firstname" — "Austerity, Economic
    // Vulnerability, and Populism; …" inside the Baccini/Sattler title, or
    // "Compensation, Austerity, and Populism; …" inside Foster/Frieden — satisfies
    // refStartPattern AND has a bare year somewhere within 300 chars (here the 2021
    // sits in the trailing SSRN URL), so step 1c FALSE-split the single reference at
    // its title, orphaning "Baccini (2021)" with an empty title and a phantom
    // "Austerity ()" entry. Requiring a parenthetical "(year)" close to the candidate
    // start (the Harvard author→year shape) rejects the title-phrase false positive
    // while every real Harvard opener still qualifies. (regression testing R-0177
    // audit 2026-06-26 — bjps_1 Baccini/Sattler + Foster/Frieden.)
    const isHarvardFamily =
      style !== undefined && ['harvard', 'asa', 'chicago-ad', 'aom'].includes(style);
    const validSplits: number[] = [0]; // always include start of block
    for (const candidatePos of candidates) {
      // A point already taken as the opening after a place of publication.
      if (rejectIf(candidatePos <= validSplits[validSplits.length - 1], 'split:already-split')) continue;
      let pos = candidatePos;
      // A page's running head (the authors' surnames, "Sun, Vazire") left glued between two entries
      // reads as the first author of the next ("Sun, Vazire Wilson, R. E., …", 0.7.96). Two
      // capitalised words with no initial, then a "Surname, I." opening: the entry opens at the
      // second; the head stays as the tail of the entry before.
      // Only after a whole entry: a journal name ("… over the past 30 years. Perceptual and Motor
      // Skills, D. (2019). …", text from two columns run together) reads the same way (0.7.96).
      const head = RUNNING_HEAD_BEFORE_OPENING.exec(block.substring(pos, pos + 120));
      if (head && !ENDS_WITH_DATED_ENTRY.test(block.substring(validSplits[validSplits.length - 1], pos).trim())) {
        countReject('split:running-head-without-whole-entry-before');
      } else if (head) {
        pos += head[0].length;
        countReject('split:running-head-before-opening');
      }
      const chunk = block.substring(pos, pos + 300);
      // A year inside a DOI or URL ("10.5555/abcd.2010.0107") is not the entry's year: with it,
      // "…of London. Series B, Biological sciences, 365, …" read as a new "Surname, Firstname"
      // entry and the locator was cut off as an entry of its own (0.7.92). Nor is a page range in
      // locator position (", 361(1475), 2009–2021.").
      const chunkYearText = chunk
        .replace(/\b10\.\d{4,9}\/\S+|https?:\/\/\S+|\bwww\.\S+/gi, ' ')
        // Only after a number or ')' (", 365, 2009–2021", "(1475), 2009–2021"): a range right after
        // the author's initials is the entry's own year range ("Smith, J., 2019–2020.", d-656198).
        .replace(/([\d)][,:]?)\s*\d+\s*[–-]\s*\d+/g, '$1 ');
      // An organisation opens an entry with its date right after the name ("JASP Team. (2023).",
      // "JASP Team (2023)", "JASP Team. 2023."); the person pattern never matched it (0.7.96).
      // Only where the text before it is already a whole entry: a title that names a dated work
      // ("Comment on Jones (2018).") or a journal before its year ("J Foo. 2019.") is no opening.
      if ((style === 'harvard' ? ORG_ENTRY_OPENER_HARVARD : ORG_ENTRY_OPENER).test(chunk) && !NARRATIVE_PAIR_OPENING.test(chunk)) {
        if (ENDS_WITH_DATED_ENTRY.test(block.substring(validSplits[validSplits.length - 1], pos).trim())) {
          validSplits.push(pos);
          continue;
        }
        // Not an organisation here; a person opening ("Walankiewicz W. 2002.") is still judged below.
        countReject('split:org-opening-without-whole-entry-before');
      }
      // A part of a work ("Volume I.", "Part E.", "Chapter 3.") reads like a surname and an initial
      // but goes on the entry it is in ("… guidance. Volume I. Human health evaluation manual", 0.7.96).
      if (rejectIf(BIBLIOGRAPHIC_PART_OPENING.test(chunk), 'split:part-of-work-opening')) continue;
      // A place of publication is no opening, but the entry after the place and its publisher opens
      // right after them ("… (2nd ed.). Oxford, England: Blackwell. Kovács, Á. M., … (2010).").
      // Reading the place as an opening had put the boundary there by chance; without it an entry
      // whose opening the patterns miss (an accented initial, a two-word surname) stayed merged.
      if (PLACE_OF_PUBLICATION_OPENING.test(chunk)) {
        countReject('split:place-of-publication');
        const after = PLACE_AND_PUBLISHER.exec(chunk);
        const next = after ? block.substring(pos + after[0].length, pos + after[0].length + 200) : '';
        if (after && /\b(?:19|20)\d{2}\b/.test(next) && !PLACE_OF_PUBLICATION_OPENING.test(next)) {
          validSplits.push(pos + after[0].length);
        }
        continue;
      }
      // An undated or forthcoming entry ("Smith, J. (n.d.-a).") is dated too: with only a year
      // accepted here it stayed inside the entry before it (0.7.96 review).
      if ((refStartPattern.test(chunk) || PARTICLE_SURNAME_OPENING.test(chunk)) && (/\b(19|20)\d{2}\b/.test(chunkYearText) || PAREN_UNDATED_OPENING.test(chunk))) {
        if (rejectIf(MONTH_DATE_AFTER_COMMA.test(chunk), 'split:month-date-after-comma')) continue;
        // The bare-year styles print "Name. YEAR." where Harvard prints "Name (YEAR)" (0.7.96).
        if (rejectIf(isHarvardFamily && !/^.{0,60}?\((?:19|20)\d{2}[a-z]?\)/.test(chunk) && !PAREN_UNDATED_OPENING.test(chunk) &&
            !(style !== 'harvard' && /^.{0,60}?\.\s(?:19|20)\d{2}[a-z]?\.\s/.test(chunk)), 'split:harvard-no-year-after-name')) continue;
        validSplits.push(pos);
      } else {
        countReject('split:no-author-and-date');
      }
    }

    // A numbered entry printed after the one before on the same line ("… (doi:10.1093/applin/7.2.167)
    // 24. Özdemir Ç, …") opens at its number, not at its first author: split at the name, the
    // number stayed as the tail of the entry before and the list lost both numbers (0.7.96 corpus
    // comparison). Only the next number of the entry before counts, so a volume ("Science 236.")
    // stays where it is. The entry's own number is no piece of its own either: a split right after
    // "23. " left the number as a piece too short to keep.
    for (let i = 1; i < validSplits.length; i++) {
      if (/^\s*\d{1,4}[.)]\s*$/.test(block.substring(validSplits[i - 1], validSplits[i]))) {
        validSplits.splice(i--, 1);
        countReject('split:list-number-before-opening');
        continue;
      }
      const own = /^\s*(\d{1,4})[.)]\s/.exec(block.substring(validSplits[i - 1], validSplits[i]));
      const before = /\s(\d{1,4})[.)]\s+$/.exec(block.substring(Math.max(validSplits[i - 1], validSplits[i] - 12), validSplits[i]));
      if (own && before && Number(before[1]) === Number(own[1]) + 1) {
        validSplits[i] -= before[0].length - 1;
        countReject('split:list-number-before-opening');
      }
    }
    // The next number opens the next entry even where no opening pattern above read its name ("…
    // 167-185. 24. de Vries C, Rezvani SA. 2010 …", a lower-case particle): the entry before is
    // dated, and a name with initials and a year follow the number.
    for (let i = 0; i < validSplits.length; i++) {
      const start = validSplits[i];
      const seg = block.substring(start, i + 1 < validSplits.length ? validSplits[i + 1] : block.length);
      const own = /^\s*(\d{1,4})[.)]\s/.exec(seg);
      if (!own) continue;
      const next = new RegExp(String.raw`\s${Number(own[1]) + 1}[.)]\s+(?=(?:[a-zà-ÿ]{1,4}\s+){0,2}[A-ZÀ-Ÿ][\wà-ÿā-ž'’-]+(?:,\s+[A-ZÀ-Þ]\.|\s+[A-ZÀ-Þ]{1,3}(?:[,.]|\s+et\s+al\b)))`).exec(seg.slice(own[0].length));
      if (!next) continue;
      const at = start + own[0].length + next.index + 1;
      if (/\b(?:19|20)\d{2}\b/.test(block.substring(start, at)) && /\b(?:19|20)\d{2}\b/.test(block.substring(at, at + 300))) {
        validSplits.splice(i + 1, 0, at);
        countReject('split:list-number-before-opening');
      }
    }
    // In a block that opens with a list number, an entry opens only at a number: a journal read as
    // "Surname, Firstname" before its year ("… counselling. Culture, Health & Sexuality. 2016;18(9)
    // …") cut the entry in two and left its source, pages and DOI apart from its number (0.7.96
    // JATS link test, 73 entries).
    // Only a list whose number stands on its entry's line: numbers printed apart from their entries
    // ("10.⏎⏎11.⏎⏎Wuthrich C, …") say nothing about where the entries open.
    if (/^\s*\d{1,4}[.)][^\S\n]+\p{L}/u.test(block.substring(validSplits[0] ?? 0))) {
      for (let i = 1; i < validSplits.length; i++) {
        // A name with initials and another author or a year ("… Risk Anal. 236. Ozdemir C, Rezvani
        // SA. 2010 …") is an entry whose number was lost, and still opens one.
        if (!/^\s*\d{1,4}[.)]\s/.test(block.substring(validSplits[i], validSplits[i] + 8)) &&
          !VANCOUVER_NAME_OPENING.test(block.substring(validSplits[i], validSplits[i] + 60).trimStart())) {
          validSplits.splice(i--, 1);
          countReject('split:inside-numbered-entry');
        }
      }
    }
    if (validSplits.length >= 2) {
      const parts: string[] = [];
      for (let i = 0; i < validSplits.length; i++) {
        const start = validSplits[i];
        const end = i + 1 < validSplits.length ? validSplits[i + 1] : block.length;
        const part = block.substring(start, end).trim();
        if (part.length > 20) parts.push(part);
      }
      if (parts.length >= 2) return parts;
    }

    return [block];
  });

  // 2. Refine each block by splitting on single newlines followed by author pattern
  // This handles single-spaced references or PDF extractions where paragraphs were lost.
  // For numeric styles (Vancouver, IEEE, Nature, AMA), skip author-pattern refinement
  // since numbered splitting already handles them and author patterns would mis-split
  // multi-line references (e.g., "Computing, Vienna" looks like "Author, Initial").
  const isNumericStyle = style && ['vancouver', 'ieee', 'nature', 'ama'].includes(style);
  const authorYearSplitRegex = getAuthorYearSplitRegex(style);
  const authorOnlySplitRegex = /\n(?=(?:\d+\.\s*|\[\d+\]\.?\s*|•\s*|[-–—]\s*|\*\s*)?[A-ZÀ-Ÿ][\wà-ÿā-ž'\s-]{1,40},?\s*[A-Z]\.?\s*)/g;

  let refinedRefs: string[] = [];

  for (const block of blocks) {
    if (isNumericStyle) {
      // A numbered list whose numbers were printed apart from the entries ("References 1. 2.
      // 3." then the entries, d-3efbb4) leaves unnumbered entries one per line: a short block
      // held two or three of them as one reference. Split an unnumbered block at a line that
      // opens with a Vancouver author list and a year, after a line that ends an entry.
      if (!/^\s*(?:\d{1,3}\.|\[\d+\])/.test(block)) {
        let parts = block.split(UNNUMBERED_NUMERIC_ENTRY).map((p) => p.trim()).filter((p) => p.length > 20)
          .flatMap((p) => p.split(UNNUMBERED_NUMERIC_ENTRY_STRONG).flatMap((x) => x.split(FULL_NAME_LOWERCASE_TITLE_ENTRY)).map((x) => x.trim()).filter((x) => x.length > 20));
        // A large block is also split where the author-year fallback below splits it, as before
        // 0.7.95: an entry whose line ends with no "." ("... NatCen Social Research") was joined
        // to the next one when only this split ran.
        if (parts.length >= 2 && block.length >= 500) {
          parts = parts.flatMap((p) => p.split(authorYearSplitRegex).map((x) => x.trim()).filter((x) => x.length > 20));
        }
        if (parts.length >= 2) {
          refinedRefs.push(...parts);
          continue;
        }
      }
      // For numeric styles, numbered splitting is usually sufficient.
      // But if the block is very large (all refs merged into one), try the
      // style-specific author split regex as a fallback.
      if (block.length < 500) {
        refinedRefs.push(block);
        continue;
      }
      // Large block — try author-based splitting
      const numParts = block.split(authorYearSplitRegex).map(p => p.trim()).filter(p => p.length > 20);
      if (numParts.length >= 2) {
        refinedRefs.push(...numParts);
      } else {
        refinedRefs.push(block);
      }
      continue;
    }

    // Try most specific search first (Author + Year). A person's full name and a title in
    // lowercase after a bare year ("Hadley Wickham. 2016 ggplot2: ...") opens no author-year
    // split, so it stayed in the entry before it in this reader too (d-706a8e).
    let parts = block.split(FULL_NAME_LOWERCASE_TITLE_ENTRY)
      .flatMap((b) => b.split(VANCOUVER_BARE_YEAR_ENTRY))
      .flatMap((b) => b.split(authorYearSplitRegex)).map(p => p.trim()).filter(p => p.length > 20);

    if (parts.length < 2) {
      // If block is large but no author+year found, try author matching
      if (block.length > 300) {
        parts = block.split(authorOnlySplitRegex).map(p => p.trim()).filter(p => p.length > 20);
      } else {
        parts = [block];
      }
    } else {
      // Re-split any remaining large parts that likely contain merged refs.
      // This handles cases where authorYearSplitRegex missed some boundaries
      // (e.g., organization authors, multi-line refs, PMC format differences).
      const reSplit: string[] = [];
      for (const part of parts) {
        if (part.length > 500) {
          const subParts = part.split(authorOnlySplitRegex).map(p => p.trim()).filter(p => p.length > 20);
          if (subParts.length >= 2) {
            reSplit.push(...subParts);
          } else {
            reSplit.push(part);
          }
        } else {
          reSplit.push(part);
        }
      }
      parts = reSplit;
    }

    refinedRefs.push(...parts);
  }

  // Post-split run-on references: a refined block may still hold MULTIPLE complete
  // references concatenated with no separating newline (pdftotext joining entries,
  // including after a DOI with no trailing period). Step 1c skips blocks that are
  // mostly newline-separated, so those survive here. Split on the unambiguous APA
  // author-list-then-parenthetical-year opener. No-op on numeric styles and on
  // already-clean refs; the continuation-merge below repairs any over-split.
  if (!isNumericStyle) {
    refinedRefs = refinedRefs.flatMap(splitConcatenatedApaReferences);
  }
  // Harvard run-on reference lists (no comma after surname, no period after
  // initials) are invisible to the APA splitter and to the comma-anchored
  // step-1c opener, so docpluck's academic paragraph-join leaves them as a few
  // mega-references. Apply the Harvard splitter for Harvard-family author-year
  // styles only — its no-comma/no-period opener would not match a clean APA
  // "Surname, A. (year)." entry, but gating keeps the blast radius minimal.
  // (regression testing 2026-06-12 — bjps_1: 9→~105 refs, refs.f1 0.05→~0.8.)
  if (style && ['harvard', 'asa', 'chicago-ad', 'aom'].includes(style)) {
    refinedRefs = refinedRefs.flatMap(splitConcatenatedHarvardReferences);
  }
  // AOM (Academy of Management) bare-year run-on entries ("Egghe, L. 2006. … .
  // Elsevier. 2016. …") are invisible to BOTH the APA and Harvard splitters,
  // which require a parenthesized "(year)". docpluck leaves 2-3 AOM entries on
  // one line; this bare-year splitter recovers them. AOM-only gating keeps the
  // blast radius at zero for every other style (measured: the multi-entry-line
  // pattern occurs only in AOM fixtures). (regression testing 2026-06-25 —
  // TC-1/TC-2: amp_1 Elsevier 2016/2021 + van Raan 2006.)
  if (style === 'aom') {
    refinedRefs = refinedRefs.flatMap(splitConcatenatedAomReferences);
  }

  // Post-split fragment merging: merge fragments that are clearly continuations
  // (start with an initial like "A. Bail. 2020." or "Scassellati, and ...")
  // back into the previous reference entry.
  // Exempt: organization authors (all-caps 2-5 letters) and fragments with years.
  for (let i = refinedRefs.length - 1; i >= 1; i--) {
    // A phrase that only ever ends an entry, opening the next one: "The Social Science Journal.
    // Advance online publication. Defense Logistics Agency. (2019)." The head is the tail of the
    // entry before; it goes back there (0.7.96 corpus comparison).
    const endHead = refinedRefs[i].trim().match(ENTRY_ENDING_HEAD);
    if (endHead) {
      countReject('split:entry-ending-moved-to-previous');
      refinedRefs[i - 1] = refinedRefs[i - 1] + ' ' + endHead[1];
      refinedRefs[i] = refinedRefs[i].trim().slice(endHead[0].length);
    }
    // A web address cut at a line end ("…/media/All_about_") whose rest opens the next entry
    // ("Risk_for_Prediabetes_T2D_and_Heart_Disease.pdf American Diabetes Association. (2017a).").
    const urlTail = URL_CUT_AT_END.test(refinedRefs[i - 1].trimEnd()) ? refinedRefs[i].trim().match(URL_TAIL_HEAD) : null;
    if (urlTail) {
      countReject('split:url-tail-moved-to-previous');
      refinedRefs[i - 1] = refinedRefs[i - 1].trimEnd() + urlTail[1];
      refinedRefs[i] = refinedRefs[i].trim().slice(urlTail[0].length);
    }
    // An author list cut at a line end after "&", "and", an initial's comma or a name particle
    // ("… Raichle, M. E. & Van" / "Essen, D. C. Trends …"): no entry ends there, so the next line
    // goes on with it. Split there, the leading authors were an undated piece of their own and
    // were dropped (0.7.95, a numbered list printed without its numbers). Only a piece that is
    // all names and initials: a title line ending in "and" ends an entry like any other.
    if (UNFINISHED_AUTHOR_LIST_END.test(refinedRefs[i - 1].trimEnd()) &&
      AUTHOR_LIST_ONLY.test(refinedRefs[i - 1].trim()) && /\p{Lu}\.|\s\p{Lu}{1,3},/u.test(refinedRefs[i - 1])) {
      countReject('split:after-unfinished-author-list');
      refinedRefs[i - 1] = refinedRefs[i - 1].trimEnd() + ' ' + refinedRefs[i].trim();
      refinedRefs.splice(i, 1);
      continue;
    }
    const trimmed = refinedRefs[i].trim();
    // An undated or forthcoming entry ("Smith, J. (n.d.-a). A web page.") carries its date as
    // much as a year does: as a short fragment with no year it was merged into the entry before
    // it (0.7.96 review).
    const dated = /\b(19|20)\d{2}/.test(trimmed) || PAREN_UNDATED_OPENING.test(trimmed);

    // Skip merging if fragment starts with a known org pattern or all-caps abbreviation
    const startsWithOrg = /^[A-Z]{2,6}[\s.,(\[]/.test(trimmed) ||
      /^(?:World|American|National|United|International|European|Centers|Federal|British|Canadian|Australian|Royal|Institute|University|Department|Ministry|Office|Bureau|Agency|Council|Committee|Commission|Board|Foundation|Association|Organization|Society|Academy)/i.test(trimmed);
    if (startsWithOrg && dated) {
      continue; // Looks like a valid short org reference, don't merge
    }

    // Check if fragment starts with a journal/location/publisher name (not a real author)
    // Only treat as continuation if it has NO year (a real ref would have a year)
    const startsWithJournalOrLocation = !dated &&
      /^(?:Psychology|Sociology|Psychiatry|Journal|Review|Quarterly|Bulletin|Archives?|Proceedings|Research|Science|Medicine|Behavior|Behaviour|Cognition|Computing|Management|Organization|Marketing|Finance|Economics|Education|Political|Annual|Social|Public|Health|Human|Clinical|Applied|Experimental|Developmental|Personality|Cognitive|Abnormal|Consulting|General|Community|Organizational|Industrial|Environmental|Cross-Cultural|Comparative|Quantitative|Qualitative|Statistical|Psychological|Methods|Assessment|Measurement|Prevention|Intervention|Treatment|Rehabilitation|Occupational|Demography|Epidemiology|Criminology|New York|London|Cambridge|Oxford|Chicago|Boston|Washington|Philadelphia|Baltimore|Toronto|Melbourne|Berlin|Amsterdam|Vienna|Heidelberg|Springer|Elsevier|Wiley|Routledge|Sage|Taylor|Guilford|Erlbaum|Lawrence|Academic|Palgrave|Macmillan)\b/i.test(trimmed);

    const isContinuation =
      // Starts with just an initial: "A. Bail. 2020."
      /^[A-Z]\.\s/.test(trimmed) ||
      // Starts with "& Author" or "and Author" (continuation of author list)
      /^(?:&|and\b)/i.test(trimmed) ||
      // Starts with "LastName, and" (continuation of author list, not a new reference)
      /^[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+,\s+and\b/.test(trimmed) ||
      // Fragment starts with a journal/location name without a year — merge back (false split)
      startsWithJournalOrLocation ||
      // Very short fragment (< 60 chars) without a year — likely a split artifact
      // Note: no trailing \b — year suffixes like "2020a", "2020b" must still match
      (trimmed.length < 60 && !dated);
    if (isContinuation) {
      countReject('split:fragment-merged-into-previous');
      refinedRefs[i - 1] = refinedRefs[i - 1] + ' ' + trimmed;
      refinedRefs.splice(i, 1);
    }
  }

  refinedRefs = mergeNumberedContinuations(refinedRefs.flatMap(splitGluedNumberedEntries));

  // Final filter to ensure they actually look like references
  return refinedRefs.filter(ref => {
    const trimmed = ref.trim();
    return trimmed.length > 20 && (
      trimmed.match(new RegExp(String.raw`\((\d{4}[a-z]?|${UNDATED}|${IN_PRESS})\)`, 'i')) ||
      trimmed.match(/\b(19|20)\d{2}[a-z]?[;.,)]/i) ||                // Year followed by ; . , or )
      trimmed.match(/doi\.org|https?:\/\//i) ||
      trimmed.match(/^\*?\s*[A-ZÀ-Ÿ][\wà-ÿā-ž'\s-]{1,40},?\s*[A-Z]/i) ||
      trimmed.match(/^\[\d+\]\.?\s*/i) ||                              // Bracketed number: [1] or [1].
      trimmed.match(/^\d+\.\s/i) ||                                    // Numbered: "1. Author..."
      trimmed.match(/^(?:World|American|National|United|International|European|Centers|Federal|British|Canadian|Australian|Royal|Institute|University|Department|Ministry|Office|Bureau|Agency|Council|Committee|Commission|Board|Foundation|Association|Organization|Society|Academy)/i)
    );
  });
}

/**
 * A numbered entry with the NEXT entry glued on with no line break, typically after a DOI
 * ("…doi: 10.5555/journal.pxyz.0000124.10. C. G. Begs, L. M. Elli, Raise standards…"). The two
 * were parsed as one reference: the second entry was lost and the first took its year, and the
 * DOI took the next list number (d-89278d). Splits only at the number that follows the entry's
 * own ("9." → "10."), after a period or bracket, and before an author name.
 */
function splitGluedNumberedEntries(entry: string): string[] {
  const out: string[] = [];
  let cur = entry;
  for (;;) {
    const own = cur.match(/^\s*(\d{1,3})\.\s/);
    if (!own) break;
    const next = Number(own[1]) + 1;
    const glued = new RegExp(
      String.raw`(?<=[.)]\s?)${next}\.\s+(?=(?:[A-ZÀ-Ÿ]\.[\s-]*){1,4}(?:[a-z]{1,4}\s+)?[A-ZÀ-Ÿ][a-zà-ÿā-ž]|[A-ZÀ-Ÿ][A-Za-zà-ÿā-ž'’-]+,?\s+(?:[A-ZÀ-Ÿ]{1,3}[,\s]|[A-ZÀ-Ÿ]\.))`,
    );
    const m = glued.exec(cur);
    if (!m || m.index < 20) break;
    out.push(cur.slice(0, m.index).trim());
    cur = cur.slice(m.index);
  }
  out.push(cur);
  return out;
}

/**
 * A printed list number set before a CONTINUATION of the previous entry, as PDF text can place
 * the number column out of line: "3. Schlegel RJ, … meaning in life. Personal.\n4. Soc. Psychol.
 * Bull. 37, 745–756." The fragment became reference 4 with no author or year, and the real
 * entry 3 lost its journal (d-510120). A numbered piece is merged back when its text does not
 * open with an author and has no year before its DOI/URL.
 */
const ENTRY_AUTHOR_OPENING =
  /^(?:[A-ZÀ-Ÿ][\wÀ-ÿā-ž'’-]+(?:\s+[A-ZÀ-Ÿ][\wÀ-ÿā-ž'’-]+)?\s+[A-Z]{1,3}[,.\s]|[A-ZÀ-Ÿ][\wÀ-ÿā-ž'’-]+(?:\s+[A-ZÀ-Ÿ][\wÀ-ÿā-ž'’-]+)?,\s+[A-Z]|(?:[A-ZÀ-Ÿ]\.[\s-]*){1,4}[A-ZÀ-Ÿa-z][a-zà-ÿ])/;
const HAS_LOCATOR = /\b\d{1,5}\s*(?:\([^)\s]{1,10}\))?\s*[,:]\s*[A-Za-z]{0,3}\d/;
function mergeNumberedContinuations(refs: string[]): string[] {
  const out: string[] = [];
  for (const r of refs) {
    const m = r.match(/^\s*\d{1,3}\.\s+(.+)$/s);
    const body = m?.[1] ?? '';
    const prev = out[out.length - 1] ?? '';
    // ...and only when the fragment carries the locator the previous entry is missing
    if (m && /^\s*\d{1,3}\.\s/.test(prev) &&
        HAS_LOCATOR.test(locatorHead(body, 0, HAS_LOCATOR)) && !HAS_LOCATOR.test(locatorHead(prev, 0, HAS_LOCATOR)) &&
        !/https?:\/\/|doi[:.]|10\.\d{4,9}\//i.test(prev) &&
        !ENTRY_AUTHOR_OPENING.test(body) && !isOrganizationName(body.split(/[.,]/)[0]) &&
        // a year glued to its surname ("Hadfield2010 MCMCglmm ...") is a year too (0.7.96)
        !/(?<!\d)(?:19|20)\d{2}[a-z]?\b/.test(locatorHead(body, 0, HAS_LOCATOR))) {
      out[out.length - 1] = `${prev.trimEnd()} ${body}`;
      continue;
    }
    out.push(r);
  }
  return out;
}

/**
 * Strip common reference prefixes (meta-analysis markers, numbers, etc.)
 * Returns the cleaned reference text for parsing
 */
function stripReferencePrefix(text: string): string {
  let cleaned = text.trim();

  // Apply each pattern until no more changes
  for (const pattern of REFERENCE_PREFIX_PATTERNS) {
    cleaned = cleaned.replace(pattern, '');
  }

  return cleaned.trim();
}

/** Normalize smart/curly quotes to straight quotes */
function normalizeQuotes(text: string): string {
  return text
    .replace(/[\u201C\u201D\u201E\u201F\u2033\u2036]/g, '"')  // double smart quotes → "
    .replace(/[\u2018\u2019\u201A\u201B\u2032\u2035]/g, "'");  // single smart quotes → '
}

/**
 * Parse a single reference entry — dispatches by style
 */
function parseReference(raw: string, style?: CitationStyleType): ParsedReference {
  const listNumber = extractListNumber(raw);
  // Normalize: smart quotes → straight, newlines → spaces (references are single logical lines)
  const cleanedText = normalizeQuotes(stripReferencePrefix(raw.trim())).replace(/\s*\n\s*/g, ' ');

  const ref = parseReferenceByStyle(cleanedText, listNumber, style);
  // A title that ends in "?"/"!" and was cut at the first period took the first word of an
  // abbreviated journal with it ("Should researchers use reporting standards? R" before
  // "R. Soc. Open Sci."). One capitalised word after the mark, ended by a period, is the source.
  const runOn = ref.title.match(/^(.{8,}[?!])\s+[A-Z][A-Za-z]{0,11}$/);
  if (runOn && cleanedText.includes(`${ref.title}.`)) ref.title = runOn[1];
  fillSourceLocator(cleanedText, ref);
  determineType(cleanedText, ref);
  return ref;
}

function parseReferenceByStyle(cleanedText: string, listNumber: number | undefined, style?: CitationStyleType): ParsedReference {
  switch (style) {
    case 'vancouver':
    case 'ama':
      return parseVancouverReference(cleanedText, listNumber);
    case 'ieee':
      // A Science-format entry in a paper detected as IEEE: initials-first authors, no quoted
      // title, "(year)" after the pages. The IEEE reader keeps one author and takes the next
      // author's initial as the title (d-89278d); the Nature/Science reader reads it.
      if (!/["“‘]|''/.test(cleanedText) && /\((?:19|20)\d{2}[a-z]?\)/.test(cleanedText) &&
          /^(?:[A-ZÀ-Ÿ]\.[-–—­]*\s*){1,4}(?:[a-z]{1,4}\s+)?[A-ZÀ-Ÿ][a-zà-ÿā-ž'’-]+(?:,\s+(?:[A-ZÀ-Ÿ]\.|[A-ZÀ-Ÿ][a-z])|,?\s+et\s+al\.)/.test(cleanedText)) {
        return parseNatureReference(cleanedText, listNumber);
      }
      return parseIEEEReference(cleanedText, listNumber);
    case 'nature':
      return parseNatureReference(cleanedText, listNumber);
    case 'aom':
    case 'asa':
    case 'chicago-ad':
      return parseBareYearReference(cleanedText, listNumber, style);
    case 'harvard':
    default:
      return parseAPAReference(cleanedText, listNumber);
  }
}

// ── shared helpers for style-specific parsers ────────────────────────────

function makeEmptyRef(raw: string, listNumber?: number): ParsedReference {
  return {
    raw,
    authors: [],
    authorCount: 0,
    firstAuthorLastName: '',
    firstAuthorLastNameNormalized: '',
    allAuthorLastNames: [],
    allAuthorLastNamesNormalized: [],
    year: '',
    title: '',
    isGroupAuthor: false,
    listNumber,
    type: 'unknown',
  };
}

function fillAuthorFields(ref: ParsedReference): void {
  ref.authorCount = ref.authors.length;
  if (ref.authors.length > 0) {
    ref.firstAuthorLastName = ref.authors[0].lastName;
    ref.firstAuthorLastNameNormalized = ref.authors[0].lastNameNormalized;
    ref.isGroupAuthor = ref.authors[0].isOrganization;
    if (ref.isGroupAuthor) {
      // "Open Science Collaboration. (2015)" keyed its author WITH the period (spot-check audit
      // 2026-10-08). An abbreviation's own period ("Apple Inc.") is kept.
      const g = ref.authors[0];
      // A spaced final period ("R Core Team .", "Microsoft Corporation .") is stripped too.
      if (/(?:[a-z]{3,}\.|\s\.)\s*$/.test(g.lastName) && !/\b(?:Inc|Ltd|Co|Corp|Bros|Assn|Dept|Univ)\.\s*$/.test(g.lastName)) {
        g.lastName = g.lastName.replace(/\s*\.\s*$/, '');
        g.lastNameNormalized = normalizeName(g.lastName);
        ref.firstAuthorLastName = g.lastName;
        ref.firstAuthorLastNameNormalized = g.lastNameNormalized;
      }
      ref.groupName = ref.authors[0].lastName.replace(/\.\s*$/, '');
      ref.groupAbbreviation = getOrganizationAbbreviation(ref.groupName);
    }
  }
  if (ref.authors.length >= 2) {
    ref.secondAuthorLastName = ref.authors[1].lastName;
    ref.secondAuthorLastNameNormalized = ref.authors[1].lastNameNormalized;
  }
  ref.allAuthorLastNames = ref.authors.map(a => a.lastName);
  ref.allAuthorLastNamesNormalized = ref.authors.map(a => a.lastNameNormalized);
}

/** "10.<registrant>/<suffix>", or a short DOI "10/<code>" (resolved by doi.org, as printed). */
const DOI_SHAPE = /^10\.\d{4,9}(?:\.\d+)*\/\S|^10\/[A-Za-z0-9]+$/;

/** A slash printed web-encoded ("10.1177%2F0146…") is a slash. */
function decodeDOISlash(doi: string): string {
  return doi.replace(/%2F/gi, '/');
}

function extractDOIAndURL(text: string, ref: ParsedReference): void {
  // Rejoin DOIs split across line breaks: "doi.org/10.1234/\njournal.2024" → "doi.org/10.1234/journal.2024"
  const textWithJoinedDOIs = text.replace(
    /((?:https?:\/\/)?(?:dx\.)?doi\.org\/[^\s]*)\s*\n\s*([^\s]+)/gi,
    '$1$2'
  ).replace(
    /(doi:\s*[^\s]*)\s*\n\s*([^\s]+)/gi,
    '$1$2'
  )
    // A resolver address broken by a space ("https:// doi.org/", "https://doi. org/") or with the
    // "doi:" label inside it ("doi.org/doi:10.…"), and a "10." prefix broken by a space after the
    // resolver or label ("doi.org/10 .1037/", "doi.org/1 0.1037/"): the DOI was lost.
    .replace(/(https?:\/\/)\s+(?=(?:dx\.)?doi\b)/gi, '$1')
    .replace(/\b((?:dx\.)?doi)\.\s+(org\/)/gi, '$1.$2')
    .replace(/\bdoi:org\//gi, 'doi.org/')
    .replace(/(doi\.org\/)\s*doi:\s*/gi, '$1')
    .replace(/(doi\.org\/)\s+(?=10\.)/gi, '$1')
    .replace(/(doi\.org\/|doi:\s*)1\s?0\s?\.\s?(?=\d{4,9}(?:\/|%2F))/gi, '$110.')
    // OCR and extraction damage after a resolver or label (0.7.94, d-7b0436): the leading "1"
    // lost ("doi:0.1037/a0030719", 21 corpus entries) and the letter O for a zero in the prefix
    // ("doi:1O.1O37//OO22-3514.8O.2.253", 3). Once the prefix shows the O damage, an O among
    // the digits of the suffix is a zero too. All 23 repaired DOIs resolve at doi.org; the
    // suffix left unrepaired does not. A lost "." and "/" ("doi:101111.j.1365-…") is ambiguous
    // and stays unreported.
    .replace(/(doi\.org\/|doi:\s*)0\.(?=\d{4,9}\/)/gi, '$110.')
    .replace(/(doi\.org\/|doi:\s*)(1[0O]\.[\dO]{4,9})(\/[^\s]*)/gi, (whole, lead: string, prefix: string, suffix: string) => {
      if (!/O/.test(prefix)) return whole;
      const fixedSuffix = suffix.replace(/[\dO][\dO.\-/]*/g, (run) => (/\d/.test(run) ? run.replace(/O/g, '0') : run));
      return lead + prefix.replace(/O/g, '0') + fixedSuffix;
    });
  const doiMatch = textWithJoinedDOIs.match(REFERENCE_PATTERNS.doi);
  // "DOI: https://doi.org/10.…" matches the "doi:" label first and kept the address in the DOI.
  let doi = doiMatch ? (doiMatch[1] || doiMatch[2])?.replace(/^(?:https?:\/\/)?(?:dx\.)?doi\.org\//i, '') : undefined;
  if (doi && /^10(?:\.\d{0,9})?$/.test(doi)) {
    // A DOI broken by a space inside its prefix: "doi.org/10. 1080/…", "10.10 37/…",
    // "10.1177 /0146…", "10.1177 %2F1065…" (each gave "10", "10.10" or "10.1177"). The next token
    // continues it when the two together are DOI-shaped.
    const at = textWithJoinedDOIs.indexOf(doi, doiMatch?.index ?? 0);
    const cont = textWithJoinedDOIs.slice(at + doi.length).match(/^\s+([\d/%][^\s]*)/);
    if (cont && DOI_SHAPE.test(decodeDOISlash(doi + cont[1]))) doi = doi + cont[1];
  }
  if (doi) doi = decodeDOISlash(doi);
  // A labelled value that is not a DOI and is not continued below ("doi:.org/10.3389/…",
  // "doi.org/https://…") gives way to the DOI printed after it, found by the search below.
  // Only a "10.…" value can still be continued; ".org/10.3389/….", ending in a full stop, cannot.
  if (doi && !DOI_SHAPE.test(doi.replace(/[.,;)\]]+$/, '')) && !(/^10[./]/.test(doi) && /[/.]$|\(\d{2}\)$/.test(doi))) {
    countReject('doi:labelled-not-doi');
    doi = undefined;
  }
  if (!doi) {
    // A DOI printed bare ("216, 1439–1447. 10.5555/abc.012345"), glued to the journal name
    // ("Hepatology10.5555/hep.01234") or to a PubMed id ("2068–2069.1234567810.5555/…"). Every
    // DOI starts "10.<registrant>/", so no left boundary is needed (d-c7e597, DOI member).
    // A "10.xxxx/" inside a web address that is not doi.org is a path, not a DOI
    // ("https://www.example.org/files/10.5555/report.pdf"; round 3 of the 0.7.92 consult).
    // A resolver or publisher address keeps its DOI: the DOI is the whole path
    // ("https://doi-org.proxy.example.edu/10.5555/abc"), follows a "doi" path part or query
    // ("/doi/full/10.5555/abc", "?doi=10.5555/abc"), or an "id=" query.
    for (const bare of textWithJoinedDOIs.matchAll(/10\.\d{4,9}\/[^\s]+/g)) {
      const token = textWithJoinedDOIs.slice(0, bare.index).split(/\s/).pop() ?? '';
      if (/(?:https?:\/\/|www\.)/i.test(token) && !/doi|^(?:https?:\/\/)?[^/]+\/$|[?&](?:id|doi)=$/i.test(token)) continue;
      doi = bare[0];
      break;
    }
  }
  if (doi && /^10\.\d{4,9}\/$/.test(doi)) {
    // A DOI broken twice, after the registrant and after a word piece: "10.1002/ ejsp. 2420010202"
    // (d-cfe795). The single-token continuation below takes a word only with a digit in it, so it
    // stopped at "ejsp" and the DOI was lost. A lower-case word piece and a numeric piece of four or
    // more characters rejoin; "10.1037/ Language. 2020" (a capitalised word) does not.
    const at = textWithJoinedDOIs.indexOf(doi);
    const two = at >= 0 ? textWithJoinedDOIs.slice(at + doi.length)
      .match(/^\s+([a-z][a-z0-9]{1,15}\.)\s+(\d[0-9A-Za-z.()-]{3,}?)(?=[.,;]?\)?(?:\s|$))/) : null;
    if (two) doi = doi + two[1] + two[2];
  }
  if (doi && /[/.]$/.test(doi)) {
    // A DOI broken by a space at a line wrap: "(doi:10.1177/ 0146167213508791)",
    // "(doi:10.5555/j.abcd. 2017.05.009)". A DOI never ends in "/" or ".", so the next token
    // continues it -- inside the "(doi: …)" parentheses, when the DOI ends in "/", or with a
    // suffix piece after a "." (below).
    const at = textWithJoinedDOIs.indexOf(doi);
    const rest = at >= 0 ? textWithJoinedDOIs.slice(at + doi.length) : '';
    const paren = /\(\s*doi:\s*$/i.test(textWithJoinedDOIs.slice(Math.max(0, at - 8), at));
    // The continuation may hold an Elsevier PII's own parentheses ("10.1016/ S0047-2727(01)00084-6").
    const contRaw = rest.match(/^\s+([A-Za-z0-9][^\s]*?)(?=[.,;]?\)?(?:\s|$))/);
    // An address glued on after the suffix is not part of it ("…/ 0956797610397055http://…").
    const cont = contRaw && contRaw[1].replace(/https?:.*$/i, '') ? [contRaw[0], contRaw[1].replace(/https?:.*$/i, '')] : null;
    // What follows a bare "10.xxxx/" must look like a DOI suffix (a digit, "-" or "."), not a word
    // ("10.1016/ Retrieved from …", "10.1037/ Language"); once part of the suffix is printed
    // ("osf.io/ amsrp", "01377. x") any token continues it, except a publisher page word ("/ full").
    // A short DOI split after "10/" continues with its lower-case code ("10/ gndfkf").
    const suffixStarted = /^10\.\d{4,9}(?:\.\d+)*\/./.test(doi);
    // Never a second DOI or an address, nor run-together names ("vonNeumann,J.&…").
    const foreign = (t: string) => /doi\.org|10\.\d{4,9}\/|,/i.test(t);
    const fits = cont && !/:$/.test(cont[1]) && !foreign(cont[1]) &&
      !/^(?:full|abstract|pdf|epdf|html|summary)$/i.test(cont[1]) &&
      (/^10\/$/.test(doi) ? /^[a-z0-9]{4,}$/.test(cont[1]) : suffixStarted || /[\d.-]/.test(cont[1]));
    // "(doi:10.1515/9781400840908). See …": the closing bracket already ended the DOI.
    const closed = (doi.match(/\)/g)?.length ?? 0) > (doi.match(/\(/g)?.length ?? 0);
    // Outside "(doi: …)", a DOI ending in "." continues only with a suffix piece that starts lower
    // case or with a digit and holds a digit ("10.1098/rstb. 2013.0565", "10.1016/j. jarmac.2019…"),
    // never with the next sentence ("…/abc.12. Journal of …").
    // A complete DOI ending a sentence is not continued by the next DOI's pieces ("…102. 1037/0033-…",
    // "…. org/10.1177/…", "…. dx.doi.org/…") or by text ("…003. 2015.SI:Social…"). The piece after
    // "10.xxxx/" may hold these shapes ("10.1155/ 2011/156869", "10.1093/ acprof:oso/…").
    const dotSplit = doi.endsWith('.') && !!cont && /^[a-z0-9]/.test(cont[1]) && /\d/.test(cont[1]) &&
      !/^org\/|^dx\.|^\d{4,9}\/|:[A-Z][a-z]{2,}/.test(cont[1]) && contRaw?.[1] === cont[1];
    if (cont && fits && !closed && (paren || doi.endsWith('/') || dotSplit)) doi = doi + cont[1];
  }
  if (doi && /\(\d{2}\)$/.test(doi)) {
    // An Elsevier PII DOI broken by a space after its "(YY)": "10.5555/S0000-0000(20) 30183-5"
    // (round 3 of the 0.7.92 consult); the rest is five digits, a hyphen and a check character.
    const at = textWithJoinedDOIs.indexOf(doi);
    const cont = at >= 0 ? textWithJoinedDOIs.slice(at + doi.length).match(/^\s+(\d{5}-[\dX])(?![\dA-Za-z])/) : null;
    if (cont) doi = doi + cont[1];
  }
  if (doi) {
    // Clean trailing punctuation, and cut what PDF and PMC text glue after a DOI: the DOI
    // printed again (".10.1089/…"), a PMC id ("PMC7778908"), or a "(2020)." year.
    // Each cut leaves a DOI that was whole alone (2026-12-22 review): a PMC id is cut only where
    // it is glued after a suffix ("10.1000/PMC1234567" is a suffix that starts "PMC"), a closing
    // bracket only when nothing in the DOI opens it ("10.1000/abc(1)" ends in its own bracket),
    // and a page word only when a suffix stands before it ("10.58079/pdf" is a DOI).
    ref.doi = stripUnopenedClosers(doi
      .replace(/\.(?=10\.\d{4,9}\/).*$/, '')
      .replace(/(?<=\/.+)PMC\d{4,}.*$/, '')
      .replace(/(?<=.)https?:\/\/.*$/i, ''))
      .replace(/(?<=^10\.\d{4,9}(?:\.\d+)*\/.+)\/(?:full|abstract|pdf|epdf|html|summary|bibtex)\/?$/i, '')
      .replace(/(\/.+)\/$/, '$1');
    // Only a DOI-shaped value is a DOI; anything else ("10", "https://", "10.1016/") is not reported.
    if (!DOI_SHAPE.test(ref.doi)) {
      countReject('doi:not-doi-shaped');
      ref.doi = undefined;
    }
  }
  if (!ref.doi) {
    const urlMatch = text.match(REFERENCE_PATTERNS.url);
    if (urlMatch) {
      ref.url = urlMatch[0];
      if (ref.type === 'unknown') ref.type = 'website';
    }
  }
}

function determineType(text: string, ref: ParsedReference): void {
  if (ref.type !== 'unknown') return;
  if (ref.url) { ref.type = 'website'; return; }
  if (ref.volume || ref.issue || ref.pages) { ref.type = 'journal'; return; }
  const lower = text.toLowerCase();
  if (lower.includes('book') || text.match(/\(ed\.\)|eds\./i)) { ref.type = 'book'; return; }
  if (lower.includes('chapter') || text.match(/\bIn:\s*[A-Z]/)) { ref.type = 'chapter'; return; }
  if (text.match(/in\s+[A-Z]/)) { ref.type = 'chapter'; return; }
}

// ── APA / Harvard parser (existing logic) ────────────────────────────────

function parseAPAReference(cleanedText: string, listNumber?: number): ParsedReference {
  const ref = makeEmptyRef(cleanedText, listNumber);

  // Extract year in parens
  let yearMatch = cleanedText.match(REFERENCE_PATTERNS.year);
  // Set when the year is a bare one after the source ("… Journal. 2015; 9 (3)").
  let yearIsBare = false;

  // An "n.d." (no date) marker that comes BEFORE any matched year wins. Undated
  // web sources routinely carry a later real date in an access note — annals_3's
  // "Merriam-Webster. n.d.a. System. Retrieved from … Accessed November 2, 2022."
  // — and taking that 2022 as the publication year also drags the whole entry into
  // the author field (the author/title split is anchored on the year position), so
  // the reference parses with a nonsense author and an empty title. The n.d. marker
  // is the actual date token and sits before the access note.
  // (regression testing 2026-08-04, annals_3.)
  const ndEarly = cleanedText.match(/\bn\.\s?d\.(?:-?([a-z])\.)?/);
  if (ndEarly && ndEarly.index !== undefined &&
      (!yearMatch || yearMatch.index === undefined || ndEarly.index < yearMatch.index)) {
    const synthMatch = [ndEarly[0], ndEarly[1] ? `n.d.${ndEarly[1].toLowerCase()}` : 'n.d.'] as unknown as RegExpMatchArray;
    synthMatch.index = ndEarly.index;
    yearMatch = synthMatch;
  }

  // Validate: ensure matched "year" is actually a year, not an org name or volume number in parens
  if (yearMatch && yearMatch[1]) {
    const yStr = yearMatch[1];
    // Check if it's a non-year string (org name, etc.)
    if (!/^\d{4}/.test(yStr) && !new RegExp(String.raw`^(?:${UNDATED}|${IN_PRESS})`, 'i').test(yStr)) {
      if (!new RegExp(String.raw`^(?:${MONTH_NAMES})`, 'i').test(yStr)) {
        yearMatch = null;
      }
    }
    // Check if numeric year is in valid range (1800-2099) — reject volume/issue numbers like (6336)
    if (yearMatch && /^\d{4}/.test(yStr)) {
      const yearNum = parseInt(yStr.slice(0, 4), 10);
      if (yearNum < 1800 || yearNum > 2099) {
        yearMatch = null;
      }
    }
  }

  // A year range is the entry's date: "(2019–2020).", "(2019-20)", or bare after the initials
  // "Smith, J., 2019–2020." (d-656198). Every such entry was dropped for want of a year. The first
  // year is the key, as the APA in-text reader keys "(Smith, 2019–2020)". A bare range must follow
  // an initial, so a page range in locator position ("365, 2009–2021.") is never taken.
  const yearRange = cleanedText.match(
    /\(((?:18|19|20)\d{2})\s*[–—-]\s*(?:(?:18|19|20)\d{2}|\d{2})([a-z])?\)|(?<=\b[A-Z]\.,?\s+)((?:18|19|20)\d{2})\s*[–—-]\s*(?:(?:18|19|20)\d{2}|\d{2})([a-z])?(?=[.,;:](?:\s|$))/,
  );
  // ... and only when it holds the entry's first year: a bare-year entry with "(1990–2000)" in its
  // title keeps its own year.
  const firstYearAt = cleanedText.search(/\b(?:18|19|20)\d{2}\b/);
  // A range after title words ("… errors in psychology (1985-2013).") is part of a title, not
  // the date of an entry whose authors were cut off (d-31811c): the date follows names only.
  const titleWordsBefore = yearRange?.index !== undefined && /\b[a-z]{4,}\b/.test(cleanedText.slice(0, yearRange.index));
  if (yearRange && yearRange.index !== undefined && yearRange.index <= firstYearAt && !titleWordsBefore &&
      (!yearMatch || yearMatch.index === undefined || yearRange.index < yearMatch.index)) {
    const synthMatch = [yearRange[0], (yearRange[1] ?? yearRange[3]) + (yearRange[2] ?? yearRange[4] ?? '')] as unknown as RegExpMatchArray;
    synthMatch.index = yearRange.index;
    yearMatch = synthMatch;
  }

  if (yearMatch) {
    const { year, suffix } = parseYear(yearMatch[1]);
    ref.year = year;
    ref.yearSuffix = suffix;
  }

  // Bare year fallback for PMC Vancouver-format refs: "Author. Title. Journal. 2021;vol..."
  // Also handles: "Org Name 2024.", "Publisher; City: 2021.", "Title? 2020b.", "[QS200] 2021."
  if (!ref.year) {
    let bareYearMatch = cleanedText.match(/(?:\.\s+|;\s*|\)\s+|:\s+|\?\s+|\]\s+|\s{2,})((?:19|20)\d{2})([a-z])?(?=[;.,:\s]|$)/);
    if (!bareYearMatch) {
      // Broader fallback: year at word boundary followed by punctuation (handles "Report 2022:")
      bareYearMatch = cleanedText.match(/\s((?:19|20)\d{2})([a-z])?(?=[;.,:\s]|$)/);
    }
    if (bareYearMatch) {
      ref.year = bareYearMatch[1];
      ref.yearSuffix = bareYearMatch[2]?.toLowerCase();
      // The author + title extraction below is gated on `yearMatch.index` — the
      // PARENTHESIZED year. When the year was only found via this bare-year fallback
      // (`Diamond, A. M., Jr., 1986. What is a citation worth?` — comma, not paren,
      // before the year), `yearMatch` is null, so author/title extraction is skipped
      // and the title comes out EMPTY. Synthesize a yearMatch positioned so that
      // `index + [0].length` lands immediately AFTER the year token, so `afterYear`
      // (the title section) and `authorSection` resolve correctly.
      // (regression testing cycle 7, amp_1 Diamond 1986 — TC-A.)
      if (!yearMatch && bareYearMatch.index !== undefined) {
        const yearTok = bareYearMatch[1] + (bareYearMatch[2] || '');
        const yearStart = cleanedText.indexOf(yearTok, bareYearMatch.index);
        if (yearStart >= 0) {
          // Minimal synthetic match: only .index (end-of-year anchor via index +
          // [0].length) and [1] (the year) are read downstream.
          const synthMatch = [yearTok, bareYearMatch[1]] as unknown as RegExpMatchArray;
          synthMatch.index = yearStart;
          yearMatch = synthMatch;
          yearIsBare = true;
        }
      }
    } else {
      // Try "in press." or "in press" without parens
      const inPressMatch = cleanedText.match(new RegExp(String.raw`\b(?:${IN_PRESS})`, 'i'));
      if (inPressMatch && inPressMatch.index !== undefined) {
        ref.year = 'in press';
        const lettered = readSpecialYear(inPressMatch[0]);
        if (lettered?.suffix) ref.yearSuffix = lettered.suffix;
        // Same gating fix as the bare-year branch: synthesize a yearMatch anchored
        // at the END of "in press" so the title section is extracted. Without this,
        // `Grand, … in press. A systems-based approach to fostering robust science…`
        // parses with an EMPTY title. (regression testing cycle 7, annals_2 — TC-C.)
        if (!yearMatch) {
          const synthMatch = [inPressMatch[0], 'in press'] as unknown as RegExpMatchArray;
          synthMatch.index = inPressMatch.index;
          yearMatch = synthMatch;
        }
      }
    }
  }

  extractDOIAndURL(cleanedText, ref);

  // Authors: everything before year
  if (yearMatch && yearMatch.index !== undefined) {
    const authorSection = cleanedText.slice(0, yearMatch.index).trim();
    // Acronym-colon org author: "KNAW: Royal Dutch Academy of Arts and Sciences."
    // The author is the ACRONYM ("KNAW") — that is how it is cited in-text
    // ("(KNAW, 2018)") and how the reference key must read to match. Parsing the
    // whole spelled-out name as the surname produces a key nothing matches.
    // (regression testing session 2026-06-07b cycle 5.)
    const acronymOrg = authorSection.match(/^([A-ZÀ-Ÿ]{2,}):\s+[A-ZÀ-Ÿ]/);
    if (acronymOrg) {
      ref.authors = [{
        lastName: acronymOrg[1],
        lastNameNormalized: normalizeName(acronymOrg[1]),
        initials: '',
        isOrganization: true,
      }];
    } else {
      // A bare year comes after the title and the source, so everything before it is no author list:
      // "Gardner B. A review of habit. Health Psychology Review. 2015; 9 (3)" read the whole title as
      // the author's name (0.7.96). A "Surname Initials." list at the start is the author list.
      const lead = yearIsBare ? VANCOUVER_LEAD_AUTHORS.exec(authorSection) : null;
      ref.authors = parseAuthorsFromSection(lead ? lead[1] : authorSection);
    }
  } else if (ref.year) {
    // Bare year fallback: extract authors from before the bare year
    // For "Bello Luiz. 2024. Title." or "McAllum K, Simpson ML. Title. 2021;43:263"
    // Find everything before the year and take the author portion
    const yearIdx = cleanedText.indexOf(ref.year);
    if (yearIdx > 0) {
      // Authors are before the year; look backward for the author-title boundary
      const beforeYear = cleanedText.slice(0, yearIdx).replace(/[.\s;,]+$/, '').trim();
      // Try to find authors at the start: "AuthorSection. Title portion"
      // For Vancouver: "McAllum K, Simpson ML, Unson C. The socialization..."
      // For ASA bare-year: "Bello Luiz" (just a name before the year)
      const authorTitleSplit = beforeYear.match(/^(.+?)\.\s+[A-Z"]/);
      if (authorTitleSplit) {
        ref.authors = parseAuthorsFromSection(authorTitleSplit[1].trim());
      } else {
        // No clear title split — treat entire beforeYear as author section
        ref.authors = parseAuthorsFromSection(beforeYear);
      }
    }
  } else {
    const firstParen = cleanedText.indexOf('(');
    if (firstParen > 0 && firstParen < 500) {
      ref.authors = parseAuthorsFromSection(cleanedText.slice(0, firstParen).trim());
    }
  }

  fillAuthorFields(ref);

  // Journal info
  const journalMatch = locatorMatch(cleanedText, REFERENCE_PATTERNS.journalInfo);
  if (journalMatch) {
    ref.volume = journalMatch[1];
    ref.issue = journalMatch[2];
    ref.pages = journalMatch[3];
    ref.type = 'journal';
    // The source is set by fillSourceLocator from the text between the title and the locator.
    // (This block used to take the first sentence after the year, which is the TITLE: d-cbaf3d.)
  }

  // Title — the first sentence after the year. In APA/Harvard the title runs
  // from just after "(year)." to the first sentence-ending period; the
  // journal / source / publisher follows. `afterYear` usually starts with the
  // orphan ". " left by the year parenthesis (REFERENCE_PATTERNS.year does not
  // capture the trailing period), so leading punctuation/whitespace must be
  // stripped before the title's terminal period is located — otherwise an
  // indexOf-style search returns 0 and the title comes out empty (the
  // no-issue-journal bug). Anchoring on the first sentence-ending period also
  // stops the title before the journal name on with-issue references.
  if (yearMatch && yearMatch.index !== undefined) {
    const afterYear = cleanedText.slice(yearMatch.index + yearMatch[0].length);
    // Strip a leading FULL-DATE remainder before the title is located. APA cites
    // magazines, blog posts, working papers and news with "Author. YEAR, Month D."
    // and the year matcher consumes only "2023", leaving ", January 10. AI
    // marking: …" — so the title terminator lands on the DATE and the title comes
    // out as "January 10." A wrong title is not cosmetic: the title is what
    // reference verification, retraction lookup and DOI resolution match on, so
    // such a reference silently cannot be verified against any source.
    //
    // The date must be REMOVED, not merely skipped past: re-anchoring only the
    // terminator leaves the date inside the title ("January 10. AI marking: …")
    // and, when the real title ends in "?", drags the journal in too
    // ("… essays? Tes Magazine."). Both were caught by a codex cross-model review
    // of the first attempt and reproduced locally before this rewrite.
    //
    // Requires the DAY number: a month-only head ("March.") is left to the
    // single-word branch below, which has a prose guard, because "March." is also
    // a legitimate one-word title ("Author. 2023. March. Journal of Applied
    // Psychology.") and stripping it unconditionally promoted the journal to the
    // title. (regression testing 2026-08-04, amd_1.)
    const titleSection = afterYear
      .replace(/^[.,\s]+/, '')
      .replace(REF_LEADING_FULL_DATE, '');
    // A title can legitimately contain `?` or `!` mid-title (e.g.
    // "Science or protoscience? Ten years later."). Prefer the first `.` as
    // the terminator so the title is not cut at an interior question mark.
    // Only fall back to `?`/`!` when no period exists in the title section
    // (rare; covers titles that genuinely end with `?` or `!`).
    let sentenceEnd = firstTitlePeriod(titleSection);
    if (sentenceEnd < 0) {
      sentenceEnd = titleSection.search(/[?!](?:\s|$)/);
    }
    sentenceEnd = endAtQuestionBeforeSource(titleSection, sentenceEnd);
    // A leading PART-NUMBER / volume prefix that ends in a period — a roman
    // numeral ("VII.") or "Pt. 1.", "No. 3.", "Vol. 2.", "Ch. 4." — ends in
    // exactly the "period + space" the title terminator anchors on, so the title
    // would collapse to just that prefix (Pearson & Filon 1898: "VII. Mathematical
    // contributions…" → "VII."). When the candidate first sentence IS only such a
    // prefix, skip it and re-anchor on the NEXT sentence period so the real title
    // survives. Slicing still starts at 0, so the prefix stays part of the title;
    // a rare false match merely extends the title, never truncates it.
    // (regression testing 2026-06-08.)
    if (sentenceEnd > 0) {
      const head = titleSection.slice(0, sentenceEnd + 1).trim();
      if (/^(?:[IVXLCDM]{1,6}|(?:Pt|Vol|No|Ch|Sec|Bk|Part)\.?\s*\d*)\.$/i.test(head)) {
        const rest = titleSection.slice(sentenceEnd + 1);
        let nextEnd = firstTitlePeriod(rest);
        if (nextEnd < 0) nextEnd = rest.search(/[?!](?:\s|$)/);
        if (nextEnd > 0) sentenceEnd = sentenceEnd + 1 + nextEnd;
      } else if (/^[^\s.]+\.$/.test(head)) {
        // A single-WORD first sentence ("TurkPrime.", "Psychology.", "Retraction.",
        // "Prolific.") is almost never a complete APA title — the real title
        // continues past an abbreviation / product-name / editorial-prefix period
        // ("TurkPrime. Com: A versatile…", "Psychology. Estimating the
        // reproducibility…", "Retraction. Effects of…"). The first-period anchor
        // truncates it to the lone word. Re-anchor to the NEXT sentence period —
        // but ONLY when the continuation up to that period is genuine title PROSE
        // (≥3 lowercase words), so a real one-word title followed by a journal or
        // a Place: Publisher ("Leadership. New York: Harper & Row.",
        // "Forgiveness. Annual Review of Psychology, 56, 1-10.") is NOT extended
        // into the source/publisher. (regression testing 2026-06-25, chen audit.)
        const rest = titleSection.slice(sentenceEnd + 1);
        let nextEnd = firstTitlePeriod(rest);
        if (nextEnd < 0) nextEnd = rest.search(/[?!](?:\s|$)/);
        if (nextEnd > 0) {
          const continuation = rest.slice(0, nextEnd);
          const lowercaseWords = (continuation.match(/\b[a-z][a-zà-ÿ]+\b/g) || []).length;
          if (lowercaseWords >= 3) sentenceEnd = sentenceEnd + 1 + nextEnd;
        }
      }
    }
    const quoted = quotedLeadingTitle(titleSection);
    if (quoted) {
      ref.title = quoted;
    } else if (sentenceEnd > 0) {
      ref.title = titleSection.slice(0, sentenceEnd + 1).trim();
    } else if (titleSection) {
      ref.title = titleSection.trim();
    }
  }

  determineType(cleanedText, ref);
  return ref;
}

// ── Vancouver / AMA parser ───────────────────────────────────────────────

function parseVancouverAuthor(str: string): ParsedReferenceAuthor | null {
  const trimmed = str.trim().replace(/^(?:and|&)\s+/i, '');
  if (!trimmed || trimmed.length < 2) return null;

  if (isOrganizationName(trimmed)) {
    return { lastName: trimmed, lastNameNormalized: normalizeName(trimmed), isOrganization: true };
  }

  // Pattern: "Smith JA" — last name then initials (no comma between them).
  // The lastname allows an optional embedded uppercase letter to handle
  // CamelCase surnames like McKendrick, MacDonald, DeScioli, LeBel.
  // A surname of up to three words before the initials: a particle ("De Ferrari GV", "del Campo
  // AB", "van der Berg J") or a double surname ("Escobar Galvis ML"). The last surname word must
  // contain a lower-case letter, so initials are never read as part of the surname (d-cba02b).
  const m = trimmed.match(/^((?:[A-Za-zÀ-ÿā-ž'’][A-Za-zÀ-ÿā-ž'’-]*\s+){0,2}[A-ZÀ-Ÿ][A-Za-zÀ-ÿā-ž'’-]*[a-zà-ÿā-ž][A-Za-zÀ-ÿā-ž'’-]*)\s+([A-Z]{1,4})$/);
  if (m) {
    return {
      lastName: m[1],
      lastNameNormalized: normalizeName(m[1]),
      initials: m[2].split('').join('. ') + '.',
      isOrganization: false,
    };
  }

  // Fallback: treat as last name only
  return { lastName: trimmed, lastNameNormalized: normalizeName(trimmed), isOrganization: false };
}

function parseVancouverReference(cleanedText: string, listNumber?: number): ParsedReference {
  const ref = makeEmptyRef(cleanedText, listNumber);
  extractDOIAndURL(cleanedText, ref);

  // Vancouver year: appears after journal abbreviation, before semicolon: "J Educ Res. 2020;45(2):123-145"
  // Or: "2020 Jan 15. doi:..."
  // Reject 4-digit numbers outside the plausible-year range (1800-2099) so that
  // IEEE/Vancouver-style volume / issue / article numbers ("no. 2233", "p. 8400")
  // and arXiv suffix digits ("1209.3632") don't masquerade as the publication year.
  const yearCandidates = [...cleanedText.matchAll(/\.\s*((?:19|20)\d{2})([a-z])?(?=[;,.\s]|$)/g)];
  const yearMatch = yearCandidates.find(m => {
    const y = parseInt(m[1], 10);
    return y >= 1800 && y <= 2099;
  });
  if (yearMatch) {
    ref.year = yearMatch[1];
    if (yearMatch[2]) ref.yearSuffix = yearMatch[2].toLowerCase();
  } else {
    // Fallback: any (19|20)\d{2} as a word-bounded plausible year anywhere in the text
    const fallback = cleanedText.match(/\b((?:19|20)\d{2})([a-z])?\b/);
    if (fallback) {
      ref.year = fallback[1];
      if (fallback[2]) ref.yearSuffix = fallback[2].toLowerCase();
    }
  }

  // Vancouver journal info: 2020;45(2):123-145
  const vjm = locatorMatch(cleanedText, /((?:19|20)\d{2})[a-z]?;(\d+)\((\d+)\):([\d–\-]+)/);
  if (vjm) {
    ref.year = vjm[1];
    ref.volume = vjm[2];
    ref.issue = vjm[3];
    ref.pages = vjm[4];
    ref.type = 'journal';
  } else {
    // Simpler: vol(issue):pages without year;
    const sjm = locatorMatch(cleanedText, /(\d+)\((\d+)\):([\d–\-]+)/);
    if (sjm) {
      ref.volume = sjm[1];
      ref.issue = sjm[2];
      ref.pages = sjm[3];
      ref.type = 'journal';
    }
  }

  // Authors: determine author-title boundary
  // Try comma+quote split FIRST (IEEE-format: 'Author A, Author B, "Title," Journal...')
  // Then fall back to period-based split (Vancouver: 'Author A, Author B. Title here...')
  let authorTitleSplit: RegExpMatchArray | null = null;
  let splitType: 'period' | 'quote' = 'period';

  // Royal Society style puts the year between the authors and the title: "Newman GE, Bloom P,
  // Knobe J. 2014 Value judgments and the true self. Personal. Soc. Psychol. Bull. 40, 203–216."
  // The period split below took "Knobe J. 2014 Value judgments … self" as the last author and
  // "Personal" as the title. Used only when every part before the year is a "Surname AB" author.
  // A lone surname the text extraction glued to the year, its initials lost ("Hadfield2010
  // MCMCglmm: ...", d-3efbb4): the surname alone, not "Hadfield2010 MCMCglmm" as the author.
  const gluedYear = cleanedText.match(/^(\p{Lu}\p{Ll}+)((?:19|20)\d{2})([a-z])?\.?\s+(?=[A-Z0-9"“‘'(\[])/u);
  if (gluedYear) {
    const a = parseVancouverAuthor(gluedYear[1]);
    if (a) ref.authors.push(a);
    ref.year = gluedYear[2];
    if (gluedYear[3]) ref.yearSuffix = gluedYear[3];
    const titleSection = cleanedText.slice(gluedYear[0].length);
    let end = firstTitlePeriod(titleSection);
    if (end < 0) end = titleSection.search(/[?!](?:\s|$)/);
    ref.title = (end > 0 ? titleSection.slice(0, end) : titleSection).trim();
    fillAuthorFields(ref);
    determineType(cleanedText, ref);
    return ref;
  }
  // The year may carry a stop ("Walankiewicz W. 2002. Breeding losses ...", 0.7.96): before, the
  // authors then ran on to the year and "Walankiewicz W. 2002" was read as the surname.
  // A title may open in lowercase ("2016 ggplot2: ...", "2016 mRNA levels ..."): before 0.7.95 the
  // authors then ran on into the title and the journal was read as the title (consult 2026-12-06).
  const yearAfterAuthors = cleanedText.match(/^(.+?)\.\s+((?:19|20)\d{2})([a-z])?\.?\s+(?=[A-Z0-9"“‘'(\[]|\p{Ll})/u);
  const lowercaseTitle = !!yearAfterAuthors && /^\p{Ll}/u.test(cleanedText.slice(yearAfterAuthors.index! + yearAfterAuthors[0].length));
  // An organisation as the author, its name then ". YEAR" ("Truven Health Analytics. 2016 Truven
  // health ...", "Agriculture and Agri-Food Canada. 2020 Per capita ..."): two to seven capitalised
  // words of two letters or more with no stop or comma inside, the last no run of initials
  // ("Wickham H" is a person) and no name suffix ("Smith Jr. 2001" is a person, consult 2026-12-06).
  // Before 0.7.95 the first word was read as a surname and the rest as a second author.
  const orgAuthor = yearAfterAuthors?.[1].trim();
  if (orgAuthor && /^\p{Lu}[\p{L}'’-]+(?:\s+(?:(?:and|of|for|the|&)\s+)?\p{Lu}[\p{L}'’-]+){1,6}$/u.test(orgAuthor) &&
      !/\s(?:\p{Lu}{1,4}|Jr|Sr)$/u.test(orgAuthor) || (orgAuthor && SUFFIXED_SURNAME.test(orgAuthor))) {
    const suffixed = SUFFIXED_SURNAME.exec(orgAuthor!);
    // Two or three words before a lowercase title may be a person's full name ("Hadley Wickham.
    // 2016 ggplot2"): kept as written, no organisation, since shape cannot tell the two apart.
    const fullName = lowercaseTitle && /^\S+(?:\s+\S+){1,2}$/.test(orgAuthor!);
    ref.authors.push(suffixed
      ? { lastName: suffixed[1], lastNameNormalized: normalizeName(suffixed[1]), isOrganization: false }
      : { lastName: orgAuthor!, lastNameNormalized: normalizeName(orgAuthor!), isOrganization: !fullName });
    ref.year = yearAfterAuthors![2];
    if (yearAfterAuthors![3]) ref.yearSuffix = yearAfterAuthors![3];
    const titleSection = cleanedText.slice(yearAfterAuthors!.index! + yearAfterAuthors![0].length);
    let end = firstTitlePeriod(titleSection);
    if (end < 0) end = titleSection.search(/[?!](?:\s|$)/);
    ref.title = (end > 0 ? titleSection.slice(0, end) : titleSection).trim();
    fillAuthorFields(ref);
    determineType(cleanedText, ref);
    return ref;
  }
  const VANCOUVER_NAME = /^(?:(?:[A-Za-zÀ-ÿā-ž'’][A-Za-zÀ-ÿā-ž'’-]*\s+){0,2}[A-ZÀ-Ÿ][A-Za-zÀ-ÿā-ž'’-]*[a-zà-ÿā-ž][A-Za-zÀ-ÿā-ž'’-]*\s+[A-Z]{1,4}|et\s+al\.?)$/;
  // "et al" with no comma before it is its own part ("Hou K et al. 2022 ...", d-3efbb4)
  if (yearAfterAuthors && yearAfterAuthors[1].split(/,\s*|\s+and\s+|\s+(?=et\s+al\.?$)/).every(p => VANCOUVER_NAME.test(p.trim()))) {
    for (const part of yearAfterAuthors[1].replace(/,?\s*et\s+al\.?$/i, '').split(/,\s*|\s+and\s+/)) {
      const a = parseVancouverAuthor(part.trim());
      if (a) ref.authors.push(a);
    }
    ref.year = yearAfterAuthors[2];
    if (yearAfterAuthors[3]) ref.yearSuffix = yearAfterAuthors[3];
    const titleSection = cleanedText.slice(yearAfterAuthors.index! + yearAfterAuthors[0].length);
    let end = firstTitlePeriod(titleSection);
    if (end < 0) end = titleSection.search(/[?!](?:\s|$)/);
    ref.title = (end > 0 ? titleSection.slice(0, end) : titleSection).trim();
    fillAuthorFields(ref);
    determineType(cleanedText, ref);
    return ref;
  }

  const quoteSplit = cleanedText.match(/^(.+?),\s*"(.+?)"/);
  if (quoteSplit) {
    authorTitleSplit = quoteSplit;
    splitType = 'quote';
  } else {
    authorTitleSplit = cleanedText.match(/^(.+?)\.\s+([A-Z])/);
  }

  if (authorTitleSplit) {
    const authorSection = splitType === 'quote' ? authorTitleSplit[1] : authorTitleSplit[1];
    // Handle "et al" in Vancouver
    // Also normalize the "and" connector: "X Y and W Z" → "X Y, W Z" so that the
    // comma-split below picks up the second author. Without this, a two-author
    // ref like "Pommereau F and Gaucherel C" parses as a single author whose
    // lastName is the whole string. The Oxford-comma form ", and " collapses to
    // ", " (avoiding an empty author chunk).
    // ...unless the section is one organisation whose name contains "and" (d-d6d94d).
    const orgWithAnd = !authorSection.includes(',') && isOrganizationName(authorSection);
    const etAlRemoved = orgWithAnd ? authorSection : authorSection
      .replace(/,?\s*et\s+al\.?$/i, '')
      .replace(/,?\s+and\s+/gi, ', ');
    const authorParts = orgWithAnd ? [etAlRemoved] : etAlRemoved.split(/,\s*/);
    for (const part of authorParts) {
      const a = parseVancouverAuthor(part.trim());
      if (a) ref.authors.push(a);
    }

    if (splitType === 'quote') {
      ref.title = authorTitleSplit[2];
    }
  }

  fillAuthorFields(ref);

  // Title: between first period and journal abbreviation/year
  if (authorTitleSplit && splitType === 'period') {
    const afterAuthors = cleanedText.slice(authorTitleSplit.index! + authorTitleSplit[1].length + 2);
    // Title ends at next period followed by abbreviated journal or year
    const titleEnd = afterAuthors.search(/\.\s+(?:[A-Z][a-z]*\s*\.?\s*(?:19|20)\d{2}|[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\.?\s*(?:19|20)\d{2})/);
    // A title that ends in '?' or '!' ends there when a journal name and the year follow
    // ("Does memory shape choice? J Test Methods. 2014;"). The period search above ran on into the
    // journal (d-27831a). The journal is a run of capitalised words (single letters, abbreviation
    // periods and a few lowercase joiners allowed) ending in a period before the year.
    const markEnd = afterAuthors.search(
      /[?!](?=\s+[A-Z][A-Za-z-]*\.?(?:\s+(?:of|and|the|in|for|on|&|[A-Z][A-Za-z-]*\.?)){0,10}\.?\s+(?:19|20)\d{2}\b)/,
    );
    if (markEnd > 0 && (titleEnd < 0 || markEnd < titleEnd)) {
      ref.title = afterAuthors.slice(0, markEnd + 1).trim();
    } else if (titleEnd > 0) {
      ref.title = afterAuthors.slice(0, titleEnd).trim();
    } else {
      // Fallback: take everything until next period
      const dotPos = afterAuthors.indexOf('.');
      if (dotPos > 0) {
        ref.title = afterAuthors.slice(0, dotPos).trim();
      }
    }
  }

  determineType(cleanedText, ref);
  return ref;
}

// ── IEEE parser ──────────────────────────────────────────────────────────

function parseIEEEReference(cleanedText: string, listNumber?: number): ParsedReference {
  const ref = makeEmptyRef(cleanedText, listNumber);
  extractDOIAndURL(cleanedText, ref);

  // IEEE: [1] J. A. Smith..., "Title," Journal, vol. 45, no. 2, pp. 123-145, 2020. doi: ...
  // Year is near the end, often before doi/URL or at end of string
  // Try: year followed by period (possibly then doi) at end
  const yearEnd = cleanedText.match(/\b((?:19|20)\d{2})\.\s*(?:doi:|$)/i);
  if (yearEnd) {
    ref.year = yearEnd[1];
  } else {
    // Fallback: last 4-digit year in the string
    const allYears = [...cleanedText.matchAll(/\b((?:19|20)\d{2})\b/g)];
    if (allYears.length > 0) ref.year = allYears[allYears.length - 1][1];
  }

  // IEEE vol/no/pp
  const volM = locatorMatch(cleanedText, /vol\.\s*(\d+)/i);
  const noM = locatorMatch(cleanedText, /no\.\s*(\d+)/i);
  const ppM = locatorMatch(cleanedText, /pp\.\s*([\d–\-]+)/i) || cleanedText.match(/\bArt(?:icle)?\.?\s*no\.\s*([A-Za-z]?\d+)/i);
  if (volM) ref.volume = volM[1];
  if (noM && !/\bArt(?:icle)?\.?\s*$/i.test(cleanedText.slice(0, noM.index))) ref.issue = noM[1];
  if (ppM) ref.pages = ppM[1];
  if (ref.volume || ref.pages) ref.type = 'journal';

  // Authors: everything before first quoted title. IEEE's curly double quotes reach us as `"`,
  // `“”`, `‘‘’’`, or (docpluck's text layer) two straight single quotes `''`. Matching `"`
  // alone sent every `''` entry to the no-quoted-title branch below, which loses a single author
  // ("J. Chodak, ''Spike...") outright: 6 of 36 references in ieee_access_2
  // (tests/ieeeDoubledQuoteTitle.test.ts).
  // Each opener is closed only by its OWN closer, so an inner straight quote (`“The 5" display”`)
  // does not end a curly-quoted title (cross-model review 2026-10-09).
  const titleQuote = cleanedText.match(/^(.+?),\s*(?:"(.+?)"|''(.+?)''|“(.+?)”|‘‘(.+?)’’)/);
  if (titleQuote) {
    // IEEE sets the list comma inside the closing quote (`"Title,"`); it is not the title's.
    ref.title = (titleQuote[2] ?? titleQuote[3] ?? titleQuote[4] ?? titleQuote[5] ?? '').trim().replace(/\s*[,;]\s*$/, '');
    const authorSection = titleQuote[1].trim();
    // IEEE authors: "A. Nordstrom, P. Nordstrom" or "J. Smith and B. Jones"
    // First handle "et al." — strip it and mark count
    const cleanAuthors = authorSection.replace(/\s*et\s+al\.?\s*$/i, '');
    // Split on " and " first, then split each segment by comma+initial
    const andParts = cleanAuthors.split(/,?\s+and\s+/i);
    for (const andPart of andParts) {
      // Split comma-separated authors: "A. Smith, B. Jones" (IEEE) or "Smith JA, Jones BC" (Vancouver)
      const subParts = andPart.split(/,\s+(?=[A-ZÀ-Ÿ]\.?\s*[A-Za-z])/);
      for (const sp of subParts) {
        const trimmed = sp.trim().replace(/,\s*$/, '');
        if (!trimmed) continue;
        // "J. Smith, Jr." -- the suffix belongs to the author before it, it is not an author
        if (/^(?:Jr|Sr|II|III|IV)\.?$/.test(trimmed)) {
          const prev = ref.authors[ref.authors.length - 1];
          if (prev) prev.suffix = trimmed;
          continue;
        }
        // Try: "J. A. Smith" — initials then last name (IEEE)
        // Up to two lowercase particles may lead the surname ("H. L. J. van der Maas", "J. de la
        // Cruz"); without them the name fell through and kept its initials as the surname.
        const ieeeM = trimmed.match(/^((?:[A-ZÀ-Ÿ]\.[-–—\u00AD]*\s*)+)\s*((?:(?:van|von|de|del|der|den|di|du|da|dos|das|la|le|ter|ten)\s+){0,2}[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+(?:[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+)?(?:\s+[a-z]+\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+)?)$/);
        if (ieeeM) {
          ref.authors.push({
            lastName: ieeeM[2],
            lastNameNormalized: normalizeName(ieeeM[2]),
            initials: ieeeM[1].trim(),
            isOrganization: false,
          });
        } else if (isOrganizationName(trimmed)) {
          ref.authors.push({
            lastName: trimmed,
            lastNameNormalized: normalizeName(trimmed),
            initials: '',
            isOrganization: true,
          });
        } else {
          // Fallback handles Vancouver "LastName Initials" format
          const a = parseAuthor(trimmed);
          if (a) ref.authors.push(a);
        }
      }
    }
  } else {
    // No quoted title — IEEE book/report format:
    // "I. Goodfellow, Y. Bengio, and A. Courville, Deep Learning. City: Publisher, Year."
    // Find the author-title boundary by looking for "and <Author>," followed by a title word
    const andAuthorBoundary = cleanedText.match(
      /\band\s+(?:[A-Z]\.\s*)+[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+(?:\s+[a-z]+\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+)?,\s*/
    );
    if (andAuthorBoundary) {
      const authorEnd = andAuthorBoundary.index! + andAuthorBoundary[0].length;
      const authorSection = cleanedText.slice(0, authorEnd).replace(/,\s*$/, '').trim();
      const authorParts = authorSection.split(/\s+and\s+/i);
      for (const part of authorParts) {
        // Split comma-separated authors within each "and"-segment
        const subParts = part.split(/,\s+(?=[A-Z]\.)/);
        for (const sp of subParts) {
          const trimmed = sp.trim().replace(/,\s*$/, '');
          if (!trimmed) continue;
          const ieeeM = trimmed.match(/^((?:[A-Z]\.\s*)+)([A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+(?:\s+[a-z]+\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+)?)$/);
          if (ieeeM) {
            ref.authors.push({
              lastName: ieeeM[2],
              lastNameNormalized: normalizeName(ieeeM[2]),
              initials: ieeeM[1].trim(),
              isOrganization: false,
            });
          } else {
            const a = parseAuthor(trimmed);
            if (a) ref.authors.push(a);
          }
        }
      }
      // Title: everything after author section up to first period
      const titleSection = cleanedText.slice(authorEnd).trim();
      const dotPos = titleSection.indexOf('.');
      if (dotPos > 0) ref.title = titleSection.slice(0, dotPos).trim();
      else ref.title = titleSection.trim();
    } else {
      // Fallback for single-author IEEE books/reports (no "and", no quoted title):
      // "H. L. Van Trees, Optimum Array Processing. City: Publisher, Year."
      // Try to match: initials + last name, followed by comma and title word
      const singleAuthorMatch = cleanedText.match(
        /^((?:[A-Z]\.\s*)+[A-ZÀ-Ÿ][\w\s'-]+?),\s+([A-Z])/
      );
      if (singleAuthorMatch) {
        const authorStr = singleAuthorMatch[1].trim();
        const ieeeM = authorStr.match(/^((?:[A-Z]\.\s*)+)([A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+(?:\s+[a-z]+\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+)?(?:\s+[A-Z][a-z]+)?)$/);
        if (ieeeM) {
          ref.authors.push({
            lastName: ieeeM[2].trim(),
            lastNameNormalized: normalizeName(ieeeM[2].trim()),
            initials: ieeeM[1].trim(),
            isOrganization: false,
          });
        } else {
          const a = parseAuthor(authorStr);
          if (a) ref.authors.push(a);
        }
        // Title: from after the comma to the next period
        const titleStart = singleAuthorMatch.index! + singleAuthorMatch[1].length + 2;
        const titleSection = cleanedText.slice(titleStart).trim();
        const dotPos = titleSection.indexOf('.');
        if (dotPos > 0) ref.title = titleSection.slice(0, dotPos).trim();
        else ref.title = titleSection.trim();
      }
    }
  }

  fillAuthorFields(ref);
  determineType(cleanedText, ref);
  return ref;
}

// ── Nature parser ────────────────────────────────────────────────────────

function parseNatureReference(cleanedText: string, listNumber?: number): ParsedReference {
  const ref = makeEmptyRef(cleanedText, listNumber);
  extractDOIAndURL(cleanedText, ref);

  // Nature: year at end in parentheses: "...pages (2020)." or "(Publisher, 2020)."
  const yearEnd = cleanedText.match(/\((\d{4}[a-z]?)\)\.\s*$/) ||
    cleanedText.match(/,\s*(\d{4}[a-z]?)\)\.\s*$/) ||  // "(Publisher, 2020)." book format
    // A page footer glued after the entry ("… 436–444 (2017). Page 12 of 20") hides the closing
    // year from the end-anchored forms, and the fallback took a year from the title (d-727910):
    // the "(year)." right after the pages is the entry's year.
    cleanedText.match(/[\dA-Za-z][,:]?\s*(?:[\d–—-]+)\s*\(((?:18|19|20)\d{2}[a-z]?)\)\.(?=\s|$)/);
  if (yearEnd) {
    const { year, suffix } = parseYear(yearEnd[1]);
    ref.year = year;
    ref.yearSuffix = suffix;
  } else {
    // Fallback
    const fallback = cleanedText.match(/\b((?:19|20)\d{2})\b/);
    if (fallback) ref.year = fallback[1];
  }

  // Nature journal info: "Journal Vol, Pages (Year)."
  const natJm = locatorMatch(cleanedText, /(\d+),\s*([\d–\-]+)\s*\(\d{4}\)/);
  if (natJm) {
    ref.volume = natJm[1];
    ref.pages = natJm[2];
    ref.type = 'journal';
  }

  // Check if authors use initials-first format (PNAS/Science):
  // "J. M. Wicherts et al., Title..." or "A. Gelman, E. Loken, Title..."
  // Also handles name particles: "S. van Erp" (lowercase particle before last name)
  const initialsFirst = /^(?:[A-ZÀ-Ÿ]\.[-–—\u00AD]*\s*){1,4}(?:[A-ZÀ-Ÿ][a-zà-ÿā-ž]|[a-z]{2,}\s+[A-ZÀ-Ÿ])/.test(cleanedText);

  let authorEndPos = -1;

  if (initialsFirst) {
    // PNAS/initials-first author parsing
    const etAlMatch = cleanedText.match(/et\s+al\.\s*,\s*/);
    if (etAlMatch) {
      // "J. M. Wicherts et al., Title..."
      const authorSection = cleanedText.slice(0, etAlMatch.index!).trim();
      parseInitialsFirstAuthors(authorSection, ref);
      authorEndPos = etAlMatch.index! + etAlMatch[0].length;
    } else {
      // Scan comma-separated segments: each author starts with "I." (initial + period)
      // Title starts when the next segment does NOT begin with an initial.
      let pos = 0;
      let boundary = -1;
      while (pos < cleanedText.length) {
        const commaPos = cleanedText.indexOf(',', pos);
        if (commaPos === -1) break;
        const afterComma = cleanedText.slice(commaPos + 1).trimStart();
        // Next segment starts with an initial, or is a name suffix ("A. Smith, Jr., B. Jones") →
        // still in authors
        if (/^[A-ZÀ-Ÿ]\./.test(afterComma) || /^(?:Jr|Sr|II|III|IV)\.?,/.test(afterComma)) {
          pos = commaPos + 1;
        } else {
          // Next segment is the title
          boundary = commaPos;
          break;
        }
      }
      if (boundary > 0) {
        const authorSection = cleanedText.slice(0, boundary).trim();
        parseInitialsFirstAuthors(authorSection, ref);
        authorEndPos = boundary + 2; // skip ", "
      }
    }

    // Title extraction for initials-first: first period in the title section
    if (authorEndPos > 0) {
      const afterAuthors = cleanedText.slice(authorEndPos).trim();
      // the first period that can end a title ("Scientific utopia: II. Restructuring…" goes on)
      const titlePeriod = firstTitlePeriod(afterAuthors);
      const dotPos = titlePeriod > 0 ? titlePeriod : afterAuthors.indexOf('.');
      if (dotPos > 0) {
        ref.title = afterAuthors.slice(0, dotPos).trim();
      }
    }
  } else {
    // Standard Nature: "Smith, J. A. & Jones, B. C. Title..." or
    // "Smith, J. A. et al. Title...". The author list ends either at an explicit
    // "et al." (the unambiguous anchor — ~80% of Nature refs) or at the period
    // after the last author. The period heuristic alone mis-fires when the TITLE
    // begins with an acronym / hyphenated-caps token (COVID-19, SARS-CoV-2,
    // IL-12, N-methyl-d-aspartate) or a ligature word (inﬂammatory): those are
    // not [A-Z][a-z]{2,} words, so the search skipped the real boundary and
    // latched onto a later ". Journal" period — emitting the JOURNAL as the title
    // (nat_comms refs #11/16/22/33/45/57 parsed "Brain"/"Sci"/"Proc"/"Exp"). The
    // et-al anchor and a broadened title-word class fix both.
    let titleStartPos = -1;
    const etAlNature = cleanedText.match(/\bet\s+al\.\s+/);
    if (etAlNature && etAlNature.index !== undefined && etAlNature.index > 0) {
      ref.authors = parseAuthorsFromSection(cleanedText.slice(0, etAlNature.index).trim());
      titleStartPos = etAlNature.index + etAlNature[0].length;
    } else {
      // Period after the last author, where the title begins. Title-word
      // alternatives: an article; an ALLCAPS-word + space; a normal Capitalized
      // word (now ligature-tolerant via the ﬁ/ﬂ class); OR an acronym /
      // hyphenated-caps compound (COVID-19, IL-12, N-methyl). The last requires
      // an internal hyphen, which distinguishes it from a bare author initial
      // ("A.") so the boundary is never placed mid-author-list.
      const authorEnd = cleanedText.search(
        /\.\s+(?:(?:An?|The|In|On|To)\s+)?(?:(?:[A-Z]{2,}\s+)?[A-Za-z][a-zﬁﬂﬀﬃﬄ]{2,}|[A-Z][A-Za-z]*[-–][A-Za-z0-9])/
      );
      if (authorEnd > 0) {
        ref.authors = parseAuthorsFromSection(cleanedText.slice(0, authorEnd).trim());
        titleStartPos = authorEnd + 2;
      }
    }

    // Fallback for organization authors (e.g., "R Core Team, R: A Language...")
    // No period-delimited author end; try comma as boundary if first segment looks like an org
    if (ref.authors.length === 0) {
      const firstComma = cleanedText.indexOf(',');
      if (firstComma > 0) {
        const candidate = cleanedText.slice(0, firstComma).trim();
        if (isOrganizationName(candidate) || /^[A-Z][\w\s]+$/.test(candidate)) {
          ref.authors.push({
            lastName: candidate,
            lastNameNormalized: normalizeName(candidate),
            initials: '',
            isOrganization: true,
          });
          if (titleStartPos < 0) titleStartPos = firstComma + 2;
        }
      }
    }

    // Title: between the author boundary and the journal.
    if (titleStartPos > 0) {
      const afterAuthors = cleanedText.slice(titleStartPos);
      // The journal runs from the title's period to the volume and may be several abbreviated
      // words ("J. Things 12", "Proc. Natl Acad. Sci. USA 117"); matching only its LAST word left
      // the others in the title ("A study of things. J") and gave the source "Things" (0.7.92
      // per-style matrix, tests/locatorConsult0792.test.ts).
      // The number after the journal must be the locator ("580, 12–15"): a capitalised phrase and a
      // number inside the title ("Results in Group B 3 months") is not the journal (round-4 review).
      const JOURNAL_WORDS = String.raw`\.\s+(?:(?:[A-Z][A-Za-z]*\.?|of|and|the|in|for|&)\s+){0,7}?[A-Z][A-Za-z]*\.?\s+`;
      let titleEnd = afterAuthors.search(new RegExp(String.raw`${JOURNAL_WORDS}\d+[A-Za-z]?,\s*[A-Za-z]{0,6}\d|\.\s+(?:Preprint|arXiv)`));
      if (titleEnd <= 0) titleEnd = afterAuthors.search(new RegExp(String.raw`${JOURNAL_WORDS}\d`));
      if (titleEnd > 0) {
        ref.title = afterAuthors.slice(0, titleEnd).trim();
      } else {
        const dotPos = afterAuthors.indexOf('.');
        if (dotPos > 0) ref.title = afterAuthors.slice(0, dotPos).trim();
      }
    }
  }

  fillAuthorFields(ref);
  determineType(cleanedText, ref);
  return ref;
}

/**
 * Parse initials-first authors (PNAS/Science format): "J. M. Wicherts", "S. van Erp", "E.-J. Wagenmakers"
 */
function parseInitialsFirstAuthors(authorSection: string, ref: ParsedReference): void {
  // "T. Errington, et al., Title" leaves "T. Errington," before "et al." (d-89278d)
  // "A. Smith and B. Jones" / "A. Smith & B. Jones" name two authors, as a comma does
  const parts = authorSection.replace(/[\s,;]+$/, '').split(/,\s+|\s+(?:and|&)\s+(?=[A-ZÀ-Ÿ]\.)/);
  for (let part of parts) {
    part = part.trim();
    if (!part) continue;
    // "J. Smith, Jr." -- the suffix belongs to the author before it, it is not an author
    if (/^(?:Jr|Sr|II|III|IV)\.?$/.test(part)) {
      const prev = ref.authors[ref.authors.length - 1];
      if (prev) prev.suffix = part;
      continue;
    }
    // Handle "and I. LastName"
    if (/^\s*and\s+/i.test(part)) {
      part = part.replace(/^\s*and\s+/i, '').trim();
    }
    // Match initials-first: "J. M. LastName" or "E.-J. LastName" or "S. van Erp"
    // Initials: one or more [A-Z]. possibly with hyphens (e.g., E.-J. or E.-­J.)
    const ieeeM = part.match(/^((?:[A-ZÀ-Ÿ]\.[-–—\u00AD]*\s*)+)\s*(.+)$/);
    if (ieeeM) {
      ref.authors.push({
        lastName: ieeeM[2].trim(),
        lastNameNormalized: normalizeName(ieeeM[2].trim()),
        initials: ieeeM[1].trim(),
        isOrganization: false,
      });
    } else if (isOrganizationName(part)) {
      ref.authors.push({
        lastName: part,
        lastNameNormalized: normalizeName(part),
        initials: '',
        isOrganization: true,
      });
    } else {
      const a = parseAuthor(part);
      if (a) ref.authors.push(a);
    }
  }
}

// ── Full-name author parser for ASA/Chicago ────────────────────────────────

/**
 * Parse authors from ASA/Chicago format with full first names.
 * Format: "LastName, FirstName [Middle], FirstName [Middle] LastName[, and FirstName LastName]"
 * First author: LastName, FirstName
 * Subsequent authors: FirstName LastName (no comma between first/last)
 */
function parseFullNameAuthors(authorSection: string): ParsedReferenceAuthor[] {
  // Strip editor markers before parsing
  let cleaned = authorSection.replace(/,?\s*\beds?s?\.?\s*$/i, '').trim();
  let mainPart = cleaned;
  let lastAuthorStr: string | null = null;

  // Split off last author (after "and")
  const andMatch = cleaned.match(/^(.+)\band\b\s*(.+)$/);
  if (andMatch) {
    mainPart = andMatch[1].replace(/,\s*$/, '').trim();
    lastAuthorStr = andMatch[2].replace(/\.\s*$/, '').trim();
  }

  const authors: ParsedReferenceAuthor[] = [];

  // Parse first author: "LastName, FirstName [Middle.]"
  const firstCommaIdx = mainPart.indexOf(',');
  if (firstCommaIdx > 0) {
    const firstLastName = mainPart.slice(0, firstCommaIdx).trim();
    const afterComma = mainPart.slice(firstCommaIdx + 1).trim();

    // Split remaining by comma to find additional authors
    // First part is always the first name of the first author
    // Subsequent parts are "FirstName [Middle] LastName" format
    const parts = afterComma.split(/,\s*/);
    const firstName = parts[0].trim();

    authors.push({
      lastName: firstLastName,
      lastNameNormalized: normalizeName(firstLastName),
      firstName,
      isOrganization: false,
    });

    // Additional authors: "FirstName [Middle.] LastName"
    for (let i = 1; i < parts.length; i++) {
      const part = parts[i].trim();
      if (!part) continue;
      const words = part.split(/\s+/);
      if (words.length >= 2) {
        const lastName = words[words.length - 1];
        const fn = words.slice(0, -1).join(' ');
        authors.push({
          lastName,
          lastNameNormalized: normalizeName(lastName),
          firstName: fn,
          isOrganization: false,
        });
      }
    }
  } else {
    // No comma — single word author or organization
    authors.push({
      lastName: mainPart.trim(),
      lastNameNormalized: normalizeName(mainPart.trim()),
      isOrganization: isOrganizationName(mainPart.trim()),
    });
  }

  // Last author (after "and"): "FirstName [Middle.] LastName" (natural order)
  // OR "LastName, FirstName" (inverted order, e.g., "Gallin-Parisi, Alexandra")
  if (lastAuthorStr) {
    // Check if last author is in inverted "LastName, FirstName" format
    // Handles hyphenated names like "Gallin-Parisi, Alexandra"
    const invertedMatch = lastAuthorStr.match(/^([A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+(?:-[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+)*(?:\s+[a-z]+\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+)*),\s+(.+)$/);
    if (invertedMatch) {
      // Inverted format: "Gallin-Parisi, Alexandra"
      authors.push({
        lastName: invertedMatch[1],
        lastNameNormalized: normalizeName(invertedMatch[1]),
        firstName: invertedMatch[2].replace(/\.\s*$/, '').trim(),
        isOrganization: false,
      });
    } else {
      const words = lastAuthorStr.split(/\s+/);
      if (words.length >= 2) {
        const lastName = words[words.length - 1];
        const fn = words.slice(0, -1).join(' ');
        authors.push({
          lastName,
          lastNameNormalized: normalizeName(lastName),
          firstName: fn,
          isOrganization: false,
        });
      } else if (words.length === 1) {
        authors.push({
          lastName: words[0],
          lastNameNormalized: normalizeName(words[0]),
          isOrganization: isOrganizationName(words[0]),
        });
      }
    }
  }

  return authors;
}

// ── No-comma full-name author parser (PMC ASA format) ────────────────────

/**
 * Parse authors from ASA/PMC format with NO comma between last and first name.
 * First author: "LastName FirstName [Middle]" (inverted, no comma)
 * Subsequent authors: "FirstName [Middle] LastName" (natural order, comma-separated)
 * Last author preceded by "and": "and FirstName LastName"
 *
 * Examples:
 *   "Allard Brian"
 *   "Anderson Kaitlin P., Egalite Anna J., and Mills Jonathan N."
 *   "Children's Defense Fund"
 */
function parseNoCommaFullNameAuthors(authorSection: string): ParsedReferenceAuthor[] {
  let cleaned = authorSection.replace(/,?\s*\beds?s?\.?\s*$/i, '').trim();
  // Remove trailing period
  cleaned = cleaned.replace(/\.\s*$/, '').trim();

  let mainPart = cleaned;
  let lastAuthorStr: string | null = null;

  // Split off last author (after ", and" or " and ")
  const andMatch = cleaned.match(/^(.+?),?\s+\band\b\s+(.+)$/);
  if (andMatch) {
    mainPart = andMatch[1].replace(/,\s*$/, '').trim();
    lastAuthorStr = andMatch[2].replace(/\.\s*$/, '').trim();
  }

  const authors: ParsedReferenceAuthor[] = [];

  // Split by comma to find authors
  const parts = mainPart.split(/,\s*/);

  // First author: "LastName FirstName [Middle]" — inverted order, no comma
  if (parts[0]) {
    const firstPart = parts[0].trim();
    const words = firstPart.split(/\s+/);
    if (words.length >= 2) {
      // First word is last name, rest is first name
      const lastName = words[0];
      const firstName = words.slice(1).join(' ');
      authors.push({
        lastName,
        lastNameNormalized: normalizeName(lastName),
        firstName,
        isOrganization: false,
      });
    } else if (words.length === 1) {
      authors.push({
        lastName: words[0],
        lastNameNormalized: normalizeName(words[0]),
        isOrganization: isOrganizationName(words[0]),
      });
    }
  }

  // Subsequent authors: "FirstName [Middle] LastName" — natural order
  for (let i = 1; i < parts.length; i++) {
    const part = parts[i].trim();
    if (!part) continue;
    const words = part.split(/\s+/);
    if (words.length >= 2) {
      const lastName = words[words.length - 1];
      const fn = words.slice(0, -1).join(' ');
      authors.push({
        lastName,
        lastNameNormalized: normalizeName(lastName),
        firstName: fn,
        isOrganization: false,
      });
    } else if (words.length === 1) {
      authors.push({
        lastName: words[0],
        lastNameNormalized: normalizeName(words[0]),
        isOrganization: isOrganizationName(words[0]),
      });
    }
  }

  // Last author (after "and"): "FirstName [Middle] LastName" — natural order
  if (lastAuthorStr) {
    const words = lastAuthorStr.split(/\s+/);
    if (words.length >= 2) {
      const lastName = words[words.length - 1];
      const fn = words.slice(0, -1).join(' ');
      authors.push({
        lastName,
        lastNameNormalized: normalizeName(lastName),
        firstName: fn,
        isOrganization: false,
      });
    } else if (words.length === 1) {
      authors.push({
        lastName: words[0],
        lastNameNormalized: normalizeName(words[0]),
        isOrganization: isOrganizationName(words[0]),
      });
    }
  }

  return authors;
}

/**
 * Index of the first period that can END a title: followed by whitespace or the end, and not the
 * period of an abbreviation ("vs.", "et al.", "e.g.", "i.e.", "cf.") or of a roman part number
 * after a colon ("…relationships: II. Theoretical Elaboration…"). Those cut real titles short
 * (spot-check audit 2026-10-08, chan_feldman_2025_cogemo; tests/titleAbbreviationPeriods.test.ts).
 * -1 when there is none.
 */
// ...or of a roman part number after a dash or a period: "evolution.-- IV. On the probable
// errors…", "evolution.— IV." (Pearson & Filon 1898; d-d6d94d).
// ...or of a locator abbreviation inside a parenthesis: "Advances in test methods (Vol. 2)" was cut
// to "Advances in test methods (Vol." (d-8d5963).
const NON_TERMINAL_PERIOD_BEFORE = /(?:\b(?:[Vv]s|[Ee]t\s+al|e\.g|i\.e|[Cc]f|viz)|(?::|\.\s*(?:--|[—–]))\s*[IVXLC]{1,6}|\((?:[^()]*,\s*)?(?:Vols?|pp?|Nos?|Pt|Ch|Suppl))$/;

/**
 * A title printed inside quotation marks (Harvard "(2014) 'Title', Journal, 27(3), pp. 1-9", or a
 * double-quoted title) ends at its closing quote, not at the first period: the first period after a
 * quoted title is often "pp." or the journal's own, so the title used to absorb the journal, volume,
 * issue and pages. A single closing quote counts only before , . : ; or after a , . ? ! (so the
 * apostrophe in "parents' views" does not end the title). Returns the title without its quotes,
 * or null when the title section does not open with a quote or the title goes on after the quote.
 */
function quotedLeadingTitle(titleSection: string): string | null {
  const open = titleSection[0];
  let close: RegExp;
  if (open === '"' || open === '“') close = /["”]/g;
  else if (open === "'" || open === '‘') close = /(?<=[,.?!])['’](?=\s|$)|['’](?=[,.:;])/g;
  else return null;
  close.lastIndex = 1;
  let m = close.exec(titleSection);
  if (!m || m.index < 4) return null;
  // A plural possessive inside a single-quoted title also reads as a close ("'Teachers', Parents'
  // and Students' views', Journal…"): the title's close is the last one before the first number
  // (the volume or year), d-14aa92 (b).
  if (open === "'" || open === '‘') {
    const firstNumber = titleSection.search(/\d/);
    for (let n = close.exec(titleSection); n && (firstNumber < 0 || n.index < firstNumber); n = close.exec(titleSection)) m = n;
  }
  // The quote is the whole title only when the title ends with it. Many titles only open with a
  // quoted phrase and go on: "'I'm out of the loop': Ostracism through…", "\"Nudge\" units in…",
  // "\"Some,\" and possibly all, scalar inferences…", "\"I'm just being honest.\" When and why…".
  // So the quote must close the title by punctuation (inside the closing quote, or a comma or period
  // right after it; a "?" or "!" inside counts only before a comma, as "\"We the people!\" Bay area
  // activism…" goes on), must not be followed by a colon, semicolon, dash or another quoted phrase,
  // and no new sentence may start between the quote and the first number (volume, year or pages)
  // unless the quote is a chapter title followed by "in" ("\"Revision processes,\" in The SAGE
  // handbook…"). A Harvard journal abbreviated with periods ("'Title', J. Bus. Manag. 9") therefore
  // keeps the old reading.
  const inside = titleSection[m.index - 1];
  const after = titleSection.slice(m.index + 1);
  // A source whose name starts in lower case: "eLife", "bioRxiv", "iScience", "npj Digital
  // Medicine", "mBio" (d-14aa92 (a)).
  const LOWER_START_SOURCE = /^,?\s+(?:[a-z]{1,7}[A-Z][\w-]*|npj\s+[A-Z])/;
  // The text up to the volume or year, abbreviation periods ("J. Bus. Manag.") taken out, so an
  // abbreviated journal is not read as a new sentence (d-14aa92 (c)).
  // The volume: a bare number before a comma, bracket, colon or the end. A number inside the title
  // ("…activism in the 1960s.", "…in 2016 debates.") is not one (0.7.94 release check).
  const locatorAt = after.search(/(?<![\p{L}\d])\d+(?=\s*(?:[,(:;]|$))/u);
  const beforeLocator = locatorAt < 0 ? after : after.slice(0, locatorAt);
  const beforeNumber = locatorAt < 0 ? after.split(/\d/)[0] : beforeLocator;
  const sentenceBreak = /[.?!]['"‘’“”]?\s+[A-Z]/.test(beforeNumber.replace(/\b[A-Z][a-z]{0,7}\.(?=\s)/g, (w) => w.slice(0, -1) + ' '));
  // A quote with no comma or period after it, then a capitalised source and a number: '"Title"
  // Journal of Ed 9', '"Why?" Journal 9' (d-14aa92 (d)). Only when no sentence ends before the number.
  const bareClose = /^\s+[A-Z]/.test(after) && locatorAt >= 0 && !/[.?!:;]\s/.test(beforeLocator) && beforeLocator.length <= 120;
  const closes = /[,.]/.test(inside) || (/[?!]/.test(inside) && /^,/.test(after)) || /^[,.](?:\s|$)/.test(after) || bareClose;
  if (!closes) return null;
  if (/^\s*[-–—:;]/.test(after)) return null;
  // Several quoted phrases in a row are one title: "'Lyin' Ted', 'Crooked Hillary', and…: Language of
  // lies in the 2016…", "\"Alkie,\" \"frat brother,\" and \"jock\": Perceived types…".
  if (/^,?\s*['"‘“]/.test(after)) return null;
  // A lower-case word after the quote continues the title ("\"Brief lives\", chiefly of
  // contemporaries…"); a journal or publisher starts with a capital. "in" before a book is a chapter.
  if (/^,?\s+(?!in\s)[a-z]/.test(after) && !LOWER_START_SOURCE.test(after)) return null;
  if (!/^,?\s+in\s/i.test(after)) {
    if (sentenceBreak) return null;
  }
  const inner = titleSection.slice(1, m.index).trim().replace(/,$/, '').trim();
  return inner.length >= 3 ? inner : null;
}

function firstTitlePeriod(titleSection: string): number {
  const re = /\.(?=\s|$)/g;
  for (let m = re.exec(titleSection); m; m = re.exec(titleSection)) {
    if (!NON_TERMINAL_PERIOD_BEFORE.test(titleSection.slice(0, m.index))) return m.index;
    // ...unless the title ENDS in the abbreviation: when the text up to the next period ends like
    // a source locator ("Psychological Science, 30, 1-5"), that period ends the title after all.
    // ("A reply to Smith et al. Psychological Science, 30, 1-5." - cross-model review 2026-10-09.)
    const next = titleSection.slice(m.index + 1).search(/\.(?=\s|$)/);
    const segment = next < 0 ? titleSection.slice(m.index + 1) : titleSection.slice(m.index + 1, m.index + 1 + next);
    if (SOURCE_LOCATOR_TAIL.test(segment)) return m.index;
  }
  return -1;
}

const SOURCE_LOCATOR_TAIL =
  /,\s*\d{1,4}(?:\s*\([^)]{1,12}\))?(?:\s*[,:]\s*(?:pp?\.\s*)?[A-Za-z]?\d+(?:\s*[-–—]\s*[A-Za-z]?\d+)?)?\s*$/;

/**
 * A title that ENDS in `?`/`!` must not run on into its source. The first-period anchor
 * keeps an interior `?` inside the title ("Science or protoscience? Ten years later."), but
 * for "…a matter of habit? Journal of Applied Social Psychology, 28, 1355-1374." it swallowed
 * journal, volume and pages (spot-check audit 2026-10-08: 26 titles over 5 papers). When the text
 * between the last `?`/`!` before `sentenceEnd` and `sentenceEnd` itself ends like a source
 * locator — ", 28, 1355-1374", ", 6(1), 3-5", ", 31(4), e12345", ", 28" — the title ends at
 * the `?`/`!`. A continuation that is more title prose has no such tail and is left alone.
 * (tests/titleQuestionMarkBeforeSource.test.ts)
 */
function endAtQuestionBeforeSource(titleSection: string, sentenceEnd: number): number {
  if (sentenceEnd <= 0 || titleSection[sentenceEnd] !== '.') return sentenceEnd;
  const head = titleSection.slice(0, sentenceEnd);
  const re = /[?!](?=\s)/g;
  let lastMark = -1;
  for (let m = re.exec(head); m; m = re.exec(head)) lastMark = m.index;
  if (lastMark <= 0) return sentenceEnd;
  const continuation = head.slice(lastMark + 1);
  return SOURCE_LOCATOR_TAIL.test(continuation) ? lastMark : sentenceEnd;
}

/**
 * Extract a reference TITLE from the text that follows the year, anchoring on the
 * first sentence-ending period. Shared spelling of the APA-path title logic (the
 * inline block in `parseAPAReference`), so the bare-year parser (AOM / ASA /
 * Chicago) gets the SAME title fidelity instead of its old "first `.` wins"
 * truncation. `afterYear` is the slice immediately after the year token; leading
 * orphan punctuation/whitespace is stripped here.
 *
 * Handles three shapes the naive `indexOf('.')` mis-parsed on AOM references
 * (regression testing cycle 7, amp_1 + annals_2 Sonnet audit):
 *  - Quoted phrase that is only PART of the title: `"An A is an A": The new bottom
 *    line for valuing academic research.` — the quote is not the whole title, so do
 *    NOT stop at the closing quote; fall through to the sentence-period anchor.
 *  - Single-WORD first sentence: `Retraction. Externally commercializing…` — the
 *    first `.` truncates to the lone word; re-anchor to the NEXT sentence period,
 *    but ONLY when the continuation is genuine title prose (≥3 lowercase words), so
 *    a real one-word title + journal (`Leadership. New York: Harper & Row.`) is not
 *    swallowed. (Mirrors the APA-path guard added 2026-06-25.)
 *  - PART-NUMBER / volume prefix: `VII. Mathematical contributions…`, `Pt. 1.` —
 *    re-anchor past the prefix (mirrors the APA-path guard added 2026-06-08).
 */
function extractTitleFromAfterYear(afterYear: string): string {
  const titleSection = afterYear.replace(/^[.,\s]+/, '');
  if (!titleSection) return '';

  // A title can legitimately contain `?` or `!` mid-title; prefer the first `.` as
  // the terminator, fall back to `?`/`!` only when no period exists.
  let sentenceEnd = firstTitlePeriod(titleSection);
  if (sentenceEnd < 0) {
    sentenceEnd = titleSection.search(/[?!](?:\s|$)/);
  }
  sentenceEnd = endAtQuestionBeforeSource(titleSection, sentenceEnd);

  if (sentenceEnd > 0) {
    const head = titleSection.slice(0, sentenceEnd + 1).trim();
    if (/^(?:[IVXLCDM]{1,6}|(?:Pt|Vol|No|Ch|Sec|Bk|Part)\.?\s*\d*)\.$/i.test(head)) {
      // Roman-numeral / volume prefix: re-anchor to the next sentence period.
      const rest = titleSection.slice(sentenceEnd + 1);
      let nextEnd = firstTitlePeriod(rest);
      if (nextEnd < 0) nextEnd = rest.search(/[?!](?:\s|$)/);
      if (nextEnd > 0) sentenceEnd = sentenceEnd + 1 + nextEnd;
    } else if (/^[^\s.]+\.$/.test(head)) {
      // Single-word first sentence (e.g. "Retraction.", "Erratum.") — re-anchor to
      // the next sentence period when the continuation is genuine title prose.
      const rest = titleSection.slice(sentenceEnd + 1);
      let nextEnd = firstTitlePeriod(rest);
      if (nextEnd < 0) nextEnd = rest.search(/[?!](?:\s|$)/);
      if (nextEnd > 0) {
        const continuation = rest.slice(0, nextEnd);
        const lowercaseWords = (continuation.match(/\b[a-z][a-zà-ÿ]+\b/g) || []).length;
        if (lowercaseWords >= 3) sentenceEnd = sentenceEnd + 1 + nextEnd;
      }
    }
  }

  if (sentenceEnd > 0) {
    return titleSection.slice(0, sentenceEnd + 1).trim();
  }
  return titleSection.trim();
}

// ── Journal locator (every style) ────────────────────────────────────────

/** A first page or an article number: "716", "e0126468", "D353", "fix106", "1177–84", "D402–D406". */
const LOC_PAGE = String.raw`(?:[A-Za-z]{1,4}\d{1,7}(?:\.\d{1,7})?|\d{1,7}(?:[a-z]{1,3}\d{1,7})?)`;
/** ... plus a range, and the supplement suffix Cell Press prints ("1321–1335.e5", "2140–55 e6"). */
const LOC_PAGES = String.raw`${LOC_PAGE}(?:\s*[-–—]\s*${LOC_PAGE})?(?:\.?\s?e\d{1,5})?`;
const LOC_VOL = String.raw`\d{1,5}`;
const LOC_VOL_RANGE = String.raw`\d{1,5}(?:[-–]\d{1,5})?`;
const LOC_ISSUE = String.raw`[A-Za-z0-9][A-Za-z0-9 _.\/–-]{0,14}`;
const LOC_MONTH = String.raw`(?:${MONTH_ABBREVIATIONS}|May|${SEASON_NAMES})[a-z]*\.?(?:\s*\d{1,2})?(?:\s*[-–\/]\s*(?:[A-Z][a-z]+\.?)?(?:\s*\d{1,2})?)?`;
const LOC_END = String.raw`(?=\s*[.;,]?\s*$|\s*[.;,]\s)`;

/**
 * Locator shapes, most specific first. Each captures volume, issue (optional), pages (optional).
 * - semicolon (Vancouver/AMA): "2016;7:177", "2015 Jun;52(3):497–503", "2019;29."
 * - IEEE: "vol. 19, no. 6, pp. 716–723" / "vol. 8, Art. no. 12345" (read in parseIEEEReference)
 * - year-paren (Nature/Science): "521, 436–444 (2015)", "2, e124 (2005)"
 * - comma (APA/Harvard): ", 19, 716–723." / ", 10(5), e0126468." / ", 12(3)."
 * - colon (ASA/Chicago, Vancouver without year): " 47(D1):D330–D338." / " 79:330–51."
 */
const SEMICOLON_SHAPE = 0;
const COLON_SHAPE = 5;
const LOCATOR_SHAPES: RegExp[] = [
  // pages after the issue with no colon ("1971; 9 (1) 97-113", d-5d9e39) only right after the ')'
  new RegExp(String.raw`(?:(?:19|20)\d{2}[a-z]?(?:\s+${LOC_MONTH})?|\.)\s*;\s*(${LOC_VOL_RANGE})(?:\s*\((${LOC_ISSUE})\))?(?:\s*:\s*(${LOC_PAGES})|(?<=\))\s+(${LOC_PAGES}))?${LOC_END}`, 'g'),
  new RegExp(String.raw`(?<=^|[\s.,])(${LOC_VOL})(?:\s*\((${LOC_ISSUE})\))?\s*,\s*(${LOC_PAGES})\s*\((?:19|20)\d{2}[a-z]?\)`, 'g'),
  // labelled volume and number: 'Journal of Education, vol. 9, no. 2, pp. 1-9' (d-8bb069)
  new RegExp(String.raw`,\s*[Vv]ol\.\s*(${LOC_VOL})\s*,\s*(?:[Nn]o|[Ii]ss(?:ue)?)\.?\s*(${LOC_ISSUE})\s*,\s*(?:pp?\.\s*)?(${LOC_PAGES})${LOC_END}`, 'g'),
  // a "vol." label before the volume: 'Journal of Education, vol. 9, pp. 1-9' (d-8bb069)
  new RegExp(String.raw`,\s*(?:[Vv]ol\.\s*)?(${LOC_VOL})(?:\s*\((${LOC_ISSUE})\))?\s*,\s*(?:pp?\.\s*|[Aa]rticle\s+)?(${LOC_PAGES})${LOC_END}`, 'g'),
  new RegExp(String.raw`,\s*(${LOC_VOL})\s*\((${LOC_ISSUE})\)()${LOC_END}`, 'g'),
  // the prefix is a lookbehind: consuming it cut the source's last letter ("American Economic Revie")
  // ... or after a comma: APA with a colon, "Journal, 14: 1-59." (d-5d9e39)
  new RegExp(String.raw`(?:(?<=[A-Za-z.)])\s+|\.|,\s*)(${LOC_VOL})(?:\s*\((${LOC_ISSUE})\))?\s*:\s*(${LOC_PAGES})${LOC_END}`, 'g'),
  // Elsevier: "J. Hum. Resour. 50, 317–372." (the year is printed after the authors)
  // ... and with "pp." before the pages: 'Journal of Ed 9, pp. 1-9' (d-8bb069)
  new RegExp(String.raw`(?<=[A-Za-z]\.|[a-z])\s+(${LOC_VOL})(?:\s*\((${LOC_ISSUE})\))?\s*,\s*(?:pp?\.\s*)?(${LOC_PAGES})${LOC_END}`, 'g'),
  // a volume alone, last thing before the DOI/URL: "Ageing Research Reviews, 63."
  new RegExp(String.raw`,\s*(${LOC_VOL})()()\s*\.?\s*$`, 'g'),
];

/**
 * Where the bibliographic part ends: a DOI, URL, PMID/PMCID, or an access note. An access-note
 * word counts only in its access-note form ("Retrieved from", "Available at", "Accessed 3 May"):
 * a title word ("Algorithms Available for Use") cut the entry before its journal and lost the
 * whole locator (0.7.92 QA corpus diff).
 */
const ACCESS_NOTE_NEXT = String.raw`(?=\s*(?:from\b|on\b|at\b|online\b|via\b|[:(\[]|\d|(?:${MONTH_ABBREVIATIONS}|May)[a-z]*\.?\s))`;
const LOCATOR_TAIL = new RegExp(String.raw`\s(?:https?:\/\/|doi:|DOI:|doi\.org|PMID|PMCID|PMC\d|(?:Retrieved|Available|Accessed)${ACCESS_NOTE_NEXT})|10\.\d{4,9}\/`);

/**
 * The text before the DOI / URL / access note: a locator is never read inside a DOI. With `from`
 * (the end of the title), a DOI or URL inside the title ("[e-print: doi.org/10.…]") does not count.
 */
function locatorHead(text: string, from = 0, locator?: RegExp): string {
  const cutAt = (start: number) => {
    const at = text.slice(start).search(LOCATOR_TAIL);
    return at >= 0 ? start + at : text.length;
  };
  let end = cutAt(from);
  // With `locator` (the caller's own locator pattern): an access-note word is a TITLE word, not an
  // access note, when that locator lies between it and the next cut-off ("Data Available on
  // Request: …. Journal, 5(2): 10-20."); a real note ("Retrieved from https://…") has none there.
  while (locator && end < text.length && /^\s(?:Retrieved|Available|Accessed)\b/.test(text.slice(end)) &&
         !locator.test(text.slice(0, end))) {
    const next = cutAt(end + 1);
    if (!locator.test(text.slice(end, next))) break;
    end = next;
  }
  return text.slice(0, end);
}

/** The caller's locator pattern, matched before the DOI / URL / access note. */
function locatorMatch(text: string, locator: RegExp): RegExpMatchArray | null {
  return locatorHead(text, 0, locator).match(locator);
}

/**
 * Fill volume, issue, pages and source from the journal locator when the style parser left them
 * empty (d-c7e597). Reads only the text before the DOI/URL/access note and after the title, takes
 * the LAST locator there, and never overwrites a field a style parser already set. The source is
 * the text between the end of the title and the locator.
 */
function fillSourceLocator(text: string, ref: ParsedReference): void {
  if (ref.volume || ref.pages) {
    fillSourceBeforeLocator(text, ref, -1);
    return;
  }
  // the locator follows the title; when the title is found, search only after it
  const titleIn = ref.title && ref.title.length >= 8 ? text.indexOf(ref.title) : -1;
  const head = locatorHead(text, titleIn >= 0 ? titleIn + ref.title.length : 0);
  const titleAt = titleIn >= 0 && titleIn + ref.title.length <= head.length ? titleIn : -1;
  const from = titleAt >= 0 ? titleAt + ref.title.length : 0;
  const zone = head.slice(from);
  for (const [shapeIndex, shape] of LOCATOR_SHAPES.entries()) {
    shape.lastIndex = 0;
    let last: RegExpExecArray | null = null;
    for (let m = shape.exec(zone); m; m = shape.exec(zone)) {
      last = m;
      if (m[0].length === 0) shape.lastIndex++;
    }
    if (!last) continue;
    const [, vol, rawIss, colonPages, bareParenPages] = last;
    const pages = colonPages ?? bareParenPages;
    // an edition ("2nd ed.", "3rd edition") in the parentheses is not an issue
    const iss = rawIss && /\bed(?:ition)?\.?\s*$|^\s*\d+(?:st|nd|rd|th)\b/i.test(rawIss) ? undefined : rawIss;
    // A "volume" that is a year (round 3 of the 0.7.92 consult): a year with no pages after it (a
    // book's "Press, 2020."), or the work's own year before a colon ("Report 2020: 12") or before
    // "pp." (a proceedings' "Conf., 2019, pp. 123-130"). A journal that numbers its volumes by year
    // keeps it ("2010;2010:476279", "2015;2015.", "2010, Article 476279"): after the Vancouver
    // "year;" the number is always the volume.
    if (shapeIndex !== SEMICOLON_SHAPE && /^(?:1[89]|20)\d{2}$/.test(vol) && !iss
      && (!pages || (vol === ref.year && (shapeIndex === COLON_SHAPE || /\bpp?\.\s*\S+$/.test(last[0].trim()))))) continue;
    ref.volume = vol;
    if (iss) ref.issue = iss.trim();
    if (pages) ref.pages = pages.replace(/\s+/g, '');
    if (ref.type === 'unknown') ref.type = 'journal';
    fillSourceBeforeLocator(text, ref, from + last.index);
    return;
  }
  // An edited-book chapter or a multi-volume book prints its locator in parentheses after the book
  // title: "(Vol. 19, pp. 1-40)", "(pp. 1-40)", "(2nd ed., Vol. 3, pp. 112-140)", "(Vol. 2)". None of
  // the journal shapes reads it, so volume and pages stayed empty (d-8d5963).
  const BOOK_LOCATOR =
    /\((?:[^(),]{0,30}?\bed(?:ition)?\.?,\s*)?(?:Vols?\.\s*(\d+[A-Za-z]?|[IVXLC]+)\b)?(?:,\s*)?(?:pp?\.\s*([A-Za-z]?\d+(?:\s*[-–—]\s*[A-Za-z]?\d+)?))?\)/g;
  let book: RegExpExecArray | null = null;
  for (let m = BOOK_LOCATOR.exec(zone); m; m = BOOK_LOCATOR.exec(zone)) if (m[1] || m[2]) book = m;
  // a whole book prints it as the end of its own title: "Advances in test methods (Vol. 2)."
  if (!book && ref.title) {
    const tail = /\([^()]*\)\.?$/.exec(ref.title);
    BOOK_LOCATOR.lastIndex = 0;
    const m = tail ? BOOK_LOCATOR.exec(tail[0]) : null;
    if (m && (m[1] || m[2])) book = m;
  }
  if (book) {
    if (book[1]) ref.volume = book[1];
    if (book[2]) ref.pages = book[2].replace(/\s+/g, '');
    if (ref.type === 'unknown') ref.type = 'book';
  }
}

/** Source = the text between the end of the title and the locator (at `locAt`, or found again). */
function fillSourceBeforeLocator(text: string, ref: ParsedReference, locAt: number): void {
  if (ref.source || !ref.title || ref.title.length < 8) return;
  const titleAt = text.indexOf(ref.title);
  if (titleAt < 0) return;
  const start = titleAt + ref.title.length;
  let end = locAt;
  if (end < 0 && ref.volume) {
    const re = new RegExp(String.raw`(?:(?:19|20)\d{2}[a-z]?[^;]{0,12};\s*|[,\s.]\s*)${ref.volume}\b`);
    const m = re.exec(text.slice(start));
    end = m ? start + m.index : -1;
  }
  if (end <= start) return;
  const src = text
    .slice(start, end)
    .replace(/^[\s.,:;?!"'”’)\]]+/, '')
    .replace(/[\s.,:;]+$/, '')
    // Vancouver puts the year after the source ("Nat Immunol. 2002")
    .replace(/[.\s]+(?:19|20)\d{2}[a-z]?(?:\s+[A-Z][a-z]{2,8}\.?(?:\s*\d{1,2})?)?$/, '')
    // the locator's own label is not the source's ("IEEE Trans. X, vol. 3")
    .replace(/[,\s]+(?:vol|no|pp?|art(?:icle)?(?:\s+no)?)\.?$/i, '')
    // "In:" before a journal with a volume ('"Title." In: Biometrika 63(3)') is a lead word, as
    // for a chapter's book; the source is the journal (d-ec1725).
    .replace(ref.volume ? /^In:\s*/ : /^(?!)/, '')
    .trim();
  if (src.length >= 2 && src.length <= 200 && /[A-Za-z]{2}/.test(src) && !/^(?:In|in)\s/.test(src)) {
    // An abbreviated journal keeps its final abbreviation period ("J. Hum. Resour.", "Psychol.
    // Sci."), as printed; the strip above removed it with the separator.
    const after = text.slice(start, end);
    const at = after.indexOf(src);
    ref.source = at >= 0 && after[at + src.length] === '.' && /\b[A-Z][a-z]{0,6}\.\s/.test(src) ? `${src}.` : src;
  }
}

// ── Bare-year parser (AOM, ASA, Chicago Author-Date) ─────────────────────

function parseBareYearReference(cleanedText: string, listNumber?: number, style?: CitationStyleType): ParsedReference {
  const ref = makeEmptyRef(cleanedText, listNumber);
  extractDOIAndURL(cleanedText, ref);

  // Bare year: "Authors. Year. Title."
  // Pattern: period, then 4-digit year, then period
  const bareYearM = cleanedText.match(/\.\s*((?:19|20)\d{2}[a-z]?)\.\s*/);
  if (bareYearM && bareYearM.index !== undefined) {
    const { year, suffix } = parseYear(bareYearM[1]);
    ref.year = year;
    ref.yearSuffix = suffix;

    // Authors: everything before the year
    const authorSection = cleanedText.slice(0, bareYearM.index).trim();
    // A first-author surname may be a TWO-WORD particle surname ("Van Iddekinge,
    // C. H.", "De Wals, P.", "Von Hippel, P."): a capitalized particle + a surname
    // word, THEN the comma + initials. Allow that optional prefix in the comma-format
    // detectors below — otherwise the `^Word,` test sees the particle ("Van") followed
    // by a SPACE (not a comma), concludes "no comma in first author", and the
    // `hasNoCommaFullNames` branch routes to the no-comma parser, which mis-reads
    // "Van Iddekinge" as lastName="Van" firstName="Iddekinge" (dropping the real
    // surname). `van Aken` (lowercase tussenvoegsel) already parsed correctly because
    // its first word starts lowercase and never matched `^[A-Z]…`; the capitalized
    // "Van X" was the gap. (regression testing cycle 7, annals_2 — R-0177 Sonnet
    // audit; "Van Iddekinge" → "Van".)
    // "Ben" added 2026-07-04 (R-0177 annals_1 audit): without it, "Ben Mimoun, M. S."
    // fails the has-comma test (Ben+space, not Ben+comma), so hasNoCommaFullNames fires
    // and parseNoCommaFullNameAuthors reads lastName="Ben" firstName="Mimoun" — the exact
    // "Van Iddekinge → Van" bug this capParticle exists to prevent, for a Hebrew/Arabic
    // "Ben" (son-of) particle. Kept in sync with REF_SPLIT_PARTICLE / particleAlt.
    const capParticle = '(?:Van|Von|De[lnr]?|Della|Di|Du|Da|Dos|Das|La|Le|El|Al|Ten|Ter|Ben|Bin|Ibn|Mac|Mc|St)';
    // `*` (not `?`) so a DOUBLE particle surname — "Von Der Pütten, A. M." — is seen as
    // a comma-format first author; with a single optional particle the "Der" was left
    // dangling, the has-comma test failed, and the no-comma parser keyed the author
    // "Von" (2026-07-04 R-0177 annals_1 audit — same class as Ben Mimoun, one more particle).
    const capParticles = `(?:${capParticle}\\s+)*`;
    // Detect if first author has comma between last name and first name/initials.
    // Standard ASA/Chicago: "LastName, FirstName" or "LastName, I." (has comma)
    // PMC/non-standard: "LastName FirstName" (no comma within author name)
    const hasCommaInFirstAuthor = new RegExp(`^${capParticles}[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+,\\s+[A-ZÀ-Ÿ]`).test(authorSection);
    // Detect full-name format: "LastName, FullFirstName" (2+ lowercase chars after initial uppercase)
    const hasFullNames = new RegExp(`^${capParticles}[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+,\\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž]{2,}`).test(authorSection);
    // A PARTICLE-LESS two-word surname — "Strohkorb Sebo, S.", "Ross Russell, S." —
    // is a compound surname in COMMA format, not the no-comma "LastName FirstName"
    // form. It is spelled with two ordinary capitalized words, so `capParticles`
    // (which only knows Van/Von/De/Ben/… ) cannot see it: `hasCommaInFirstAuthor`
    // is false, `hasNoCommaFullNames` is true, and the no-comma parser takes
    // `words[0]` as the surname — yielding lastName "Strohkorb" and firstName
    // "Sebo", then emitting every following INITIAL as its own author
    // ("Strohkorb", "S.", "Traeger", "M.", …).
    //
    // In annals_1 that dropped the real "Strohkorb Sebo, S., … 2018" reference
    // entirely while a genuinely different author, "Strohkorb, S., … 2016", was
    // parsed correctly — so the in-text "Strohkorb Sebo … (2018)" had no correct
    // target and resolved against the WRONG same-surname reference.
    //
    // Distinguishing signal: the two capitalized words are IMMEDIATELY followed by
    // a comma + initials. A real no-comma ASA list ("Anderson Kaitlin P., Allard
    // Brian") has a full given NAME there, not initials, so it still routes to the
    // no-comma parser. (regression testing 2026-08-04, annals_1 — R-0177 Sonnet
    // audit; same class as the Van Iddekinge / Ben Mimoun particle fixes above, for
    // a compound surname with NO particle to key on.)
    const compoundSurnameThenInitials =
      /^[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+,\s*[A-ZÀ-Ÿ]\.(?:\s*[A-ZÀ-Ÿ]\.)*(?:\s*,|\s*&|\s*$)/
        .test(authorSection);
    // Detect no-comma full-name ASA: "LastName FirstName" (no comma, full first name)
    // E.g., "Anderson Kaitlin P." or "Allard Brian"
    const hasNoCommaFullNames = !hasCommaInFirstAuthor && !compoundSurnameThenInitials &&
      /^[A-ZÀ-Ÿ][a-zà-ÿā-ž'-]+\s+[A-ZÀ-Ÿ][a-zà-ÿā-ž]{2,}/.test(authorSection);
    // For ASA/Chicago with comma in first author: use full-name parser
    // (handles mixed initials/full-names where 2nd+ authors use natural order)
    // For no-comma full-name ASA: use no-comma parser
    // For formats without comma in first author: use APA parser
    const useFullNameParser = hasFullNames || (hasCommaInFirstAuthor && (style === 'asa' || style === 'chicago-ad'));
    if (hasNoCommaFullNames) {
      ref.authors = parseNoCommaFullNameAuthors(authorSection);
    } else {
      ref.authors = useFullNameParser ? parseFullNameAuthors(authorSection) : parseAuthorsFromSection(authorSection);
    }

    // Title + source: everything after "Year. "
    const afterYear = cleanedText.slice(bareYearM.index + bareYearM[0].length);

    // Check for a FULLY-quoted title (ASA/Chicago): `"Some title."` where the quote
    // IS the whole title — the closing quote is immediately followed by a sentence
    // boundary (end / `.` / `,`). When the quote is only a PHRASE of a longer title
    // (`"An A is an A": The new bottom line for valuing academic research.`), the
    // closing quote is followed by `:`/more text, so fall through to the
    // sentence-period anchor and capture the full title — never just the quoted span.
    const quotedTitle = afterYear.match(/^"([^"]+?)"\s*([.,]?)\s*(?=$|[A-Z(])/);
    // ASA and Chicago set the period inside the closing quote (`"A Study of Things." Journal`);
    // that also ends the title (0.7.92 per-style matrix: the title ran on through the journal
    // and locator, so neither was read).
    if (quotedTitle && (quotedTitle[2] === '.' || quotedTitle[2] === ',' || /[.,?!]$/.test(quotedTitle[1]) || quotedTitle.index! + quotedTitle[0].length >= afterYear.trimEnd().length)) {
      ref.title = quotedTitle[1].trim().replace(/[.,]$/, '');
    } else {
      // Non-quoted title (or quoted phrase that is only part of the title): anchor on
      // the first sentence-ending period, with single-word / volume-prefix re-anchors.
      const t = extractTitleFromAfterYear(afterYear);
      if (t) ref.title = t;
    }
  } else {
    // Fallback to APA parser
    return parseAPAReference(cleanedText, listNumber);
  }

  fillAuthorFields(ref);

  // Journal info: AOM uses "Journal, Vol(Issue): Pages" or similar
  const journalMatch = locatorMatch(cleanedText, /(\d+)\((\d+)\)[,:]\s*([\d–\-]+)/);
  if (journalMatch) {
    ref.volume = journalMatch[1];
    ref.issue = journalMatch[2];
    ref.pages = journalMatch[3];
    ref.type = 'journal';
  }

  determineType(cleanedText, ref);
  return ref;
}

/**
 * Get the organization abbreviation lookup table
 */
export function getOrganizationAbbreviations(): Record<string, string[]> {
  return { ...ORGANIZATION_ABBREVIATIONS };
}
