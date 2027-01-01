# citelink

Citation detection, reference parsing, and citation↔reference matching for
academic documents, in TypeScript. Plain text goes in, structured data comes out:
no network, no database, no file I/O.

citelink answers four questions about the text of a paper:

1. **Which citation style does it use?** APA 7, Harvard, Academy of Management (AOM), ASA,
   Chicago author-date, Vancouver, IEEE, Nature or AMA — grouped into the `author-year` and
   `numeric` paradigms.
2. **Where are the in-text citations?** Parenthetical `(Smith, 2020)`, narrative
   `Smith (2020)`, Harvard `(Smith 2020)`, numeric `[1]`, `[1-3]` and superscripts, with
   authors, year, suffix, pages and position.
3. **What is in the reference list?** Authors, year, title, source, volume, issue, pages,
   DOI, URL and a reference type, one record per entry — including entries that the PDF
   extraction ran together on one line.
4. **Which citation points at which reference?** Every citation gets a status
   (`matched`, `suggested`, `ambiguous`, `no_match`) and a confidence.

It also ships rule-based style checks: APA 7 checks on citation and reference strings, and
lighter per-style checks for Harvard, Vancouver/AMA, Nature, IEEE and AOM.

citelink was extracted from the Scimeto manuscript-checking platform so that the
community can inspect, validate and reuse it. Accuracy work is ongoing and every release is
described, with its measurement, in [CHANGELOG.md](./CHANGELOG.md).

