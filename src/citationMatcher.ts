/**
 * Citation-Reference Matching Module - APA 7 Style
 * Matches detected citations to parsed references using type-based matching
 * 
 * Matching strategies by citation type:
 * 1. Single author: Match first author + year
 * 2. Two authors: Match BOTH authors + year (reference must have exactly 2 authors)
 * 3. Et al.: Match first author + year (reference must have 3+ authors)
 * 4. Group/Organization: Match abbreviation or full name + year
 * 5. Secondary source: Match the secondary (citing) author
 * 
 * Features:
 * - Fuzzy name matching with Levenshtein distance
 * - Unicode/accent normalization
 * - Year suffix support (2020a, 2020b)
 * - Typo tolerance
 * - Ambiguity detection
 */

import {
  DetectedCitation,
  getOrganizationFullName
} from './citationDetector.js';
import {
  ParsedReference,
  normalizeName,
  getOrganizationAbbreviations
} from './referenceParser.js';
import type { CitationStyleType } from './types.js';

// Matching configuration with tiered thresholds
const MATCHING_CONFIG = {
  // Auto-match threshold (high confidence - no user intervention needed)
  AUTO_MATCH_THRESHOLD: 0.75,
  // Suggested match threshold (medium confidence - show to user for confirmation)
  SUGGESTED_MATCH_THRESHOLD: 0.4,
  // Minimum score to even consider as a possible match
  MIN_SCORE_THRESHOLD: 0.3,
  // Threshold for considering multiple matches as ambiguous
  AMBIGUOUS_SCORE_DIFFERENCE: 0.1,
};

export interface MatchResult {
  citation: DetectedCitation;
  reference: ParsedReference | null;
  confidence: number;
  /**
   * 'unverifiable': a numeric citation whose number belongs to a list entry that lost its
   * number in text extraction (`ParsedReference.listNumberLost`). Neither linked nor missing.
   */
  status: 'matched' | 'suggested' | 'ambiguous' | 'no_match' | 'unverifiable';
  matchMethod?: string;
  matchDetails?: {
    authorScore: number;
    yearScore: number;
    typeValidation?: boolean;
    /**
     * True when the cited surname(s) are the reference's own (the same name, or one of its
     * whole words: "Berg" for "van der Berg", "Peyton" for "Bigda-Peyton") and the year agrees
     * (the same year; a missing letter on the citation, "n.d." and "in press" count). False
     * when the link rests on a tolerance: a similar surname ("Wang" for "Wong"), a year one
     * off, a different year letter; or when the printed initials contradict ("C. Smith" for
     * "Smith, A."). Only an exact agreement is ever `matched`; a link that
     * rests on a tolerance is `suggested` at most. Absent on numeric and DOI matches.
     */
    exactAgreement?: boolean;
  };
  alternativeMatches?: {
    reference: ParsedReference;
    confidence: number;
  }[];
}

interface MatchScore {
  total: number;
  method: string;
  details: {
    authorScore: number;
    yearScore: number;
    typeValidation?: boolean;
    exactAgreement?: boolean;
  };
}

/**
 * The words of a surname as written: lower case, accents folded as in `normalizeName`, a
 * hyphen read as a word break ("Bigda-Peyton" is two words), apostrophes and other marks
 * dropped. `normalizeName` closes a hyphen up, so it cannot tell "Peyton" inside
 * "Bigda-Peyton" (the same person) from "king" inside "Hawking" (another one).
 */
function surnameWords(raw: string): string[] {
  return normalizeName(raw.replace(/[-\u2010\u2011]/g, ' '))
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .split(/\s+/)
    .filter(Boolean);
}

/** True when the shorter list of words is a run of whole words of the longer one. */
function isRunOfWords(a: string[], b: string[]): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length === 0) return false;
  for (let i = 0; i + short.length <= long.length; i++) {
    if (short.every((w, k) => long[i + k] === w)) return true;
  }
  return false;
}

/**
 * The same surname, not merely a similar one: equal once spaces and hyphens are closed up
 * ("Strohkorb Sebo" / "StrohkorbSebo"), or one is a run of whole words of the other ("Berg" /
 * "van der Berg", "Peyton" / "Bigda-Peyton"). "Wang" / "Wong", "Chen" / "Cheng" and "King" /
 * "Hawking" are different surnames.
 */
function sameSurname(rawA: string | undefined, rawB: string | undefined): boolean {
  if (!rawA || !rawB) return false;
  const a = surnameWords(rawA.replace(/['\u2019]s$/i, ''));
  const b = surnameWords(rawB);
  if (a.length === 0 || b.length === 0) return false;
  return a.join('') === b.join('') || isRunOfWords(a, b);
}

// Organization abbreviation lookup (reverse: full name to abbreviation)
const ORG_FULL_TO_ABBREV: Record<string, string> = {};
const orgAbbrevs = getOrganizationAbbreviations();
for (const [abbrev, fullNames] of Object.entries(orgAbbrevs)) {
  for (const fullName of fullNames) {
    ORG_FULL_TO_ABBREV[fullName.toLowerCase()] = abbrev;
  }
}

/**
 * Levenshtein distance between two strings
 */
function levenshteinDistance(str1: string, str2: string): number {
  const len1 = str1.length;
  const len2 = str2.length;
  const matrix: number[][] = [];

  for (let i = 0; i <= len1; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= len2; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      if (str1[i - 1] === str2[j - 1]) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j - 1] + 1
        );
      }
    }
  }

  return matrix[len1][len2];
}

/**
 * Fuzzy match two names with tolerance for typos
 * Returns score between 0 and 1
 */
function fuzzyNameMatch(name1: string, name2: string): number {
  if (!name1 || !name2) return 0;
  
  const norm1 = normalizeName(name1);
  const norm2 = normalizeName(name2);
  
  // Exact match after normalization
  if (norm1 === norm2) return 1.0;

  // Space-insensitive match, checked BEFORE the containment rule below.
  // PDF extraction can lose the space inside a multi-word surname: annals_1 prints
  // "Strohkorb Sebo, Traeger, Jung, and Scassellati (2018)" but docpluck extracts the
  // citation as "StrohkorbSebo". Its reference parses (correctly) as "Strohkorb Sebo",
  // so the two never compared equal.
  //
  // Order matters. That paper ALSO cites a different author, "Strohkorb, S., … 2016",
  // and the containment rule below scores "strohkorb" inside "strohkorb sebo" at 0.95 —
  // so without a space-insensitive hit first, the glued 2018 citation could resolve to
  // the 2016 reference, the wrong-target defect the R-0177 Sonnet audit reported.
  //
  // Scored 0.98, NOT 1.0, and deliberately so. Despacing is genuinely ambiguous: the
  // separated and closed-up spellings of a surname can belong to DIFFERENT real people
  // ("van Dam" vs "VanDam" are both academic surnames; likewise "Van Dyke"/"VanDyke").
  // A cross-model review (codex, 2026-08-04) produced exactly that collision, and it
  // reproduced: a "VanDam (2020)" citation matched the "van Dam" reference at a
  // confidence of 1.0, which additionally let same-key logic report `matched` instead
  // of `ambiguous`. Keeping this strictly below a true normalized-exact hit means a
  // real exact match always wins, and a despaced-only hit stays visible as
  // lower-confidence/ambiguous rather than silently claiming certainty.
  // (regression testing 2026-08-04, annals_1.)
  const despaced1 = norm1.replace(/\s+/g, '');
  const despaced2 = norm2.replace(/\s+/g, '');
  if (despaced1 === despaced2) return 0.98;

  // One contains the other (handles particles like "van der Berg" vs "Berg", and hyphenated
  // compounds like "Peyton" / "Bigda-Peyton", which normalizeName has already closed up to
  // "bigdapeyton"). A name shorter than 4 letters must be contained as a WHOLE space-separated
  // word: "li" sits inside "malik" and "ho" inside "choi", and plain substring containment scored
  // those 0.95 — a production "(Li et al., 2025)" linked to "Malik & Amjad (2025)" this way
  // (v0.7.83). Known cost: normalizeName has removed hyphens before this runs, so a short name
  // cited from a hyphenated compound ("Ho" / "Ho-Chen") no longer matches here.
  // (The "hyphenated name suffix" rule that followed was unreachable for the same reason —
  // `norm.includes('-')` is never true after normalizeName — and was removed; its examples are
  // covered by the containment rule above. Found by the 2026-09-25 cross-model review.)
  const shorter = norm1.length <= norm2.length ? norm1 : norm2;
  const longer = shorter === norm1 ? norm2 : norm1;
  if (longer.includes(shorter)) {
    if (shorter.length >= 4 || longer.split(/\s+/).includes(shorter)) return 0.95;
  }

  // Check if they share a significant common substring
  const minLen = Math.min(norm1.length, norm2.length);
  if (minLen >= 4) {
    // Check for common prefix/suffix
    let commonPrefix = 0;
    for (let i = 0; i < minLen; i++) {
      if (norm1[i] === norm2[i]) commonPrefix++;
      else break;
    }
    if (commonPrefix >= minLen * 0.8) return 0.9;
  }
  
  // Levenshtein distance
  const distance = levenshteinDistance(norm1, norm2);
  const maxLen = Math.max(norm1.length, norm2.length);
  
  // An absolute edit distance says nothing about a short name: "hom" -> "choi" is 2 edits and
  // scored 0.8, enough for "(Hom et al., 2012)" to MATCH "Choi, Kim, Sung, & Sohn (2012)" at
  // 0.83 on the year alone (v0.7.83, tests/etAlTwoAuthorReference.test.ts). One edit counts from
  // 4 letters ("Grey"/"Gray"), two from 6; shorter names fall through to the relative rules.
  const minLenForEdits = Math.min(norm1.length, norm2.length);
  if (distance === 1 && minLenForEdits >= 4) return 0.9;  // 1 character difference
  if (distance === 2 && minLenForEdits >= 6) return 0.8;  // 2 character difference
  if (distance <= maxLen * 0.2) return 0.7;  // Up to 20% different
  if (distance <= maxLen * 0.3) return 0.5;  // Up to 30% different
  
  return 0;  // Too different
}

