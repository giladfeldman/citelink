/**
 * APA 7 Style Validator Service
 * Validates citations and references against APA 7th Edition formatting rules
 * Reference: https://apastyle.apa.org/
 */

import type { CitationInput as Citation, ReferenceInput as Reference } from './inputTypes.js';
import { MONTH_NAMES, MONTH_ABBREVIATIONS, SEASON_NAMES, UNDATED, IN_PRESS } from '../dateForms.js';

export interface APAViolation {
  type: 'citation' | 'reference' | 'reference-match';
  severity: 'error' | 'warning' | 'info';
  code: string;
  description: string;
  location: string;
  suggestion?: string;
  affectedText?: string;
}

/** A year as a citation prints it: 2020, 2020a, 1856/1953, n.d., in press. */
const CITE_YEAR = String.raw`(?:(?:1[5-9]|20)\d{2}(?:\/(?:1[5-9]|20)\d{2})?[a-z]?|${UNDATED}|${IN_PRESS})`;
/** Words that open a citation inside a member but are not its author. */
const LEAD = String.raw`(?:see(?:\s+also)?|e\.g\.,?|i\.e\.,?|cf\.|for\s+(?:example|a\s+review)(?:,\s*see)?,?|as\s+cited\s+in)`;
const MEMBER_LEAD = new RegExp(String.raw`^${LEAD}\s+`, 'i');
/** A second citation inside one member: "(Smith, 2020, see also Lee 2021)", "(Smith 2020 and Lee 2021)". */
const SUB_MEMBER = new RegExp(String.raw`,\s*(?=${LEAD}\s)|(?<=\d[a-z]?)\s+and\s+(?=\p{Lu})`, 'iu');
/** An author slot: letters, spaces, stops, apostrophes, hyphens, "&" and commas, with a capital somewhere. */
const AUTHOR_SLOT = /^[\p{L}\s.'’&,-]+$/u;
/** A date, not an author: "(March 2020)", "(Spring 2020)". */
const DATE_WORD = new RegExp(String.raw`^(?:${MONTH_NAMES}|(?:${MONTH_ABBREVIATIONS})\.?|${SEASON_NAMES})$`, 'i');
/** An organisation's name holds a function word or an institution word a person's name never does. */
const ORG_WORD = /\s(?:of|for|the|on|in|at)\s|\b(?:University|Institute|Association|Organi[sz]ation|Department|Cent(?:er|re)|Council|Society|Foundation|Agency|Office|Ministry|Bureau|Committee|Commission|Consortium|Collaboration|Team|Group)\b/i;
/** A word that opens a sentence, not a name: "Furthermore, Smith, and Lee (2020)". */
const DISCOURSE_WORD = /^(?:However|Furthermore|Moreover|Thus|Therefore|Similarly|Additionally|Consequently|Indeed|Notably|Finally|First|Second|Third|Also|Further|Hence|Nevertheless|Nonetheless|Likewise|Specifically|Importantly|Interestingly|Accordingly|Conversely|Meanwhile|Recently|Previously|Here|Yet|Still|Then|Next|Instead|Again|Overall|Together|In\s+contrast|In\s+addition|For\s+example|For\s+instance)$/i;

/** Split an author slot into its names: "Smith, Jones, & Lee" -> three; initials are no name. */
function authorNames(slot: string): string[] {
  return slot
    .replace(/,\s*$/, '')
    .split(/\s*,\s*(?:&|and)?\s*|\s+(?:&|and)\s+/)
    .map((s) => s.trim())
    .filter((s) => /\p{Lu}/u.test(s) && !/^(?:\p{Lu}\.\s*-?)+$/u.test(s) && !/^(?:Jr|Sr)\.?$|^(?:II|III|IV)$/.test(s))
    .filter((s, i) => i > 0 || !DISCOURSE_WORD.test(s));
}
const threeOrMorePersons = (slot: string) => !ORG_WORD.test(` ${slot} `) && authorNames(slot).length >= 3;

/** Each outermost parenthesis (nested ones stay inside it; an unclosed one runs to the end), and the text outside them. */
function outerGroups(text: string): { groups: string[]; outside: string[] } {
  const groups: string[] = [];
  const outside: string[] = [];
  let depth = 0;
  let buf = '';
  for (const ch of text) {
    if (ch === '(') {
      if (depth === 0) { outside.push(buf); buf = ''; } else buf += ch;
      depth++;
    } else if (ch === ')' && depth > 0) {
      depth--;
      if (depth === 0) { groups.push(buf); buf = ''; } else buf += ch;
    } else buf += ch;
  }
  if (depth > 0) groups.push(buf); else outside.push(buf);
  return { groups, outside };
}

/**
 * Check a citation's author-year form, reading each parenthesis and each ";" member on its own,
 * whatever the author's shape (one name, "&" or "and" lists, "et al.", a particle, an organisation):
 *   (Author, Year), (Author et al., Year), Author et al. (Year)
 */
export function validateCitationFormat(citation: Citation): APAViolation[] {
  const text = citation.citation_text || '';
  if (!text) return [];
  const found = new Set<string>();
  const { groups, outside } = outerGroups(text);

  // The year ends the member or comes before a comma: "(Tokyo 2020 Olympics)" is a name, not a citation.
  const memberAuthor = new RegExp(String.raw`^([^\d]*?\S)\s*${CITE_YEAR}\s*(?:$|,)`, 'iu');
  for (const g of groups) {
    let flat = g;
    while (/\([^()]*\)/.test(flat)) flat = flat.replace(/\([^()]*\)/g, ' ');
    for (const raw of flat.split(';').flatMap((m) => m.split(SUB_MEMBER))) {
      const member = raw.trim().replace(MEMBER_LEAD, '');
      const m = member.match(memberAuthor);
      if (!m) continue;
      const slot = m[1];
      if (!AUTHOR_SLOT.test(slot) || !/\p{Lu}/u.test(slot) || DATE_WORD.test(slot.trim().split(/\s+/)[0])) continue;
      if (!slot.endsWith(',')) found.add('CITATION_MISSING_COMMA');
      if (threeOrMorePersons(slot)) found.add('CITATION_SHOULD_USE_ET_AL');
    }
  }

  // Outside every parenthesis: "et al." or an "&" list straight before a year ("Smith et al.,
  // 2020", "Smith & Lee, 2020"). A single "Name, 2020" is not read: "born in Boston, 1985".
  const name = String.raw`\p{Lu}[\p{L}'’-]+`;
  const bareCitation = new RegExp(
    String.raw`\bet\s+al\.?,?\s+${CITE_YEAR}(?![\p{L}\d])|${name}\s+&\s+${name},?\s+${CITE_YEAR}(?![\p{L}\d])`,
    'giu',
  );
  for (const m of outside.join(' ( ) ').matchAll(bareCitation)) {
    if (!DATE_WORD.test(m[0].split(/[\s,]/)[0])) found.add('CITATION_MISSING_PARENS');
  }

  // Narrative form, "Smith, Jones, and Lee (2020)": the names before each parenthesised year.
  const narrativeNames = new RegExp(
    String.raw`((?:(?:van|von|de|der|den|du|da|di|le|la|del)\s+)*${name}(?:\s+${name})*(?:\s*,\s*(?:(?:&|and)\s+)?(?:(?:van|von|de|der|den|du|da|di|le|la|del)\s+)*${name}(?:\s+${name})*)+|${name}(?:\s+${name})*)\s*$`,
    'u',
  );
  const yearFirst = new RegExp(String.raw`^\s*${CITE_YEAR}\s*(?:[,;]|$)`, 'iu');
  groups.forEach((g, i) => {
    if (!yearFirst.test(g) || i >= outside.length) return;
    const before = outside[i].slice(-200); // names sit right before the year; bounds the scan
    const nm = before.match(narrativeNames);
    // "Department of Health, Education, and Welfare (2020)": the run starts after a function word.
    const orgName = nm !== null && /\b(?:of|for|the|on|in|at)\s*$/i.test(before.slice(0, nm.index));
    if (nm && !orgName && threeOrMorePersons(nm[1])) found.add('CITATION_SHOULD_USE_ET_AL');
  });

  // "et al" without its stop, anywhere.
  if (/\bet\s+al(?![.\p{L}])/iu.test(text)) found.add('CITATION_MISSING_PERIOD');

  return ISSUES.filter((i) => found.has(i.code)).map((i) => ({
    type: 'citation' as const,
    severity: 'warning' as const,
    code: i.code,
    description: i.message,
    location: citation.id || text.substring(0, 50),
    affectedText: text.substring(0, 100),
  }));
}

const ISSUES: { code: string; message: string }[] = [
  { code: 'CITATION_MISSING_COMMA', message: 'Citation missing comma between author and year. Should be (Author, Year)' },
  { code: 'CITATION_MISSING_PARENS', message: 'Author and year printed without parentheses. Should be (Author et al., Year) or Author et al. (Year)' },
  { code: 'CITATION_MISSING_PERIOD', message: 'et al. missing period. Should be "et al."' },
  { code: 'CITATION_SHOULD_USE_ET_AL', message: 'Three or more authors in citation should use "et al." format' },
];

/**
 * Validate reference author formatting
 * APA 7: Last, First Initial. & Last, First Initial.
 */
export function validateReferenceAuthors(reference: Reference): APAViolation[] {
  const violations: APAViolation[] = [];
  const text = reference.raw_text || '';

  if (!text) return violations;

  const issues: { pattern: RegExp; code: string; message: string }[] = [
    {
      pattern: /^[A-Z][a-z]+,\s+[A-Z][a-z]+/,  // Smith, John - should be J
      code: 'AUTHOR_FULL_FIRST_NAME',
      message: 'Reference should use first initial only (e.g., "Smith, J." not "Smith, John")',
    },
    {
      pattern: /\b\w+,\s+\w+\.\s*$/,  // Missing & for last author
      code: 'MISSING_AMPERSAND',
      message: 'Last author in list should be preceded by & (e.g., "& Smith, J.")',
    },
  ];

  for (const issue of issues) {
    if (issue.pattern.test(text)) {
      violations.push({
        type: 'reference',
        severity: 'warning',
        code: issue.code,
        description: issue.message,
        location: reference.id || text.substring(0, 50),
        affectedText: text.substring(0, 100),
      });
    }
  }

  return violations;
}

/**
 * Validate reference year formatting
 * APA 7: (Year). [in parentheses at start]
 */
// The part after the year is a month or season, with an optional day, and an optional range to a
// day or to another month/season ("(2020, May–June)", "(2020, December 30–January 2)"); any other
// word ("(2020, Foo)") is not a date (consult 2026-12-03, Sonnet, both reproduced).
const APA_MONTH = String.raw`(?:${MONTH_NAMES}|${MONTH_ABBREVIATIONS}|${SEASON_NAMES})\.?(?:\s+\d{1,2})?`;
const APA_REFERENCE_DATE = new RegExp(
  String.raw`\((?:(\d{4})[a-z]?(?:,\s+${APA_MONTH}(?:\s*[–-]\s*(?:${APA_MONTH}|\d{1,2}))?)?|${UNDATED}|${IN_PRESS})\)`,
  'i',
);

export function validateReferenceYear(reference: Reference): APAViolation[] {
  const violations: APAViolation[] = [];
  const text = reference.raw_text || '';

  if (!text) return violations;

  // Check if a date appears in parentheses. APA 7 dates: (2020), (2020a), (n.d.), (n.d.-b),
  // (in press), (in press-a), (2020, March 3). Only "(2020)" was accepted, so every other form
  // was told it lacked parentheses (d-f5339c).
  const yearMatch = text.match(APA_REFERENCE_DATE);

  if (!yearMatch) {
    violations.push({
      type: 'reference',
      severity: 'warning',
      code: 'MISSING_YEAR_PARENS',
      description: 'Reference year should be in parentheses near the start',
      location: reference.id || text.substring(0, 50),
      suggestion: 'Add year in parentheses: "(Year)."',
    });
  } else if (!text.includes(yearMatch[0] + '.')) {
    violations.push({
      type: 'reference',
      severity: 'warning',
      code: 'YEAR_MISSING_PERIOD',
      description: 'Year in parentheses should be followed by a period',
      location: reference.id || text.substring(0, 50),
      suggestion: `Format as: "${yearMatch[0]}."`,
    });
  }

  return violations;
}

/**
 * Validate reference title capitalization
 * APA 7: Only first word and proper nouns capitalized (sentence case)
 */
export function validateTitleCapitalization(title: string): APAViolation[] {
  const violations: APAViolation[] = [];

  if (!title) return violations;

  // Count capitalized words (excluding first word and known proper nouns)
  const words = title.split(/\s+/);
  let capitalizedCount = 0;

  for (let i = 1; i < words.length; i++) {
    const word = words[i];
    // Skip articles, prepositions, conjunctions
    const skipWords = ['a', 'an', 'the', 'and', 'or', 'but', 'of', 'in', 'on', 'at', 'to', 'for', 'from', 'by', 'as', 'is', 'was', 'are', 'were'];

    if (!skipWords.includes(word.toLowerCase()) && word[0] === word[0].toUpperCase()) {
      capitalizedCount++;
    }
  }

  if (capitalizedCount > 2) {  // Allow for some proper nouns
    violations.push({
      type: 'reference',
      severity: 'info',
      code: 'TITLE_CAPITALIZATION',
      description: 'Reference title appears to have excessive capitalization. APA 7 uses sentence case (only first word capitalized)',
      location: title.substring(0, 50),
      affectedText: title,
      suggestion: 'Only capitalize the first word and proper nouns',
    });
  }

  return violations;
}

/**
 * Validate journal name formatting
 * APA 7: Journal name should be italicized (check for consistent formatting)
 */
export function validateJournalFormatting(reference: Reference): APAViolation[] {
  const violations: APAViolation[] = [];
  const text = reference.raw_text || '';

  if (!text) return violations;

  // Look for journal name patterns (usually between title and volume/issue)
  // This is a basic check - actual italics would need HTML/markdown context
  const issuePatterns = [
    {
      pattern: /[a-z]\d+\(/,  // Missing space before volume number
      code: 'JOURNAL_SPACING',
      message: 'Missing space before volume number',
    },
    {
      pattern: /Volume\s+\d+|Vol\.\s+\d+/i,  // Should use just number
      code: 'JOURNAL_ABBREVIATION',
      message: 'Should use volume number only, not "Volume" or "Vol."',
    },
  ];

  for (const issue of issuePatterns) {
    if (issue.pattern.test(text)) {
      violations.push({
        type: 'reference',
        severity: 'info',
        code: issue.code,
        description: issue.message,
        location: reference.id || text.substring(0, 50),
      });
    }
  }

  return violations;
}

/**
 * Validate DOI formatting
 * APA 7: https://doi.org/[DOI] or doi:[DOI]
 * If rawText is provided and already contains this DOI in correct format, skip DOI_INVALID_PREFIX (avoids false positives).
 */
export function validateDOIFormat(doi: string | null | undefined, rawText?: string | null): APAViolation[] {
  const violations: APAViolation[] = [];

  if (!doi) return violations;

  // The scheme and host of an address, and the "doi:" label, are not case-sensitive, and
  // "http://doi.org/" and "dx.doi.org" are the same resolver: every written form is reduced to
  // the bare DOI before it is tested or put into the suggestion (the suggestion used to read
  // "https://doi.org/http://doi.org/10.1000/x").
  const DOI_PREFIX = /^\s*(?:https?:\/\/(?:dx\.|www\.)?doi\.org\/|doi:\s*)/i;
  const normalizedDoi = doi.replace(DOI_PREFIX, '').trim();
  const hasApaPrefix = /^\s*(?:https:\/\/doi\.org\/|doi:)/i.test(doi);
  const alreadyFormattedInText =
    !!rawText &&
    (rawText.includes(`https://doi.org/${normalizedDoi}`) || rawText.includes(`doi:${normalizedDoi}`));

  const issues = [
    {
      test: !alreadyFormattedInText && !hasApaPrefix,
      code: 'DOI_INVALID_PREFIX',
      message: 'DOI should start with "https://doi.org/" or "doi:"',
    },
    {
      test: /http:\/\//i.test(doi),  // Should use https
      code: 'DOI_INSECURE',
      message: 'DOI URLs should use https:// not http://',
    },
  ];

  for (const issue of issues) {
    if (issue.test) {
      violations.push({
        type: 'reference',
        severity: 'warning',
        code: issue.code,
        description: issue.message,
        location: doi,
        affectedText: doi,
        suggestion: `Format as: "https://doi.org/${normalizedDoi}"`,
      });
    }
  }

  return violations;
}

/**
 * Validate URL formatting
 * APA 7: Full URL, in plain text
 */
export function validateURLFormat(url: string | null | undefined): APAViolation[] {
  const violations: APAViolation[] = [];

  if (!url) return violations;

  const issues = [
    {
      test: !/^https?:\/\//i.test(url),
      code: 'URL_MISSING_PROTOCOL',
      message: 'URL should start with http:// or https://',
    },
    {
      test: /http:\/\//i.test(url),  // Should use https
      code: 'URL_INSECURE',
      message: 'URLs should use https:// not http://',
    },
    {
      test: url.endsWith(','),
      code: 'URL_TRAILING_PUNCTUATION',
      message: 'URL should not include trailing punctuation',
    },
  ];

  for (const issue of issues) {
    if (issue.test) {
      violations.push({
        type: 'reference',
        severity: 'warning',
        code: issue.code,
        description: issue.message,
        location: url,
        affectedText: url,
      });
    }
  }

  return violations;
}

/**
 * Validate page number formatting
 * APA 7: pp. 123-145 (for books) or 123-145 (for journals)
 */
export function validatePageFormat(reference: Reference): APAViolation[] {
  const violations: APAViolation[] = [];
  const text = reference.raw_text || '';

  if (!text) return violations;

  const issues = [
    {
      pattern: /\bpages?\s+\d+/i,  // "pages 123" should be "pp. 123"
      code: 'PAGE_FORMAT',
      message: 'Use "pp." for multiple pages or "p." for single page',
    },
    {
      pattern: /pp\.\s+\d+-\d+\./,  // pp. 123-145. (extra period)
      code: 'PAGE_EXTRA_PERIOD',
      message: 'Remove period after page numbers',
    },
    {
      // APA 7 separates a page range with an en dash ("pp. 34–36", "10(2), 123–145"); the rule
      // here was the reverse and flagged every correct reference (d-f5339c). A hyphen counts only
      // in a page position -- after "p."/"pp." or after the volume/issue -- not inside a DOI.
      // Article numbers with a letter prefix ("e1234-e1240", "S12-S20") are ranges too.
      pattern: /(?:\bpp?\.\s*|[\d.]\)?,\s*)[A-Za-z]?\d+-[A-Za-z]?\d+\b/,
      code: 'PAGE_DASH',
      message: 'Use an en dash (–), not a hyphen (-), for page ranges',
    },
  ];

  for (const issue of issues) {
    if (issue.pattern.test(text)) {
      violations.push({
        type: 'reference',
        severity: 'info',
        code: issue.code,
        description: issue.message,
        location: reference.id || text.substring(0, 50),
      });
    }
  }

  return violations;
}

/**
 * Validate reference-citation matching
 * Check if reference format matches what citation expects
 */
export function validateReferenceCitationMatch(
  citation: Citation,
  reference: Reference
): APAViolation[] {
  const violations: APAViolation[] = [];

  // Extract year from citation
  const citationYearMatch = citation.citation_text?.match(/(\d{4})/);
  const citationYear = citationYearMatch ? citationYearMatch[1] : null;

  // Extract year from reference
  // "(2019a)" and "(2019, March 3)" carry a year too; reading only "(2019)" skipped the comparison.
  const referenceYearMatch = reference.raw_text?.match(APA_REFERENCE_DATE);
  const referenceYear = referenceYearMatch ? referenceYearMatch[1] : null;

  // Check year consistency
  if (citationYear && referenceYear && citationYear !== referenceYear) {
    violations.push({
      type: 'reference-match',
      severity: 'error',
      code: 'YEAR_MISMATCH',
      description: `Citation year (${citationYear}) doesn't match reference year (${referenceYear})`,
      location: reference.id || reference.raw_text?.substring(0, 50) || 'unknown',
      suggestion: 'Verify the year in both citation and reference',
    });
  }

  return violations;
}

/**
 * Comprehensive APA 7 validation
 * Run all validators on a reference
 */
export function validateReference(reference: Reference): APAViolation[] {
  const allViolations: APAViolation[] = [];

  // Run all validators
  allViolations.push(...validateReferenceAuthors(reference));
  allViolations.push(...validateReferenceYear(reference));
  allViolations.push(...validateJournalFormatting(reference));
  allViolations.push(...validateDOIFormat(reference.doi, reference.raw_text));
  allViolations.push(...validateURLFormat(reference.parsed_data?.url));
  allViolations.push(...validatePageFormat(reference));

  if (reference.parsed_data?.title) {
    allViolations.push(...validateTitleCapitalization(reference.parsed_data.title));
  }

  return allViolations;
}

/**
 * Comprehensive APA 7 validation for citations
 */
export function validateCitation(citation: Citation): APAViolation[] {
  const allViolations: APAViolation[] = [];

  allViolations.push(...validateCitationFormat(citation));

  return allViolations;
}

/**
 * Get severity count for summary
 */
export function getSeverityCounts(violations: APAViolation[]): {
  errors: number;
  warnings: number;
  info: number;
} {
  return {
    errors: violations.filter(v => v.severity === 'error').length,
    warnings: violations.filter(v => v.severity === 'warning').length,
    info: violations.filter(v => v.severity === 'info').length,
  };
}

/**
 * Group violations by type
 */
export function groupViolationsByType(violations: APAViolation[]): Record<string, APAViolation[]> {
  const grouped: Record<string, APAViolation[]> = {};

  for (const violation of violations) {
    if (!grouped[violation.type]) {
      grouped[violation.type] = [];
    }
    grouped[violation.type].push(violation);
  }

  return grouped;
}