**Contents:** [Method](#method) · [Install](#install) · [Quickstart](#quickstart) ·
[API overview](#api-overview) · [Output format](#output-format) ·
[Style checks](#style-checks) · [Known limits](#known-limits) ·
[How to cite](#how-to-cite) · [Contributing](#contributing) · [License](#license) ·
full reference in [docs/API.md](./docs/API.md)

## Method

citelink is rule-based and deterministic: the same text always gives the same output, and
every decision can be traced to a pattern in `src/`. There is no model and no training data.

- **Style detection** counts evidence in the body text before the reference section:
  parenthetical author-year forms with and without a comma before the year, narrative
  mentions (`Smith and Jones (2004)`), bracket numbers and Unicode superscripts, and the
  shape of the reference list. The winning paradigm and style come with a confidence in
  `[0, 0.95]`.
- **Citation detection** uses one detector per paradigm: `detectCitations` for the
  comma-before-year family (APA, AOM), `detectHarvardCitations` for the no-comma family
  (Harvard, ASA, Chicago author-date) and `detectNumericCitations` for numbered styles.
- **Reference parsing** finds the reference section by its heading (`References`,
  `Bibliography`, `Works Cited`, `Literature Cited`, `Literature`, `Reference List`,
  `List of References`, markdown `#` headings, underlined and letter-spaced forms), splits
  it into entries, and parses each one.
- **Matching** scores each author-year citation against every reference as
  `0.7 × author score + 0.3 × year score`, with fuzzy (Levenshtein) surname matching,
  accent and ligature normalisation, year-suffix handling (`2020a`), and a 10% penalty when
  the citation type does not fit the reference (an `et al.` citation needs 3+ authors).
  A score of at least 0.75 is `matched`, at least 0.4 `suggested`; two candidates within
  0.1 of each other are `ambiguous`. Numeric citations match by list position.
  **Only an exact agreement is `matched`**: the cited surname is the entry's own (the same
  name, or a whole word of it) and the year is the same. A link that rests on a tolerance
  (a similar surname such as "Wang" for "Wong", a later author of the entry, a year one off, a
  different year letter) is
  `suggested` at most, with a confidence under 0.75, because the citation's own reference may
  be missing from the list. `matchDetails.exactAgreement` says which of the two a link is.
  An entry that agrees exactly is not made `ambiguous` by one that is only similar. A list
  number that names two entries is `ambiguous` (`numeric_duplicate_number`), with both.

The style rules follow the published manuals: the *Publication Manual of the American
Psychological Association*, 7th ed. (https://doi.org/10.1037/0000165-000) and the *AMA
Manual of Style*, 11th ed. (https://doi.org/10.1093/jama/9780190246556.001.0001). Harvard,
Vancouver, IEEE, Nature, AOM, ASA and Chicago author-date are handled by their common
published conventions; see [Style checks](#style-checks) for what is actually checked for
each.

## Install

citelink is distributed as a **git-tag dependency**, not through the npm registry. Pin a tag:

```jsonc
// package.json
"dependencies": {
  "citelink": "github:giladfeldman/citelink#v0.7.99"
}
```

or from the command line:

```bash
npm install github:giladfeldman/citelink#v0.7.99
```

npm clones the repository and runs the `prepare` script, which builds `dist/`, so a tag pin
installs a working build with no registry involved. Always pin an explicit tag: a bare
`github:giladfeldman/citelink` floats on the default branch, so upstream changes land in
your build silently. The `files` field in `package.json` is kept ready for a possible future
registry publish and has no effect on the git-tag install.

Requirements: Node.js with ES module support (the package is `"type": "module"` and exports
ESM only). There are no runtime dependencies. Type declarations ship in `dist/index.d.ts`.

## Quickstart

Save as `quickstart.mjs` in a project where citelink is installed, then run
`node quickstart.mjs`. The authors and titles are invented.

```js
import { analyze, getMatchStatistics } from 'citelink';

const text = `Introduction
Prior work found a strong effect (Alder & Birch, 2019), which Cedar et al. (2021)
failed to replicate. See also (Dunmore, 2020a).

References
Alder, J. K., & Birch, M. (2019). A fictional study of example effects. Journal of Examples, 12(3), 45-67. https://doi.org/10.0000/example.1
Cedar, P., Dunmore, R., & Elm, S. (2021). A fictional replication. Example Science, 4, 1-20.
Dunmore, R. (2020a). An invented monograph. Example Press.
`;

const result = analyze(text);
console.log(result.style);
for (const m of result.matches) {
  console.log(m.citation.raw, '->', m.status, m.reference?.firstAuthorLastName ?? null, m.confidence.toFixed(2));
}
console.log(getMatchStatistics(result.matches));
```

Output (v0.7.99):

```text
{ style: 'apa', paradigm: 'author-year', confidence: 0.95 }
(Alder & Birch, 2019) -> matched Alder 1.00
Cedar et al. (2021) -> matched Cedar 0.96
(Dunmore, 2020a) -> matched Dunmore 1.00
{
  total: 3,
  matched: 3,
  suggested: 0,
  ambiguous: 0,
  noMatch: 0,
  unverifiable: 0,
  matchRate: 1
}
```

This block is executed by `npm run docs:check` against a fresh build on every run, so it
cannot silently stop working.

## API overview

Every name below is exported from the package root (`import { ... } from 'citelink'`).
Signatures, parameters and every field are in **[docs/API.md](./docs/API.md)**.

| Task | Functions |
|---|---|
| One call for everything | `analyze(text)` → `CitationAnalysis` |
| Style detection | `detectCitationStyle(text)`, `countNarrativeSignals(text)`, `isNumericStyle(style)`, `NUMERIC_STYLES` |
| In-text citations | `detectCitations(rawText, rejects?)` (APA/AOM), `detectHarvardCitations(text, rejects?)` (Harvard/ASA/Chicago), `detectNumericCitations(text, referenceSectionStart?, rejects?)`; `rejects` is an optional object filled with a count per reason a candidate was dropped |
| Reference list | `parseReferences(text, style?, rejects?)` (`rejects` counts values not reported, e.g. a DOI value that is not DOI-shaped), `findReferenceSectionStart(text)`, `splitConcatenatedApaReferences(block)`, `splitConcatenatedHarvardReferences(block)`, `splitConcatenatedAomReferences(block)` |
| Matching | `matchCitationsToReferences(citations, references, citationStyle?)`, `matchCitationToReferences(citation, references)`, `getMatchStatistics(results)` |
| APA 7 checks | `validateCitation(citation)`, `validateReference(reference)` and the single checks they combine; `getSeverityCounts(violations)`, `groupViolationsByType(violations)` |
| Other styles' checks | `validateForStyle(style, citations, references)` |
| Text and name helpers | `normalizeText(text)`, `normalizeName(name)`, `decomposeLigatures(text)`, `maskPageRunningHeadYears(text)`, `expandNumericRange(rangeStr)`, `endsInBracketLabel(before, tail?)` |
| Organisation authors | `getOrganizationFullName(abbreviation)`, `getKnownOrganizationAbbreviations()`, `getOrganizationAbbreviations()` |

`analyze` is the recommended entry point. It detects the style, runs the matching
detector, drops author-year "citations" found inside the reference list itself (a reference
title such as "a replication of Smith (2005)" is not an in-text citation), parses the
references with the detected style and matches them.

Use the lower-level functions when you already know the style, want to run a different
detector, or want to feed your own reference records to the matcher.

## Output format

`analyze(text)` returns a `CitationAnalysis`:

```ts
interface CitationAnalysis {
  style: StyleDetectionResult;     // { style, paradigm, confidence }
  citations: DetectedCitation[];   // in-text citations, in text order
  references: ParsedReference[];   // reference-list entries, in list order
  matches: MatchResult[];          // one per author-year citation; one per cited number for numeric
}
```

The most-used fields (all fields: [docs/API.md](./docs/API.md#result-types)):

| Field | Meaning |
|---|---|
| `DetectedCitation.raw` | The citation as it appears in the text: `(Alder & Birch, 2019)` |
| `DetectedCitation.type` | `single`, `two_authors`, `et_al`, `group`, `group_full`, `secondary`, `multiple` or `numeric` |
| `DetectedCitation.citationStyle` | `parenthetical` or `narrative` |
| `DetectedCitation.authors` | `ParsedCitationAuthor[]`: `raw`, `normalized`, `isEtAl`, `isOrganization`, `abbreviation` |
| `DetectedCitation.year`, `yearSuffix`, `pageNumbers` | `"2020"`, `"a"`, `"p. 4"`; `year` is `""` for numeric citations |
| `DetectedCitation.position` | `{ start, end }` character offsets into the input |
| `ParsedReference.firstAuthorLastName` / `year` / `title` / `doi` | The parsed entry; see docs for all 23 fields |
| `ParsedReference.type` | `journal`, `book`, `chapter`, `website`, `report` or `unknown` |
| `MatchResult.status` | `matched` (≥ 0.75 and an exact agreement), `suggested` (≥ 0.4, or a link that rests on a tolerance), `ambiguous` (close runner-up, or a list number that names two entries), `no_match` |
| `MatchResult.confidence` | `0`–`1` |
| `MatchResult.matchMethod` | Which rule matched: `single_author`, `two_authors`, `et_al`, `group_author`, `secondary_source`, `multiple`, `fallback`, `year_mismatch`, `numeric_position`, `numeric_duplicate_number` |
| `MatchResult.matchDetails` | `authorScore`, `yearScore`, `typeValidation`, and `exactAgreement`: `true` when surname and year agree exactly, `false` when the link rests on a tolerance; absent on numeric and DOI matches |

A numeric `DetectedCitation` also carries a `citationNumbers: number[]` property
(`[2-4]` → `[2, 3, 4]`). It is not a named field of the `DetectedCitation` type (it falls
under the type's `[key: string]: any` index signature), so TypeScript types it as `any`. The
matcher uses it to match by position.

## Style checks

**APA 7** — `validateCitation` and `validateReference` take plain records, so they can check
text from any source:

```ts
validateReference({ id: 'r1', raw_text: '...', doi: '10.0000/x', parsed_data: { title: '...', url: '...' } });
validateCitation({ id: 'c1', citation_text: '(Alder 2019)' });   // -> CITATION_MISSING_COMMA
validateCitation({ id: 'c2', citation_text: '(Alder et al. 2019)' });   // -> CITATION_MISSING_COMMA
```

Each returns `APAViolation[]` (`type`, `severity` = `error` | `warning` | `info`, `code`,
`description`, `location`, `suggestion`, `affectedText`). The checks are pattern rules, not
a full APA grammar: a string can break APA 7 in ways no rule looks for. The citation checks read each
parenthesis and each `;` member on its own. Outside parentheses only `et al.` or an `&` list before a year
is read as a citation missing its parentheses: a single `Name, 2020` has the shape of a place and
year ("born in Boston, 1985"). The codes are:
`CITATION_MISSING_COMMA`, `CITATION_MISSING_PARENS`, `CITATION_MISSING_PERIOD`,
`CITATION_SHOULD_USE_ET_AL`, `MISSING_AMPERSAND`, `AUTHOR_FULL_FIRST_NAME`,
`MISSING_YEAR_PARENS`, `YEAR_MISSING_PERIOD`, `TITLE_CAPITALIZATION`, `JOURNAL_SPACING`,
`JOURNAL_ABBREVIATION`, `DOI_INSECURE`, `DOI_INVALID_PREFIX`, `URL_MISSING_PROTOCOL`,
`URL_INSECURE`, `URL_TRAILING_PUNCTUATION`, `PAGE_DASH`, `PAGE_EXTRA_PERIOD`, `PAGE_FORMAT`
and `YEAR_MISMATCH` (from `validateReferenceCitationMatch`, which neither of the two runs).
What triggers each one is listed in
[docs/API.md](./docs/API.md#violation-codes).

**Other styles** — `validateForStyle(style, citations, references)` returns
`StyleViolation[]` with the same fields. It currently checks one rule per style:

| `style` | Code | Rule |
|---|---|---|
| `harvard` | `HARVARD_COMMA_BEFORE_YEAR` | no comma before the year in a parenthetical citation |
| `vancouver`, `ama` | `VANCOUVER_MISSING_REFS` | the highest cited number exceeds the number of references |
| `nature` | `NATURE_AUTHOR_LIMIT` | more than 5 authors without "et al." |
| `ieee` | `IEEE_NUMBERED_REFS` | a reference is not numbered |
| `aom` | `AOM_YEAR_NOT_PARENS` | a reference year is in parentheses |
| `asa`, `chicago-ad` | — | **no checks yet**: always returns `[]` |
| `apa` | — | returns `[]`; use `validateCitation` / `validateReference` |

`validateForStyle` reads database-row shaped records, not citelink's own result types:
citations with `citation_type` (`'parenthetical'` or `'numeric'`), `citation_text` and
`citation_number`; references with `raw_text` and `authors`. Passing `DetectedCitation`
objects straight in finds nothing, because they have none of those fields.

## Accuracy test

How often a citation is linked to the right reference is measured against gold built from
PubMed Central JATS XML (each in-text citation is an `<xref>` pointing at its `<ref>`), by
`scripts/jats-link-eval.mjs`. The analysis plan and the per-style results (with 95% confidence
intervals and failure classes) are in `docs/accuracy/`. The gold set is not in this repository;
the papers are identified by PMCID and DOI only.

## Known limits

Deliberate, test-pinned behaviour:

- **The paper's own DOI is read from a repeated line, not from metadata.** `ownDoiOfPaper` takes
  the DOI of a line repeated three or more times with only its numbers changing, one copy in the
  first 8,000 characters (a page footer). Many extracted texts carry no page-break marks, so the
  rule cannot ask for one. A data or materials DOI printed identically under three or more tables
  would be taken as the paper's own: a reference carrying that DOI would lose it and a DOI-only
  citation of it would not be read. Over 8,806 papers the rule found a DOI in 104; one was not the
  paper's own (an OSF page note), and no reference or citation carried it. Pinned by
  `tests/ownDoiFooter0795.test.ts`.

- **An organisation name is read from a fixed set of shapes.** A name ending in an organisation
  noun (`World Health Organization`), holding `Noun of/for/on` (`Department of Justice`), with
  "and" inside (`Food and Agriculture Organization`) or with a comma list after `of`
  (`Department of Health, Education, and Welfare`) is read whole. A comma list before the noun
  loses its first item (`Arts, Humanities and Social Sciences Council (2015)` is keyed
  `humanities and social sciences council`), a name ending in a noun a surname can end in is
  keyed on that word (`Fish and Wildlife Service (2018)` → `service`), and a name opening with a
  prose word loses it (`Study Group and Research Council`). A person co-authoring with an
  organisation (`Smith and Social Security Administration`) is read as one organisation. A title
  before the name stays in it (`Reducing Avoidance World Health Organization (2011)`), a person
  right after a whole organisation name on the same line is read into it (`Institute of
  Technology Smith (2020)`; across a line break it is not), and a first name before a surname that
  is an organisation noun is read as one organisation (`Maria Bureau (2020)`). Pinned by
  `tests/organisationAuthors0795.test.ts`.
- **An organisation author is matched only in an entry's author slot.** An entry whose
  organisation author was misread as a title (`Republicans, Democrats move … (2020). Pew Research
  Center.`) is not found, because the name there looks exactly like a publisher. Pinned by
  `tests/organisationMatching0795.test.ts`.
- **A bare author-year table cell is not an in-text citation.** A line holding only
  `Slovic & Fischhoff, 1977` (a flattened table cell) is not detected. The same shape is at
  least as often a non-citation (`Poland, 2015` in a country-year table), so a line rule would
  invent citations. Pinned by `tests/tableCellBareAuthorYearLimit.test.ts`.
- **A year-elided back-reference gets an INFERRED year.** `(Slovic & Fischhoff, p. 549)` after
  `Slovic and Fischhoff (1977)` is detected with `year: "1977"`, taken from the nearest earlier
  citation of the same first author; `raw` keeps the year-less text. APA 7 requires the year in
  every parenthetical citation, so the source form is itself a style slip.
- **The narrative signal can impose author-year on a superscript-numbered paper.** Numeric
  evidence counts only bracket and superscript markers in the body, not the numbering of a plain
  "1. Author, Title" reference list. A superscript paper with at least 5 narrative mentions
  ("Smith and Jones (2004)") that are not directly followed by a marker, outnumbering its
  superscripts, is read as author-year. Constructed, not observed: none of 119 papers from
  numeric-citation journals changed classification in the release measurement.
- **The narrative author-year signal reads only the body before the reference section.** When
  `findReferenceSectionStart` accepts an early heading as the reference list (a lone body
  section titled "Literature" is returned without checking what follows), later narrative
  citations are not counted and the paper keeps its previous classification. The signal also
  collapses two different works with the same surname and year into one distinct work. Both
  can only withhold the author-year verdict, never impose it.
- **A narrative author a paragraph away from its year is a table cell, not a citation.** When an
  author opens its line and its `(year)` stands alone on a line after a blank line (one table
  cell per paragraph in PDF text), the pair is dropped. A real citation that a table splits this
  way is lost too; recovering it needs the table structure, which plain text does not carry.
  Prose split by a blank line ("shown by Peters et al.\n\n(2006) in four studies") is kept.
- **Lines repeated at page breaks are running headers.** A line of at least 30 characters and 4
  words that appears 3 or more times, with at least 2 copies within 2 lines of a form feed
  (`\f`), is blanked before detection, keeping every offset. Text without form feeds is never
  masked, so running headers in such text can still be counted as citations.
- **Author keys and author `raw` are typography-folded.** `normalized` drops hyphens, unifies
  apostrophes and removes accents (`Lewin‐Koh` → `lewinkoh`, `O’Leary` → `o'leary`), the same in
  citations and references. An author's `raw` carries ASCII hyphens and apostrophes; the
  citation's `raw` keeps the caller's typography. A `;`-bundle member's `raw` is its own text
  ("Kim, 2003"); every member of a year list carries the whole list as `raw` ("Lee et al. (2001,
  2003)" for each year, a locator before the closing parenthesis included), and a blank line ends
  the list; each member's `position` is exact.
- **A bracket after a lowercase label noun is read as a label** ("in step [3]"), except for
  `model`, `sample`, `protocol` and `condition`, which measured corpus text showed to be
  citations ("the SIR model [13]"). A noun joins that list only with a measured example.

- **A two-word surname in a narrative citation is keyed on its last word.** "Levy Karin et al.
  (2020)" gives the author `karin`, because before a narrative year two capitalised words are
  more often a first name and a surname ("Gordon Allport (1954)"). Inside a parenthesis
  ("(Levy Karin et al. 2020)") both words are kept. The matcher links either form to the
  reference.
- **An enumerator inside a parenthesis is read only as part of a list.** "(three groups: a)
  controls, b) Koch, 2020; Lee, 2016)" reads Koch and Lee; a parenthesis with one enumerator
  ("(Lee, 2001; i) Kim, 2003)") keeps the enumerator's ")" as its close, so Kim is not read.
- **A place word heads a name list as prose only after a place preposition.** "In Germany, Smith,
  and Lee (2001)" gives Smith and Lee; "by Ireland, Smith, and Lee (2001)" gives three authors.

Failure modes to plan for:

- **No reference heading, no references.** `parseReferences` returns `[]` when it finds no
  recognised heading, and writes `No reference section found in document` to
  `console.warn` — the library's only side effect. Every citation then comes back
  `no_match`.
- **Input is plain text.** citelink does not read PDFs or Word files. Extract the text first
  (for example with docpluck); line breaks matter, because headings and reference entries are
  found by line.
- **Numeric matching trusts the list numbering.** A number above the highest reference number
  is skipped rather than reported as `no_match`, so an out-of-range `[64-102]` against a
  39-entry list does not inflate the unmatched count.
- **Scores are heuristic.** `confidence` is a rule score, not a calibrated probability.

## How to cite

If you use citelink in research, please cite the software (see [CITATION.cff](./CITATION.cff)):

> Feldman, G. (2027). *citelink: Citation detection, reference parsing, and
> citation-reference matching for academic documents* (Version 0.7.99) [Computer software].
> https://github.com/giladfeldman/citelink

## Contributing

Bug reports with a minimal text sample, and pull requests with a failing test, are welcome.
See [CONTRIBUTING.md](./CONTRIBUTING.md) for the development setup and the checks a change
must pass (`npm test`, which includes the documentation-drift gate).

<!-- license-citation:start -->
## License and citation

Copyright (C) 2026-2027 Gilad Feldman.

This software is licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only). You may use, study, modify and share it, including for commercial purposes, provided that the complete source code of any modified version is published under the same licence - including when the modified version is offered as a hosted online service.

**Commercial licences** without these conditions are available from the author: Gilad Feldman (https://orcid.org/0000-0003-2812-6599).

Versions released before 2026-11-06 were licensed under MIT and remain available under those terms.

**How to cite.** If you use this software in research, please cite it. GitHub's *Cite this repository* button (from [CITATION.cff](CITATION.cff)) gives APA and BibTeX. In APA style:

> Feldman, G. (2027). *citelink: Citation detection, reference parsing, and citation-reference matching for academic documents* (Version 0.7.99) [Computer software]. https://github.com/giladfeldman/citelink

<!-- license-citation:end -->