/**
 * Match year with support for suffixes and special cases
 */
function matchYear(
  citationYear: string,
  citationSuffix: string | undefined,
  referenceYear: string,
  referenceSuffix: string | undefined
): number {
  // Normalize years (remove any suffixes for base comparison). Only a letter after four digits
  // is a suffix: stripping any final letter turned "in press" into "in pres", so the special
  // case below never ran for it and "(Smith, in press)" scored 0 against "Smith (2021)".
  const base = (y: string) => (/^\d{4}[a-z]$/i.test(y.trim()) ? y.trim().slice(0, 4) : y.trim().toLowerCase());
  const cYear = base(citationYear);
  const rYear = base(referenceYear);
  const cSuffix = citationSuffix?.toLowerCase() || '';
  const rSuffix = referenceSuffix?.toLowerCase() || '';
  
  // Handle special cases. The letter of an undated or forthcoming work decides between an
  // author's several ones as it does for "2019a" and "2019b": "(Merriam-Webster, n.d.b)" was linked
  // to the "n.d.a" entry (0.7.96 review).
  const special = (y: string) => y === 'n.d.' || y === 'in press';
  if (special(cYear) || special(rYear)) {
    if (cYear !== rYear) return 0.5;
    if (cSuffix && rSuffix && cSuffix !== rSuffix) return 0.3;
    // a letter on the citation and none on the entry: to confirm, as for "2020a" against "2020"
    if (cSuffix && !rSuffix) return 0.8;
    return cSuffix === rSuffix ? 0.9 : 0.85;
  }
  
  // Exact year and suffix match
  if (cYear === rYear && cSuffix === rSuffix) return 1.0;
  
  // Exact year, no suffix in citation (acceptable - user might not know suffix)
  if (cYear === rYear && !cSuffix) return 0.95;
  
  // Exact year, different suffix (disambiguation needed)
  if (cYear === rYear && cSuffix && rSuffix && cSuffix !== rSuffix) return 0.3;

  // Exact year, a letter on the citation and none on the entry ("2020a" cited, "2020" listed):
  // the list may have dropped the letter, or hold another of the author's works of that year.
  // Scored as a year that needs confirming (below the exact band), not as a mismatch: it scored
  // 0 before, so the citation read as having no reference while the mirror case linked at 0.95.
  if (cYear === rYear && cSuffix && !rSuffix) return 0.8;
  
  // Year off by 1 (common publication date confusion)
  const cYearNum = parseInt(cYear);
  const rYearNum = parseInt(rYear);
  if (!isNaN(cYearNum) && !isNaN(rYearNum)) {
    if (Math.abs(cYearNum - rYearNum) === 1) return 0.6;
  }
  
  return 0;  // Years don't match
}

/**
 * Match single author citation to reference
 */
function matchSingleAuthor(
  citation: DetectedCitation,
  reference: ParsedReference
): number {
  const citationAuthor = citation.authors[0];
  if (!citationAuthor) return 0;

  // Strip possessive 's from author name
  const rawName = citationAuthor.raw.replace(/'s$/i, '');
  const citationName = citationAuthor.normalized
    ? citationAuthor.normalized.replace(/'s$/i, '')
    : normalizeName(rawName);
  const referenceName = reference.firstAuthorLastNameNormalized ||
    normalizeName(reference.firstAuthorLastName);

  const firstAuthorScore = fuzzyNameMatch(citationName, referenceName);
  if (firstAuthorScore >= 0.8) return firstAuthorScore;

  // Fallback: check if cited author matches any author in the ref (e.g., "Zimmerman's (2005)"
  // where Zimmerman is the second author — common in narrative possessive citations)
  const refNames = reference.allAuthorLastNamesNormalized || [];
  if (refNames.length > 1) {
    const bestOtherScore = Math.max(...refNames.map(rn => fuzzyNameMatch(citationName, rn)));
    if (bestOtherScore >= 0.8) {
      // Penalty for not matching first author (this is typically an imprecise citation)
      return bestOtherScore * 0.85;
    }
  }

  return firstAuthorScore;
}

/**
 * Match two-author citation to reference
 * Reference MUST have exactly 2 authors
 */
function matchTwoAuthors(
  citation: DetectedCitation,
  reference: ParsedReference
): number {
  const cite1 = citation.authors[0];
  const cite2 = citation.authors[1];

  if (!cite1 || !cite2) return 0;

  const citeName1 = cite1.normalized || normalizeName(cite1.raw);
  const citeName2 = cite2.normalized || normalizeName(cite2.raw);

  // Reference must have exactly 2 authors for a two-author citation
  if (reference.authorCount === 2) {
    const refName1 = reference.firstAuthorLastNameNormalized ||
      normalizeName(reference.firstAuthorLastName);
    const refName2 = reference.secondAuthorLastNameNormalized ||
      (reference.secondAuthorLastName ? normalizeName(reference.secondAuthorLastName) : '');

    if (!refName2) return 0.2;

    const score1 = fuzzyNameMatch(citeName1, refName1);
    const score2 = fuzzyNameMatch(citeName2, refName2);

    // Both must match reasonably well
    if (score1 < 0.7 || score2 < 0.7) {
      return Math.min(score1, score2) * 0.5;
    }

    return (score1 + score2) / 2;
  }

  // Fallback for 3+ author refs: check if both cited authors appear anywhere
  // in the ref's author list (common when authors incorrectly omit middle authors)
  if (reference.authorCount >= 3) {
    const refNames = reference.allAuthorLastNamesNormalized || [];
    const score1 = Math.max(...refNames.map(rn => fuzzyNameMatch(citeName1, rn)), 0);
    const score2 = Math.max(...refNames.map(rn => fuzzyNameMatch(citeName2, rn)), 0);
    if (score1 >= 0.8 && score2 >= 0.8) {
      // Slight penalty: this is a citation error (should be "et al." not two names)
      return ((score1 + score2) / 2) * 0.85;
    }
  }

  return 0.2;
}

/**
 * Match et al. citation to reference.
 * A 3+-author reference (or one itself written "et al.") scores on its first author. A
 * two-author reference with the same first author scores only into the suggested band (an
 * author's citation error); a one-author reference is penalised.
 */
function matchEtAl(
  citation: DetectedCitation,
  reference: ParsedReference
): number {
  // Reference must have 3+ authors for et al. — UNLESS the reference list entry
  // is ITSELF written with "et al." (a truncated author list). Harvard / Vancouver
  // / AOM reference lists frequently abbreviate 3+ authors as "Sides J et al.
  // (2019)" / "Grasso MT et al. (2019)", so `parseReferences` reports authorCount=1
  // for them. Applying the <3 penalty (0.2) there rejects a CORRECT match — an
  // in-text "Sides et al. 2019" vs reference "Sides J et al. (2019)" scored 0.396
  // (below the 0.4 suggested threshold) and was dropped, even though first author
  // + year agree exactly. A reference is never abbreviated "et al." for 1-2
  // authors, so "et al." in the reference raw is strong evidence the true count is
  // >=3. (regression testing 2026-06-25 — TC-5: bjps_1 matching 0.622, 49
  // correct et-al matches rejected as no_match.)
  // Only the AUTHOR part counts: "A reply to Hardwicke et al." in a title says nothing about the
  // entry's own author list (cross-model review 2026-10-09; tests/namedCoAuthorDisambiguation.test.ts).
  const referenceIsEtAl = authorListIsCut(reference);

  // Get the first (non-et-al) author from citation
  const citationFirstAuthor = citation.authors.find(a => !a.isEtAl);
  if (!citationFirstAuthor) return 0;

  const citationName = citationFirstAuthor.normalized || normalizeName(citationFirstAuthor.raw);
  const referenceName = reference.firstAuthorLastNameNormalized ||
    normalizeName(reference.firstAuthorLastName);

  const nameScore = fuzzyNameMatch(citationName, referenceName);

  if (reference.authorCount < 3 && !referenceIsEtAl) {
    // "X et al." written for a TWO-author work ("Vallacher et al. (2014)" for "Vallacher &
    // Wegner (2014)") is an author's citation error that still cites that entry. Score it into
    // the SUGGESTED band: 0.3 x name -> (0.21 + 0.3 x yearScore) x 0.9 = 0.459 with an exact
    // year, below the < 0.5 ceiling citationMatching.test.ts keeps for this case, and below 0.40
    // (no_match) when the year is also off. A one-author reference keeps the 0.2 penalty.
    // (v0.7.83; tests/etAlTwoAuthorReference.test.ts — 29 correct links lost in 11 of 62
    // production documents once the platform passed the citation type through.)
    if (reference.authorCount === 2 && nameScore >= 0.8) return nameScore * 0.3;
    return 0.2;
  }

  // A citation that NAMES its co-authors ("Klein, Hegarty, & Fischhoff, 2017") must find them in
  // the reference. Scored on the first author alone, two "Klein (2017)" references tied and list
  // order linked the citation, as `matched`, to a different paper (a consumer-side multi-document run
  // 2026-09-28; tests/namedCoAuthorDisambiguation.test.ts). A reference missing a named co-author
  // drops to the SUGGESTED band, like the two-author citation-error case above. Skipped when the
  // reference's own author list is truncated ("et al." in the entry), which cannot list them.
  // At least HALF must be found, not all: a reference parse can lose a co-author ("Borsboom, D.,
  // van der Maas, H. L." in chen_2021_jesp), and requiring every one demoted that correct link.
  // Every wrong link this rule fixed had at most 1 of its named co-authors in the wrong reference.
  const namedCoAuthors = citation.authors.filter(a => !a.isEtAl).slice(1);
  const refCoAuthors = (reference.allAuthorLastNamesNormalized || []).slice(1);
  if (namedCoAuthors.length > 0 && !referenceIsEtAl && refCoAuthors.length > 0) {
    const found = namedCoAuthors.filter(a => {
      const n = a.normalized || normalizeName(a.raw);
      return refCoAuthors.some(rn => fuzzyNameMatch(n, rn) >= 0.8);
    }).length;
    if (found * 2 < namedCoAuthors.length) return nameScore * 0.3;
  }

  // Rank references that share the first author and year by POSITIONAL co-author agreement:
  // "Tao, Tamura, Mello, et al. 2020" names Tamura second and Mello third, which "Tao, Tamura,
  // Mello, Kumar" fits and "Tao, Tamura, Kumar" does not, though both contain Tamura. A
  // reference written "et al." is compared on the names it does list ("Sung W, Tucker AE, et
  // al."). A full agreement keeps the old score; each disagreeing position costs at most 3%,
  // a tie-break that cannot move a link across the matched / suggested thresholds by itself.
  // Before 0.7.91 such references tied and list order picked the link.
  if (namedCoAuthors.length > 0 && refCoAuthors.length > 0) {
    // Same position: full credit; elsewhere in the list (a co-author lost by the reference
    // parser shifts every later one): half credit (consult 2026-12-02, finding 8).
    const agree = namedCoAuthors.reduce((sum, a, i) => {
      const n = a.normalized || normalizeName(a.raw);
      const rn = refCoAuthors[i];
      if (rn !== undefined && fuzzyNameMatch(n, rn) >= 0.8) return sum + 1;
      return refCoAuthors.some((r) => fuzzyNameMatch(n, r) >= 0.8) ? sum + 0.5 : sum;
    }, 0);
    return nameScore * 0.95 * (0.97 + 0.03 * (agree / namedCoAuthors.length));
  }

  // Boost score slightly for having correct author count structure
  return nameScore * 0.95;
}

/** Every lowercase word of a name, punctuation dropped. */
function orgNameWordsAll(name: string): string[] {
  return name.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
}

/** The lowercase words of an organisation name, punctuation dropped, one-letter words left out. */
function orgNameWords(name: string): string[] {
  return name.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 1);
}

// Words that say what kind of body an organisation is, or join its name, and so tell two bodies
// apart from nothing: "National Center for Education Statistics" and "National Center for Health
// Statistics" differ only in "education" and "health".
// Words that join an organisation's name and carry no letter of its abbreviation, or one.
const ORG_JOIN_WORDS = new Set(['the', 'of', 'for', 'and', 'on', 'in', 'to', 'at', 'de', 'des', 'du', 'la', 'le', 'der', 'die', 'und', 'fur', 'für']);

const ORG_KIND_WORDS = new Set([
  ...ORG_JOIN_WORDS,
  'royal', 'general',
  'research', 'center', 'centre', 'centers', 'centres', 'institute', 'institutes', 'institution', 'association', 'society',
  'organization', 'organisation', 'office', 'bureau', 'department', 'ministry', 'agency', 'administration', 'council',
  'commission', 'committee', 'board', 'foundation', 'fund', 'trust', 'service', 'services', 'authority', 'university', 'college', 'academy', 'academies', 'group', 'network', 'union',
  'federation', 'program', 'programme', 'project', 'company', 'corporation', 'inc', 'ltd', 'llc', 'co', 'division', 'unit',
]);

// A two-letter abbreviation could stand for almost any pair of words ("UK": the United Kingdom,
// the University of Kentucky), so it stands only for the body it is known to name (0.7.96 review).
const TWO_LETTER_EXPANSIONS: Record<string, string[]> = {
  us: ['united', 'states'],
  uk: ['united', 'kingdom'],
  eu: ['european', 'union'],
  un: ['united', 'nations'],
};

/** Words printed in capitals ("NIH", "US", "U.S." as "us"): only these may stand for initials. */
function capitalisedTokens(name: string): Set<string> {
  return new Set((name.replace(/\./g, '').match(/(?<!\p{L})\p{Lu}{2,}(?!\p{L})/gu) || []).map((t) => t.toLowerCase()));
}

/**
 * An abbreviation stands for a run of the other name's words when its letters are, in order, the
 * initials of that run, skipping joining words and allowing a word or two without a letter:
 * "NIH" for "National Institutes of Health", "NICHD" for "National Institute of Child Health and
 * Human Development" (0.7.96).
 */
function abbreviatesRun(abbrev: string, words: string[], wholeName: boolean): boolean {
  if (abbrev.length <= 2) {
    const expansion = TWO_LETTER_EXPANSIONS[abbrev];
    if (!expansion) return false;
    const at = words.findIndex((_w, i) => expansion.every((e, k) => words[i + k] === e));
    return at >= 0 && (!wholeName || (at === 0 && words.length === expansion.length));
  }
  // An abbreviation printed alone stands for the whole other name: "APA" is not the "American
  // Psychological Association Task Force on Statistical Inference" (0.7.96 review). The words after
  // its last letter may only say what kind of body it is ("DPP" for the "Diabetes Prevention
  // Program Research Group") or be one word joined by "and", added to a name after its abbreviation
  // was fixed ("CDC" for the "Centers for Disease Control and Prevention").
  const tailAllowed = (j: number): boolean => {
    const tail = words.slice(j);
    if (tail.every((w) => ORG_KIND_WORDS.has(w))) return true;
    return tail.length === 2 && tail[0] === 'and';
  };
  // A joining word gives its letter or none ("DOJ" and "NIH" alike), and both readings are tried:
  // taking the letter greedily let the "and" of "National Institute on Alcohol Abuse and
  // Alcoholism" use up the last A of "NIAAA" (0.7.96 corpus comparison). At most two other words
  // go without a letter.
  const fits = (k: number, j: number, skipped: number): boolean => {
    if (skipped > 2) return false;
    if (k === abbrev.length) return !wholeName || tailAllowed(j);
    if (j >= words.length) return false;
    const w = words[j];
    if (w[0] === abbrev[k] && fits(k + 1, j + 1, skipped)) return true;
    return fits(k, j + 1, ORG_JOIN_WORDS.has(w) ? skipped : skipped + 1);
  };
  for (let i = 0; i < words.length; i++) {
    if (ORG_JOIN_WORDS.has(words[i]) || words[i][0] !== abbrev[0]) continue;
    if (wholeName && words.slice(0, i).some((w) => !ORG_JOIN_WORDS.has(w))) break;
    if (fits(1, i + 1, 0)) return true;
  }
  return false;
}

function sameOrgByNamingWords(a: string, b: string): boolean {
  const wa = orgNameWords(a);
  const wb = orgNameWords(b);
  const na = wa.filter((w) => !ORG_KIND_WORDS.has(w));
  const nb = wb.filter((w) => !ORG_KIND_WORDS.has(w));
  if (na.length === 0 || nb.length === 0) return false;
  const aShort = na.length <= nb.length;
  const [short, longAll] = aShort ? [na, wb] : [nb, wa];
  const shortName = aShort ? a : b;
  const caps = capitalisedTokens(shortName);
  // The shorter name is an abbreviation and nothing else ("NIH", "U.S.").
  const abbreviationOnly = (aShort ? wa : wb).filter((w) => !ORG_JOIN_WORDS.has(w)).length === 1 && caps.size === 1;
  return short.every((w) => longAll.includes(w) || (caps.has(w) && abbreviatesRun(w, longAll, abbreviationOnly)));
}

/**
 * Match group/organization author citation to reference
 */
function matchGroupAuthor(
  citation: DetectedCitation,
  reference: ParsedReference
): number {
  // Check if reference is a group author; if not, check if the citation org name
  // appears in the reference first author (handles undetected orgs like "Instituto Brasileiro ... (IBGE)")
  if (!reference.isGroupAuthor) {
    // As whole words: "who" inside "Whorton" and "un" inside "Dunning" are not the organisation,
    // and read as a substring they linked "(WHO, 2020)" to a person's work (2026-12-22 review).
    const citWords = orgNameWordsAll(citation.authors[0]?.raw || '');
    const refWords = orgNameWordsAll(reference.firstAuthorLastName || '');
    if (citWords.length > 0 && citWords.length <= refWords.length && isRunOfWords(citWords, refWords)) {
      return 0.9; // org abbreviation found in ref first author
    }
    // The entry's author may still be an organisation the parser did not mark as one. Then the name
    // is compared as below: in one spelling ("Program" / "Programme"), or as printed initials that
    // stand for the WHOLE name ("UN" for "United Nations", not for "United Nations Development
    // Programme"). A person's surname spells out nothing ("VDB" is not "van der Berg, B.").
    const listed = orgIdentityWords(reference.firstAuthorLastName || '');
    const cited = orgIdentityWords(citation.authors[0]?.raw || '');
    if (listed.length >= 2) {
      if (cited.join(' ') === listed.join(' ')) return 0.95;
      if (cited.length >= 2 && cited.length <= listed.length && isRunOfWords(cited, listed)) return 0.9;
      const caps = capitalisedTokens(citation.authors[0]?.raw || '');
      if (authorStandsAlone(reference) && cited.length === 1 && caps.has(cited[0]) && abbreviatesRun(cited[0], listed, true)) return 0.9;
    }
    // The organisation name elsewhere in an entry (publisher, title, "Retrieved from") is no
    // evidence of authorship: accepting it linked "Pew Research Center (2015)" to another
    // author's 2015 paper published by Pew (release corpus comparison, 0.7.95).
    return 0.1;
  }
  
  const citationOrg = citation.authors[0];
  if (!citationOrg) return 0;
  
  const citationOrgName = citationOrg.raw;
  const citationOrgAbbrev = citationOrg.abbreviation;
  
  const referenceOrgName = reference.groupName;
  const referenceOrgAbbrev = reference.groupAbbreviation;
  
  // One abbreviation can stand for two bodies ("APA": the American Psychological and the American
  // Psychiatric Association). When both sides print the full name, the names decide, not the
  // abbreviation they share (0.7.96).
  const isAbbrevOnly = (name: string | undefined, abbrev: string | undefined): boolean =>
    !name || (!!abbrev && normalizeName(name) === normalizeName(abbrev));
  const bothFull = !isAbbrevOnly(citationOrgName, citationOrgAbbrev) && !isAbbrevOnly(referenceOrgName, referenceOrgAbbrev);

  // Check abbreviation match
  if (citationOrgAbbrev && referenceOrgAbbrev && !bothFull) {
    if (citationOrgAbbrev.toUpperCase() === referenceOrgAbbrev.toUpperCase()) {
      return 1.0;
    }
  }
  
  // Check if citation abbreviation matches known full name. Not when both sides print a full
  // name: the abbreviation's known names include other bodies ("APA": Psychological and
  // Psychiatric), and this lookup linked a citation of one to the other at 1.0, past the guard
  // above (2026-12-22 review). The names themselves decide, below.
  if (citationOrgAbbrev && referenceOrgName && !bothFull) {
    const knownFullNames = getOrganizationFullName(citationOrgAbbrev);
    if (knownFullNames) {
      for (const fullName of knownFullNames) {
        if (normalizeName(fullName) === normalizeName(referenceOrgName)) {
          return 1.0;
        }
      }
    }
  }
  
  // Check if citation full name matches reference
  if (citationOrgName && referenceOrgName) {
    const score = fuzzyNameMatch(citationOrgName, referenceOrgName);
    if (score > 0.8) return score;
    // the same words in British and in American spelling ("National Defence Research Centre")
    const citedWords = orgIdentityWords(citationOrgName).join(' ');
    if (citedWords && citedWords === orgIdentityWords(referenceOrgName).join(' ')) return 0.95;

    // Word overlap matching for org names: "US Census Bureau" vs "United States Census Bureau"
    // Punctuation is no part of a word: "Psychiatric Association, A" shares "association" (0.7.95).
    // Only the words that name THIS body count: "Pew Research Center" and "Consumer Reports
    // National Research Center" share "research center" and nothing else, and are two bodies
    // (release corpus comparison, 0.7.96). Every naming word of the shorter name must be in the
    // other, written out or as initials ("US" for "United States").
    if (sameOrgByNamingWords(citationOrgName, referenceOrgName)) return 0.9;
  }
  
  // Check if citation name matches reference abbreviation via lookup
  if (citationOrgName && !citationOrgAbbrev && !bothFull) {
    const lookupAbbrev = ORG_FULL_TO_ABBREV[citationOrgName.toLowerCase()];
    if (lookupAbbrev && referenceOrgAbbrev) {
      if (lookupAbbrev.toUpperCase() === referenceOrgAbbrev.toUpperCase()) {
        return 0.95;
      }
    }
  }

  // Check if citation name is itself a known abbreviation (e.g., "US Census Bureau" → "United States Census Bureau")
  if (citationOrgName && referenceOrgName) {
    const knownFullNames = getOrganizationFullName(citationOrgName);
    if (knownFullNames) {
      for (const fullName of knownFullNames) {
        if (normalizeName(fullName) === normalizeName(referenceOrgName)) {
          return 1.0;
        }
      }
    }
    // Also check reverse: ref name is the abbreviation, citation name is the full form
    const refLookupFullNames = getOrganizationFullName(referenceOrgName || '');
    if (refLookupFullNames) {
      for (const fullName of refLookupFullNames) {
        if (normalizeName(fullName) === normalizeName(citationOrgName)) {
          return 1.0;
        }
      }
    }
  }

  return 0;
}

/** Year scores from here up are an agreement (same year; "n.d." / "in press" on both sides). */
const EXACT_YEAR_SCORE = 0.85;

/** The entry up to its title: "A reply to Hardwicke et al." in a title says nothing about the authors. */
function textBeforeTitle(reference: ParsedReference): string {
  const raw = reference.raw || '';
  const titleAt = reference.title ? raw.indexOf(reference.title) : -1;
  return titleAt > 0 ? raw.slice(0, titleAt) : raw;
}

/** True when the entry's own author list ends in "et al.". */
function authorListIsCut(reference: ParsedReference): boolean {
  return /\bet\s+al\b\.?/i.test(textBeforeTitle(reference));
}

/** True when the surname stands as a whole word before the entry's title and year. */
function printedAmongAuthors(surname: string, reference: ParsedReference): boolean {
  const authors = textBeforeTitle(reference).split(/\b(?:1[89]|20)\d{2}/)[0];
  const words = (text: string) => ` ${normalizeName(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  const name = words(surname);
  return name.trim() !== '' && words(authors).includes(name);
}

/**
 * True when the citation's surnames are the reference's own, not merely similar ones. A
 * one-author or "et al." citation names the entry's FIRST author (a later author's name is a
 * tolerance: "(Wang, 2020)" is not certainly "Wong & Wang (2020)"), a two-author citation names
 * both and one of them is the first author, and every co-author a longer citation prints is in the
 * entry, unless the entry itself is cut short with "et al.". Two organisations that both print a full name agree when the names are the same, or when
 * one is the other written shorter or with initials, British and American spelling read alike ("US
 * Census Bureau" for "United States Census Bureau", "Department of Health" for "Department of Health and Human Services": every word that
 * names the shorter one is in the longer). They do not agree when a naming word differs
 * ("National Institute of Mental Health" is not "... of Dental Health", which only a similar
 * spelling links). An abbreviation against a name is decided by `matchGroupAuthor`.
 */
function namesAgreeExactly(citation: DetectedCitation, reference: ParsedReference): boolean {
  if (citation.type === 'group' || citation.type === 'group_full') {
    const cited = citation.authors[0];
    const citedWords = orgIdentityWords(cited?.raw ?? '');
    const listedWords = orgIdentityWords(reference.groupName ?? reference.firstAuthorLastName ?? '');
    const citedIsAbbrev = !!cited?.abbreviation && normalizeName(cited.raw) === normalizeName(cited.abbreviation);
    if (citedWords.length >= 2 && listedWords.length >= 2 && !citedIsAbbrev) {
      return citedWords.join(' ') === listedWords.join(' ')
        || sameOrgByNamingWords(cited?.raw ?? '', reference.groupName ?? reference.firstAuthorLastName ?? '');
    }
    return true;
  }
  const named = citation.authors.filter((a) => !a.isEtAl);
  if (named.length === 0) return false;
  const refNames = reference.allAuthorLastNames?.length ? reference.allAuthorLastNames : [reference.firstAuthorLastName];
  const isFirst = (a: ParsedCitationAuthorLike) => sameSurname(a.raw, reference.firstAuthorLastName);
  const isAny = (a: ParsedCitationAuthorLike) => refNames.some((r) => sameSurname(a.raw, r));
  switch (citation.type) {
    case 'et_al':
      // An entry cut short with "et al." cannot list them all; a name the author parse lost still
      // stands in the entry's own author text (tests/namedCoAuthorDisambiguation.test.ts).
      return isFirst(named[0])
        && (authorListIsCut(reference) || named.slice(1).every((a) => isAny(a) || printedAmongAuthors(a.raw, reference)));
    case 'two_authors':
      return named.length >= 2 && isAny(named[0]) && isAny(named[1]) && named.some(isFirst);
    default:
      return isFirst(named[0]);
  }
}
type ParsedCitationAuthorLike = { raw: string };

/**
 * The initials of a printed given name, accents folded: "J.-P." and "Jean-Pierre" are j, p. Letters
 * printed together without stops can be initials or a short name ("JA", "AMY"), so only the first
 * counts. Lowercase words (a particle: "C. van den") have none.
 */
function initialLetters(given: string | undefined): string[] {
  return ((given ?? '').normalize('NFC').match(/\p{Lu}[\p{L}\p{M}'\u2019]*/gu) ?? [])
    .map((word) => [...word][0])
    .map((letter) => normalizeName(letter).charAt(0) || letter.toLowerCase());
}

/** `short` is `long` with some letters left out. */
function isSubsequence(short: string[], long: string[]): boolean {
  let at = 0;
  for (const letter of long) if (at < short.length && letter === short[at]) at++;
  return at === short.length;
}

/**
 * Two printed given names that cannot be one person's: another first initial, or a later one that
 * the other does not have ("J. M." / "J. A."). One left out is no contradiction ("J." / "J. A.",
 * "J. M." / "J. A. M."), and neither is a name printed without any.
 */
function givenNamesContradict(a: string | undefined, b: string | undefined): boolean {
  const x = initialLetters(a);
  const y = initialLetters(b);
  if (x.length === 0 || y.length === 0) return false;
  return x[0] !== y[0] || !(isSubsequence(x, y) || isSubsequence(y, x));
}

/** An initial of two letters is a romanised one, and "Yu." is also written "Y.", "I." or "J.". */
const ROMANISED_INITIAL = /(?:^|[^\p{L}])\p{Lu}\p{Ll}\./u;

/** One of the entry's given names is that of a citation that prints a given name before the initial ("Tanya L."). */
function fitsGivenName(cited: { givenName?: string; initials?: string }, against: Array<string | undefined>): boolean {
  return !cited.givenName || against.some((given) => !givenNamesContradict(`${cited.givenName} ${cited.initials}`, given));
}

/**
 * Whether the initials printed with a cited author contradict the entry's. `yes`: another person.
 * `unsure`: they differ, but the text cannot tell whose they are (`initialsUncertain`: "vitamin D.
 * Smith (2020)"), how the name is romanised, or two authors of one surname are listed in the other
 * order; that ranks entries and does not stop a match. `less`: the entry has the cited initials, and
 * not the given name that seems to be printed before them ("Tanya L. Smith" against "Smith, L."):
 * ranked between the two, because the word before can also be no name ("In Europe C. Smith (2020)").
 * The first cited author is the entry's first author, except in a two-author citation, where the
 * two can be cited in the other order; any other is compared with the entry's authors of that
 * surname.
 */
function initialsConflict(citation: DetectedCitation, reference: ParsedReference): 'yes' | 'unsure' | 'less' | 'no' {
  const listed = reference.authors ?? [];
  let result: 'unsure' | 'less' | 'no' = 'no';
  for (const [i, cited] of citation.authors.entries()) {
    if (cited.isEtAl || !cited.initials) continue;
    const sameName = i === 0 && citation.type !== 'two_authors' ? [] : listed.filter((r) => sameSurname(cited.raw, r.lastName));
    const against = (sameName.length > 0 || i > 0 ? sameName : listed.slice(0, 1)).map((r) => r.initials || r.firstName);
    if (against.length === 0) continue;
    if (!against.every((given) => givenNamesContradict(cited.initials, given))) {
      // "(Z. P. Neal & Neal, 2013)": of two entries by the same two people, the one in that order comes first
      const place = citation.type === 'two_authors' ? listed[i] : undefined;
      if (result === 'no' && !fitsGivenName(cited, against)) result = 'less';
      if (place && sameSurname(cited.raw, place.lastName) && givenNamesContradict(cited.initials, place.initials || place.firstName)) result = 'unsure';
      continue;
    }
    if (cited.givenName && fitsGivenName(cited, against)) continue;
    if (!cited.initialsUncertain && ![cited.initials, ...against].some((given) => ROMANISED_INITIAL.test(given ?? ''))) return 'yes';
    result = 'unsure';
  }
  return result;
}

/** The entry's author is printed alone before the year, as an organisation is: no initials or given name follow it. */
function authorStandsAlone(reference: ParsedReference): boolean {
  const entry = (reference.raw || '').trim();
  const author = (reference.firstAuthorLastName || '').trim();
  return author !== '' && entry.startsWith(author) && /^[\s.,]*(?:[([]|\d{4}|n\.\s*d)/i.test(entry.slice(author.length));
}

/** The cited organisation is the entry's whole author: the same name, or an abbreviation that stands for all of it. */
function namesWholeOrganisation(citation: DetectedCitation, reference: ParsedReference): boolean {
  if (!reference.isGroupAuthor && !authorStandsAlone(reference)) return false;
  const raw = citation.authors[0]?.raw ?? '';
  const cited = orgIdentityWords(raw);
  const listed = orgIdentityWords(reference.groupName ?? reference.firstAuthorLastName ?? '');
  if (cited.length === 0) return false;
  return cited.join(' ') === listed.join(' ')
    || (cited.length === 1 && listed.length >= 2 && capitalisedTokens(raw).has(cited[0]) && abbreviatesRun(cited[0], listed, true));
}

/**
 * How the entry carries the cited names. `whole`: each of them is the whole name of one of its
 * authors, not only a word of it ("Berg" is a word of "van der Berg"). `fits`: it also agrees with
 * everything else the citation prints: each name at its place, the number of authors, the initial.
 * Only an entry that fits may set aside another, and only one that is not whole.
 */
function nameFit(citation: DetectedCitation, reference: ParsedReference | null | undefined): { whole: boolean; fits: boolean } {
  if (!reference) return { whole: false, fits: false };
  if (citation.type === 'group' || citation.type === 'group_full') {
    const whole = namesWholeOrganisation(citation, reference);
    return { whole, fits: whole };
  }
  const closed = (name: string | undefined) => surnameWords((name ?? '').replace(/['\u2019]s$/i, '')).join('');
  const named = citation.authors.filter((a) => !a.isEtAl).map((a) => closed(a.raw));
  const listed = (reference.allAuthorLastNames?.length ? reference.allAuthorLastNames : [reference.firstAuthorLastName]).map(closed);
  const whole = named.length > 0 && named.every((n) => n !== '' && listed.includes(n));
  const fitsCount = citation.type === 'et_al'
    ? reference.authorCount >= 3 || authorListIsCut(reference)
    : reference.isGroupAuthor || reference.authorCount === named.length;
  return { whole, fits: whole && fitsCount && initialsConflict(citation, reference) === 'no' && named.every((n, i) => n === listed[i]) };
}

/** One word in American spelling, so that "Organisation" / "Organization", "Behavioural" / "Behavioral" and "Centre" / "Center" are one word. */
function foldSpelling(word: string): string {
  return word
    .replace(/is(?=(?:e|ed|er|ers|es|ing|ation|ations|ational)$)/, 'iz')
    .replace(/(?<=(?:behavi|lab|harb|neighb|col|hon|fav))our/, 'or')
    .replace(/^centre(s?)$/, 'center$1')
    .replace(/^defence$/, 'defense')
    .replace(/^programme(s?)$/, 'program$1');
}

/** The words that identify an organisation: bracketed asides, "the" and punctuation dropped, accents folded, "&" read as "and", spelling folded. */
function orgIdentityWords(name: string): string[] {
  return normalizeName(name.replace(/[([][^)\]]*[)\]]/g, ' ').replace(/&/g, ' and '))
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && w !== 'the')
    .map(foldSpelling);
}

/**
 * Calculate match score based on citation type
 */
function calculateMatchScore(
  citation: DetectedCitation,
  reference: ParsedReference
): MatchScore {
  // Step 1: Year match (important but not eliminating)
  const yearScore = matchYear(
    citation.year,
    citation.yearSuffix,
    reference.year,
    reference.yearSuffix
  );
  
  // If years completely don't match, reduce but don't eliminate
  if (yearScore < 0.3) {
    return {
      total: yearScore * 0.3,
      method: 'year_mismatch',
      details: { authorScore: 0, yearScore }
    };
  }
  
  // Step 2: Match based on citation type
  let authorScore = 0;
  let method = 'unknown';
  let typeValidation = true;
  
  switch (citation.type) {
    case 'single':
      authorScore = matchSingleAuthor(citation, reference);
      method = 'single_author';
      // A one-author citation fits a one-author reference best. A 1% tie-break, so of "Lee
      // (2015)" and "Lee & Park (2015)" the first wins, not whichever is listed first (0.7.91).
      if (reference.authorCount > 1 && !reference.isGroupAuthor) authorScore *= 0.99;
      break;
      
    case 'two_authors':
      authorScore = matchTwoAuthors(citation, reference);
      method = 'two_authors';
      // Type validation: 2 authors ideal, but 3+ can match if both cited names appear
      typeValidation = reference.authorCount === 2 || (reference.authorCount >= 3 && authorScore > 0.6);
      break;
      
    case 'et_al':
      authorScore = matchEtAl(citation, reference);
      method = 'et_al';
      // Type validation: reference should have 3+ authors
      typeValidation = reference.authorCount >= 3;
      break;
      
    case 'group':
    case 'group_full':
      authorScore = matchGroupAuthor(citation, reference);
      method = 'group_author';
      // Type validation: reference should be a group author
      typeValidation = reference.isGroupAuthor;
      break;
      
    case 'secondary':
      // For secondary sources, match the secondary (citing) author
      authorScore = matchSingleAuthor(citation, reference);
      method = 'secondary_source';
      break;
      
    case 'multiple':
      // Multiple citations are split, so this shouldn't happen often
      authorScore = matchSingleAuthor(citation, reference);
      method = 'multiple';
      break;
      
    default:
      // Fallback to single author matching
      authorScore = matchSingleAuthor(citation, reference);
      method = 'fallback';
  }
  
  // Initials written with an author ("Wang G. et al.") tell apart two references whose authors
  // share a surname (APA 8.20). A 3% tie-break: of "Wang, C." and "Wang, G." the one with the
  // cited initial wins, not whichever is listed first (0.7.94). A reference with no initials or
  // given name parsed is not penalised. An entry they contradict is another person's work, so it
  // is never an exact agreement either, also when it is the only candidate; where the text cannot
  // decide (`unsure`) the tie-break is all there is.
  const conflict = initialsConflict(citation, reference);
  if (conflict !== 'no') authorScore *= conflict === 'less' ? 0.985 : 0.97;

  // Combine scores: 70% author, 30% year
  const total = (authorScore * 0.7) + (yearScore * 0.3);
  
  // Apply small penalty if type validation fails
  const adjustedTotal = typeValidation ? total : total * 0.9;
  
  return {
    total: adjustedTotal,
    method,
    details: {
      authorScore,
      yearScore,
      typeValidation,
      // judged only for a pair that can be reported (every citation is scored against every entry)
      exactAgreement: adjustedTotal >= MATCHING_CONFIG.SUGGESTED_MATCH_THRESHOLD && yearScore >= EXACT_YEAR_SCORE && conflict !== 'yes' && namesAgreeExactly(citation, reference),
    }
  };
}

/**
 * Match a single citation to all references
 * Returns sorted list of matches with confidence scores
 */
export function matchCitationToReferences(
  citation: DetectedCitation,
  references: ParsedReference[]
): MatchResult[] {
  const results: MatchResult[] = [];
  
  for (const reference of references) {
    const score = calculateMatchScore(citation, reference);
    
    if (score.total > MATCHING_CONFIG.MIN_SCORE_THRESHOLD) {
      results.push({
        citation,
        reference,
        confidence: score.total,
        status: 'no_match', // Will be set below
        matchMethod: score.method,
        matchDetails: score.details
      });
    }
  }
  
  // Sort by confidence descending
  results.sort((a, b) => b.confidence - a.confidence);
  
  // If no matches found
  if (results.length === 0) {
    return [{
      citation,
      reference: null,
      confidence: 0,
      status: 'no_match'
    }];
  }
  
  // Determine status for best match

  // Check for ambiguity (multiple high-scoring matches). When the best candidate agrees exactly
  // (the cited surname and year are its own), a candidate that only resembles the citation is no
  // rival: "(Wang, 2020)" with "Wang (2020)" and "Wong (2020)" both listed read `ambiguous`
  // because the one-edit neighbour scored within 0.1 of the exact entry (2026-12-22 review).
  // Among exact candidates, an entry that carries the whole cited name outranks one that only
  // contains it: "(Martinez, 2020)" with "Martinez (2020)" and "Martinez-Escudero (2020)" listed.
  const isExact = (m: MatchResult) => m.matchDetails?.exactAgreement === true;
  const isWhole = (m: MatchResult) => isExact(m) && nameFit(citation, m.reference).fits;
  const wholeAt = results.findIndex((m) => isWhole(m)
    && (results[0].confidence - m.confidence) < MATCHING_CONFIG.AMBIGUOUS_SCORE_DIFFERENCE);
  if (wholeAt > 0 && isExact(results[0]) && !isWhole(results[0])) results.unshift(...results.splice(wholeAt, 1));
  const bestMatch = results[0];
  const bestIsExact = isExact(bestMatch);
  const bestIsWhole = isWhole(bestMatch);
  const ambiguousMatches = results
    .slice(1)
    .filter(m => (bestMatch.confidence - m.confidence) < MATCHING_CONFIG.AMBIGUOUS_SCORE_DIFFERENCE)
    .filter(m => !bestIsExact || isExact(m))
    .filter(m => !bestIsWhole || nameFit(citation, m.reference).whole)
    .slice(0, 3);

  // Same-key-ambiguity guard (2026-05-26 cycle-1 chen spot check): when the
  // ambiguous alternatives share the SAME (first-author, year, yearSuffix)
  // as bestMatch, the ambiguity is unresolvable from the citation alone —
  // both candidate references have identical disambiguating anchors (e.g.
  // two "Fischhoff (1975)" entries in the reference list with no a/b
  // suffix). Citelink picks the highest-confidence one and marks it
  // 'matched' rather than 'ambiguous'; the alternativeMatches list is
  // still populated so downstream tools can see the duplicates. Without
  // this guard, 21/21 (Fischhoff, 1975) detections in chen_2021_jesp
  // scored as no-match purely because the reference list had two same-
  // (author, year) entries with no suffix to break the tie. When suffixes
  // DO differ (e.g. 2020a vs 2020b) the ambiguity IS real — the original
  // 'ambiguous' status is preserved.
  // The key is the whole normalised surname. It was its first 8 a-z letters, so "Alexanderson"
  // and "Alexanderov", "Papadopoulos" and "Papadopoulou", two organisations starting "American",
  // and any two names without a-z letters shared a key and were never `ambiguous`.
  const authorKey = (r: ParsedReference | null | undefined) => normalizeName(String(r?.firstAuthorLastName ?? '')).replace(/\s+/g, '');
  const bestAuthorKey = authorKey(bestMatch.reference);
  const bestYearKey = String(bestMatch.reference?.year ?? '').match(/\d{4}/)?.[0] ?? '';
  const bestSuffixKey = String(bestMatch.reference?.yearSuffix ?? '').toLowerCase();
  // On the et-al -> TWO-author path (v0.7.83) the SECOND author is part of the key as well
  // (cross-model review 2026-09-25): "Smith et al. (2020)" against both "Smith & Jones (2020)" and
  // "Smith & Brown (2020)" is a real ambiguity between two works and must not be resolved by
  // list order. It is deliberately NOT applied everywhere: widened to every citation it turned the
  // chen_2021_jesp "(Fischhoff, 1975)" duplicate resolution back into ambiguity and cost 30 correct
  // gold links (234 -> 204; collabra 146 -> 140).
  const onTwoAuthorPath = citation.type === 'et_al' && bestMatch.reference?.authorCount === 2 &&
    !/\bet\s+al\b/i.test(bestMatch.reference?.raw || '');
  const secondKey = (r: ParsedReference | null | undefined) => onTwoAuthorPath
    ? normalizeName(String(r?.secondAuthorLastName ?? '')).replace(/\s+/g, '')
    : '';
  const bestSecondKey = secondKey(bestMatch.reference);
  const allSameKey = ambiguousMatches.length > 0 && ambiguousMatches.every(m => {
    const ak = authorKey(m.reference);
    const yk = String(m.reference?.year ?? '').match(/\d{4}/)?.[0] ?? '';
    const sk = String(m.reference?.yearSuffix ?? '').toLowerCase();
    return ak === bestAuthorKey && yk === bestYearKey && sk === bestSuffixKey && secondKey(m.reference) === bestSecondKey;
  });

  if (bestMatch.confidence >= MATCHING_CONFIG.AUTO_MATCH_THRESHOLD) {
    // An entry that rests on a tolerance is no candidate at the auto-match level, best or alternative.
    const capped = (m: MatchResult) => m.matchDetails?.exactAgreement === true
      ? m.confidence : Math.min(m.confidence, MATCHING_CONFIG.AUTO_MATCH_THRESHOLD - 0.01);
    if (ambiguousMatches.length > 0 && !allSameKey) {
      bestMatch.status = 'ambiguous';
      bestMatch.confidence = capped(bestMatch);
      bestMatch.alternativeMatches = ambiguousMatches.map(m => ({
        reference: m.reference!,
        confidence: capped(m)
      }));
    } else {
      // Only an exact agreement is `matched`. A link that rests on a tolerance (a similar
      // surname, a year one off, another year letter) is a suggestion to confirm: reported as
      // `matched`, it hid a missing reference behind a different work ("(Wang, 2019)" linked to
      // "Wong (2020)" at 0.81). The confidence is capped just under the auto-match threshold so
      // that status and confidence tell one story.
      if (bestIsExact) {
        bestMatch.status = 'matched';
      } else {
        bestMatch.status = 'suggested';
        bestMatch.confidence = capped(bestMatch);
      }
      if (allSameKey) {
        bestMatch.alternativeMatches = ambiguousMatches.map(m => ({
          reference: m.reference!,
          confidence: capped(m)
        }));
      }
    }
  } else if (bestMatch.confidence >= MATCHING_CONFIG.SUGGESTED_MATCH_THRESHOLD) {
    if (ambiguousMatches.length > 0 && !allSameKey) {
      bestMatch.status = 'ambiguous';
      bestMatch.alternativeMatches = ambiguousMatches.map(m => ({
        reference: m.reference!,
        confidence: m.confidence
      }));
    } else {
      bestMatch.status = 'suggested';
      if (allSameKey) {
        bestMatch.alternativeMatches = ambiguousMatches.map(m => ({
          reference: m.reference!,
          confidence: m.confidence
        }));
      }
    }
  } else {
    bestMatch.status = 'no_match';
  }
  
  return [bestMatch];
}

/**
 * Match numeric citations to references by position/list number
 */
function matchNumericCitation(
  citation: DetectedCitation,
  references: ParsedReference[],
): MatchResult[] {
  const numbers: number[] = (citation as any).citationNumbers || [];
  if (numbers.length === 0) {
    return [{ citation, reference: null, confidence: 0, status: 'no_match' }];
  }

  // Build map: reference list number → reference. Position stands in for a number only in a
  // list that printed none; once `reconcileListNumbering` marked an entry's number as lost, a
  // position would link to the wrong work, so those numbers are 'unverifiable' instead.
  const numberingLost = references.some((ref) => ref.listNumberLost);
  // Every entry under each number. A number printed on two entries names both; the later one
  // used to win silently, at confidence 1. A printed number outranks a position: an unnumbered
  // entry stands at its position only where no entry prints that number.
  const printedByNumber = new Map<number, ParsedReference[]>();
  const positionByNumber = new Map<number, ParsedReference>();
  references.forEach((ref, idx) => {
    if (ref.listNumberLost) return;
    if (ref.listNumber === undefined || ref.listNumber === null) {
      positionByNumber.set(idx + 1, ref);
      return;
    }
    const list = printedByNumber.get(ref.listNumber);
    if (list) list.push(ref);
    else printedByNumber.set(ref.listNumber, [ref]);
  });
  const refsByNumber = new Map<number, ParsedReference[]>(printedByNumber);
  for (const [num, ref] of positionByNumber) if (!refsByNumber.has(num)) refsByNumber.set(num, [ref]);

  // Cap to the maximum reference number to avoid inflated no_match counts
  // from range citations like [64-102] when only 39 refs exist
  // With lost numbers the list is longer than its known keys: cap at the entry count instead.
  const maxRefNum = Math.max(...Array.from(refsByNumber.keys()), numberingLost ? references.length : 0, 0);

  const results: MatchResult[] = [];
  for (const num of numbers) {
    // Skip numbers clearly beyond the reference list — these would all be
    // no_match and would inflate the unmatched count misleadingly
    if (maxRefNum > 0 && num > maxRefNum) continue;

    const candidates = refsByNumber.get(num) ?? [];
    const ref = candidates[0];
    if (candidates.length > 1) {
      // The number names more than one entry: which one is cited cannot be told.
      results.push({
        citation,
        reference: ref,
        confidence: 0.5,
        status: 'ambiguous',
        matchMethod: 'numeric_duplicate_number',
        alternativeMatches: candidates.slice(1).map((r) => ({ reference: r, confidence: 0.5 })),
      });
    } else if (ref) {
      results.push({
        citation,
        reference: ref,
        confidence: 1.0,
        status: 'matched',
        matchMethod: 'numeric_position',
        matchDetails: { authorScore: 1, yearScore: 1, typeValidation: true },
      });
    } else {
      results.push({
        citation,
        reference: null,
        confidence: 0,
        status: numberingLost ? 'unverifiable' : 'no_match',
        matchMethod: numberingLost ? 'numeric_numbering_lost' : 'numeric_position',
      });
    }
  }

  return results.length > 0 ? results : [{ citation, reference: null, confidence: 0, status: 'no_match' }];
}

/** Check if a citation style is a numeric paradigm */
/** The author-year citation types (every type but 'numeric' and 'doi'). */
const AUTHOR_YEAR_TYPES = new Set<string>(['single', 'two_authors', 'et_al', 'group', 'group_full', 'secondary', 'multiple']);

function isNumericStyle(style?: CitationStyleType): boolean {
  return style === 'vancouver' || style === 'ieee' || style === 'nature' || style === 'ama';
}

/**
 * Match all citations to references
 * Main entry point for matching
 */
export function matchCitationsToReferences(
  citations: DetectedCitation[],
  references: ParsedReference[],
  citationStyle?: CitationStyleType,
): MatchResult[] {
  if (references.length === 0) {
    return citations.map(citation => ({
      citation,
      reference: null,
      confidence: 0,
      status: 'no_match' as const,
    }));
  }

  const results: MatchResult[] = [];

  for (const citation of citations) {
    // A citation given as a DOI is the reference with that DOI, whatever the style. When several
    // listed references share the DOI (a chapter and its book, a reprinted entry), the first is
    // the match and the others are kept as alternatives, as for two same-key references
    // (d-c088d5): only the first was visible.
    if ((citation.type as string) === 'doi') {
      const doi = String(citation.doi ?? citation.normalized).toLowerCase();
      const [reference, ...others] = references.filter((r) => r.doi?.toLowerCase() === doi);
      results.push(reference
        ? {
          citation, reference, confidence: 1, status: 'matched', matchMethod: 'doi',
          ...(others.length ? { alternativeMatches: others.map((r) => ({ reference: r, confidence: 1 })) } : {}),
        }
        : { citation, reference: null, confidence: 0, status: 'no_match' });
      continue;
    }
    // Numeric matching for a numeric citation, and for any citation of a numeric style that is
    // not an author-year one: an author-year citation in a numeric paper (a work cited inline
    // with its full reference, d-de027d) is matched by its author and year.
    if ((citation.type as string) === 'numeric' || (isNumericStyle(citationStyle) && !AUTHOR_YEAR_TYPES.has(citation.type))) {
      const matchResults = matchNumericCitation(citation, references);
      results.push(...matchResults);
    } else {
      const matchResults = matchCitationToReferences(citation, references);
      results.push(...matchResults);
    }
  }

  return results;
}

/**
 * Utility: Get match statistics
 */
export function getMatchStatistics(results: MatchResult[]): {
  total: number;
  matched: number;
  suggested: number;
  ambiguous: number;
  noMatch: number;
  /** Numeric citations to entries whose list number was lost in extraction; in `total`. */
  unverifiable: number;
  matchRate: number;
} {
  const stats = {
    total: results.length,
    matched: 0,
    suggested: 0,
    ambiguous: 0,
    noMatch: 0,
    unverifiable: 0,
    matchRate: 0
  };
  
  for (const result of results) {
    switch (result.status) {
      case 'matched':
        stats.matched++;
        break;
      case 'suggested':
        stats.suggested++;
        break;
      case 'ambiguous':
        stats.ambiguous++;
        break;
      case 'no_match':
        stats.noMatch++;
        break;
      case 'unverifiable':
        stats.unverifiable++;
        break;
    }
  }
  
  stats.matchRate = stats.total > 0 
    ? (stats.matched + stats.suggested + stats.ambiguous) / stats.total 
    : 0;
  
  return stats;
}

// Re-export types for convenience
export type { CitationType, ParsedCitationAuthor } from './citationDetector.js';
export type { ParsedReference, ParsedReferenceAuthor } from './referenceParser.js';
