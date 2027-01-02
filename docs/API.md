# citelink API reference

Every function, constant and type exported from the package root:

```ts
import { analyze, detectCitationStyle /* , ... */ } from 'citelink';
```

All functions are synchronous and pure (text in, data out). The one side effect in the
library is a `console.warn` from `parseReferences` when no reference section is found.

This page is checked against the source by `npm run docs:check`: a new export, field,
parameter, literal value or violation code that is not named here or in the README fails
the build.

- [One-shot analysis](#one-shot-analysis)
- [Style detection](#style-detection)
- [In-text citation detection](#in-text-citation-detection)
- [Reference parsing](#reference-parsing)
- [Matching](#matching)
- [APA 7 validation](#apa-7-validation)
- [Other styles: `validateForStyle`](#other-styles-validateforstyle)
- [Text and name helpers](#text-and-name-helpers)
- [Organisation authors](#organisation-authors)
- [Result types](#result-types)
- [Violation codes](#violation-codes)

## One-shot analysis

### `analyze(text: string): CitationAnalysis`

Runs the whole pipeline on one document:

1. `detectCitationStyle(text)`.
2. Runs one detector, chosen by the detected style:
   `vancouver`, `ieee`, `nature`, `ama` → `detectNumericCitations(text, referenceSectionStart)`;
   `harvard`, `asa`, `chicago-ad` → `detectHarvardCitations(text)`;
   everything else (`apa`, `aom`) → `detectCitations(text)`.
3. Drops any citation whose `position.start` lies inside the reference section, so a
   reference title that names another work is not counted as an in-text citation.
   In a numeric paper `detectInlineFullReferences(text, referenceSectionStart, citations)` (since
   0.7.95) adds the works cited inline with their whole reference.
4. `parseReferences(text, style)`, then `detectDoiCitations(text, references, referenceSectionStart,
   citations)` (since 0.7.94): a listed reference's DOI written in the body is a citation of that
   reference, in any style.
5. `matchCitationsToReferences(citations, references, style)`.

```ts
interface CitationAnalysis {
  style: StyleDetectionResult;
  citations: DetectedCitation[];
  references: ParsedReference[];
  matches: MatchResult[];
}
```

## Style detection

### `detectCitationStyle(text: string): StyleDetectionResult`

```ts
interface StyleDetectionResult {
  style: CitationStyleType;     // the named style
  paradigm: CitationParadigm;   // 'author-year' | 'numeric'
  confidence: number;           // rule score, at most 0.95
}
```

Counts evidence in the body before the reference section: parenthetical author-year
citations with a comma before the year (APA-like) and without one (Harvard-like), narrative
mentions (see `countNarrativeSignals`), bracket numbers not preceded by a label (see
`endsInBracketLabel`), Unicode superscripts, and the form of the reference list. The numeric
paradigm is vetoed when there are at least 5 narrative mentions, they outnumber the bracket and
superscript markers, and distinct narrative works outnumber name-then-number mentions. Since
0.7.94 a paper with a numbered reference list and at least 30 bracket or superscript markers, at
least eight times its author-year forms, is numeric: those forms are names in titles or
taxonomic authorities (`(Péron & Lesueur, 1807)`), not its citation style. Author-year forms are
counted member by member (inside `;`-lists too); a month range (`(July-October 2017)`) and the
last word of a multi-word name (`(World Bank 2011)`, `(R Development Core Team, 2017)`) are not
counted. A surname particle (`(Van Bavel, 2020)`) or a capitalised lead-in (`(See Lee, 2001)`)
before the name keeps it counted.

### `CitationStyleType`

```ts
type CitationStyleType =
  | 'apa'         // APA 7: (Author, Year)
  | 'harvard'     // Harvard: (Author Year), no comma
  | 'aom'         // Academy of Management: Author. Year. Title.
  | 'asa'         // ASA: Author. Year. "Title."
  | 'chicago-ad'  // Chicago author-date: Author. Year. "Title."
  | 'vancouver'   // numbered [1], "Smith JA" names
  | 'ieee'        // numbered [1], "J. A. Smith" names
  | 'nature'      // numbered superscripts, year at the end
  | 'ama';        // AMA: numbered superscripts
```

### `CitationParadigm`

`'author-year' | 'numeric'`.

### `NUMERIC_STYLES: readonly CitationStyleType[]`

`['vancouver', 'ieee', 'nature', 'ama']` — the styles whose citations are matched by list
position rather than by author and year.

### `isNumericStyle(style?: CitationStyleType | null): boolean`

`true` when `style` is in `NUMERIC_STYLES`; `false` for `null` / `undefined`.

### `countNarrativeSignals(text: string): NarrativeSignals`

Narrative citation evidence in the body (before the reference section):

```ts
interface NarrativeSignals {
  mentions: number;              // narrative author-year mentions: "Jovanovic (1982)"
  distinctWorks: number;         // distinct works among them (a table naming 20 studies 200 times counts 20)
  authorNumberMentions: number;  // author mentions followed by a citation number: "Gelstein et al.2"
}
```

A mention followed directly by a numeric citation ("Treiman (1977)¹⁷") is not counted, nor is a
document label before a year ("Table (2019)").

## In-text citation detection

All three detectors return `DetectedCitation[]` in text order (see [Result types](#result-types)).

### `detectCitations(rawText: string, rejects?: AuthorYearRejectCounts): DetectedCitation[]`

The comma-before-year family (APA 7, AOM). Detects parenthetical `(Smith, 2020)` and
narrative `Smith (2020)` citations with one author, two authors (`&` or `and`), `et al.`,
organisation authors and their abbreviations (`(WHO, 2020)`, `(World Health Organization,
2020)`), secondary sources (`(Freud, 1923, as cited in Smith, 2020)` — `originalAuthor` and
`originalYear` hold the cited-within work, `authors` the citing one), `;`-separated bundles
(one result per member), possessives, page locators (`pageNumbers`), year suffixes
(`2020a`), `n.d.` and `in press`. Bare page running-head years inside a citation are masked
first (see `maskPageRunningHeadYears`).

### `detectHarvardCitations(text: string, rejects?: AuthorYearRejectCounts): DetectedCitation[]`

The no-comma family (Harvard, ASA, Chicago author-date): `(Smith 2020)`,
`(Smith & Jones 2020)`, `(Smith et al. 2020)`, plus narrative `Smith (2020)`.

**Reject counts (both author-year detectors, since 0.7.91).** Pass an empty object as `rejects`
(type `AuthorYearRejectCounts`, `Record<string, number>`) and it is filled with one count per
reason a candidate was dropped. The citations returned are the same with or without it. Keys:

| Key | What was dropped |
|---|---|
| `header:masked-line` | a running-header line repeated next to page breaks, blanked before matching (one count per line copy, not per citation in it) |
| `table-cell:narrative` | a narrative author and a lone `(year)` a blank line apart, read as two table cells |
| `see:lead-in` | a capitalised "See" at the start of a bundle member, removed as the lead-in "see" |
| `see:surname` | the opposite decision, counted alongside: "See" kept as the surname See (not a drop) |
| `sentence-connector`, `month-name`, `common-word` | a candidate whose author is a prose word, a month or a common word |
| `non-author-before-year` | a bare `Word 2020` that is a date, an item label or prose |
| `org-lead` | an organisation-shaped author that starts with a prose word, a document-structure noun or a month |
| `lead-word-only` | an author that is only a sentence word once the word is removed |
| `org-and:refused` | an organisation name containing "and" that cannot be one (a sentence end, a blank line, a reference-list line `Name. (2020).`, or none of the three organisation shapes: two organisations joined by "and" (`splitTwoOrganisations`), a name of two or more words before "and" closing on an organisation noun after it (`Substance Abuse and Mental Health Services Administration`), or an organisation noun followed by a function word before "and" (`Centers for Disease Control and Prevention`)); counted once per refused run, including each retry from the next word |
| `org-narrative:refused` | a narrative `Name (2020)` whose name, once a lead word, a sentence end or a heading line is cut off, is not an organisation (fewer than two words, or no organisation noun at its end and no `Noun of/for/on Name`) |
| `org-narrative:after-and` | a narrative organisation name that follows a capitalised word and "and" (`Agriculture Organization` in `Food and Agriculture Organization`), left to the organisation-with-"and" reader |
| `org-narrative:entry` | a narrative organisation name with a stop before its year (`Australian Bureau of Statistics. (1998)`), the shape of a reference-list entry (`U.S.` and `Inc.` keep their stop) |
| `org-comma-list:lead` | a comma-list organisation run (`Department of Health, Education, and Welfare`) that, once its lead words are cut off, no longer opens with an organisation noun within its first four words |
| `duplicate:org-span` | a person reading inside an organisation name already read (Harvard) |
| `lone-parenthesis:label-not-person` | a lone parenthesis with no `;` whose text after a label (`e.g.`, `see`, a figure or scale name) is not a person citation (APA) |
| `bundle:unread-member` | a `;`-bundle member no member reader could read (APA) |
| `organisation:lower-last-word-unlisted` | a group name with its last word in lower case ("US team, 2012") that opens no entry (APA) |
| `year-elided:no-dated-author` | a page-only reference `(Lee, p. 5)` whose author is never cited with a year |
| `digit-glued-index` | an entry of a numbered source catalogue whose author list is glued to its index number (`3Aguinis and …`) |
| `presentation-venue` | a meeting named where a work was presented (`presented at the Population Association of America (2024)`, `meeting of the …`), or a meeting's last word read alone (`Conference (2024)`) |
| `list:too-short` | a narrative name list (`Werth, Strack, and Lee (2001)`) too short to be one once its lead words are dropped (Harvard; two names are the two-author pattern's) |
| `list:prose-before-et-al` | two names before "et al." with no comma whose first is a prose word (`Further Pytlik et al.`), not read as a list |
| `duplicate:list-span` | a narrative citation inside a name list already read (Harvard) |
| `contained` | a citation inside a longer one at the same place |
| `duplicate:position`, `duplicate:overlap`, `duplicate:multi-year-span`, `duplicate:paren` | the same citation found again by a later pattern |

Not counted: a pattern that matched but held no readable year or name (a shape guard, not a
rule), and a lone APA parenthetical whose "See" lead-in is read inside the pattern itself. The
numeric detector counts the same `header:masked-line` in its own `rejects`.

### `detectNumericCitations(text: string, referenceSectionStart?: number, rejects?: NumericRejectCounts): DetectedCitation[]`

Bracket citations `[1]`, `[1,2]`, `[1-3]`, `[1,3-5,7]`, narrative `Smith [1]`, and
superscript markers. Every result has `type: 'numeric'`, `year: ''`, `authors: []`, and a
runtime `citationNumbers: number[]` property holding the expanded numbers. That property is
not a named field of `DetectedCitation`; it is reached through the type's
`[key: string]: any` index signature.

Pass `referenceSectionStart` (from `findReferenceSectionStart`) to ignore everything from the
reference list onwards. Skipped as non-citations: a bracket after a label word (see
`endsInBracketLabel`), `[0, …]` (a mathematical interval), and a single number that looks
like a year (1800 or more) or is above 500.

Superscripts that PDF extraction glued to the text (`cells.96`, `tumour,13`, `pathogens;26`,
`(NETs).73`, `“pruning”16`, `TLRs84`, `programs10, 11`) are read in papers whose citations are
written that way: the branch stays off when bracket groups, or round-bracket groups, outnumber
the confidently glued citations. Numbers above 300, or above the length of a numbered reference
list when that is longer (see `estimateNumberedReferenceCount`), are not citations; the estimate
never lowers the limit below 300, because on PDF text it can run low. Digits
glued straight onto a name are judged by its shape: a lowercase word (`cells12`) is a citation;
an acronym with its own number (`BRCA1`) or a short symbol (`Tgfb1`, `Gab2`) is not; a longer
capitalised or mixed-case name (`Cytoscape29`, `hg19`), a short ordinary word (`ants9`, `skin22`)
or a capitalised four-letter word (`Test20`) counts only when its number lies within 3 of a
citation within 1,500 characters (citations already read in any form count), or is the next new
number. Since 0.7.94 an acronym (`DAVID6`, `NCBI38`) counts only as the next new number, not after
another acronym with a number in a list (`(DKK1, ZNRF3, RNF43)`) and not before the first citation
(an abstract's `hACE2`); a citation glued after a Greek letter ending a name (`IL-1β65`), a percent
sign closing a value (`1%6`), a year (`201612`), or a number ending a sentence (`in 2020.141 The`,
`Olfr78.140 These`, `(over 70).21 Before`) is decided by its numbers in the same way; a decimal
value (`26.5 Gbp`), a label number (`Fig. 2.3 The`) and an integrin chain (`αvβ3`) are not. A
glued count (`kcal1,200`) is told from a glued list (`screening276,277`) by whether both numbers
fit the citations around it. Digits followed by a slash,
hyphen or letter (`Tgfbr1/Tgfbr2`, `Bmp2-dependent`) are part of a name, and digits followed by a
decimal (`weight72.5`) are a value. A plural acronym (`TLRs84`, `miRNAs12`), a short lowercase
word glued to a list (`race44,45`) and the second of two named authors (`Ramirez & Beilock23`)
are citations. A quote counts only as a closing quote after a word (`colspan="2"` is not a
citation), and abbreviated labels (`Figs.2–4`, `Tab.2`, `Sec.3`) are labels and statistic or function names (`eta2`, `chi2`, `log2`, `df2`) carry their own digit. A backwards range
(`ISO-639-3`) and a survey year (`NHANES-2015-16`) are never glued citations. `refs. 16,17` and
`ref. 8` are read as citations. A Unicode `²` or `³` on a single letter or a unit (`R²`, `kg/m²`,
`cm²`) is an exponent; since 0.7.94 a `²` or `³` after a capital that follows a word
(`vitamin D²`, `Group A³`) is a citation when it is the next new number. Since 0.7.94 a Unicode
superscript after a digit, a percent sign or a space (`COVID-19¹²`, `45%³¹`, `a note ³²`) is read,
except after `×10`/`x10`; superscript digits on author names in the front matter (`John Smith¹`)
are author affiliation labels, not citations (reject `superscript:affiliation`).

Round-bracket groups `(4, 5)` are read when bracket groups are scarce. Skipped: a label word
before it, an operator or a lone variable letter (`n (5)`, `= (3)`), a number (`10 (14)`), a
statistic's abbreviation (`SD (3)`), a backwards range (`(5-3)`), and an enumeration marker
that opens a clause (`limitations: (1) Similar`, `mechanisms. (1) Blocking`, `; and (5)
peptide`; not after `et al.` or an initial). Each guard looks at the whole preceding token, so
`dysfunction (4, 5)` and `IL-6 (32)` are citations. Since 0.7.94 a capital letter after a word
(`vitamin D (23)`), a year in prose (`introduced in 1998 (23)`) and the lowercase words `group` and
`trial` (`control group (14)`) no longer drop the group; the same shapes with an operator after
them still do. In a text with fewer than three
round-bracket groups the older, stricter guards still apply, so `the stable (2) solution`
(an equation number) is not a citation.

A citation may carry `numericIssues: NumericCitationIssue[]`: what a reader should check
about its numbers instead of it being decided silently (`kind`, and the `text` it is about):

| `kind` | When | What happens to the numbers |
|---|---|---|
| `long-range` | a range of more than 100 numbers (`[1–150]`) | expanded in full |
| `range-too-long` | a range of more than 500 numbers | the citation is dropped (the flag stays on `expandNumericRangeDetailed`) |
| `reversed-range` | the end is below the start (`[5–3]`) | in square brackets both numbers kept (`[5, 3]`); dropped when one end is above 500 (`[2019–20]`) and in every other branch |
| `member-implausible` | a member above 500 (`[124133,140–147]`) | that member dropped |
| `member-above-reference-count` | a member above the numbered reference list's length | kept: a citation to a missing entry is a finding |

Since 0.7.94 every branch attaches these (before, only square and round brackets did), and a
standalone number line is capped at the numbered list's length instead of 300 (reject
`standalone:member-over-cap`; a backwards range is `standalone:reversed-range`).

A range of more than 10 numbers that runs past 500 (`[400–700] nm`) is a range of values and is
dropped. A range lying wholly above the numbered reference list's estimated length is kept and
flagged `member-above-reference-count`, because the estimate runs low on some PDF text.

**Reject counts.** Pass an empty object as `rejects` (type `NumericRejectCounts`,
`Record<string, number>`) and it is filled with one count per reason a candidate was dropped,
keyed `<branch>:<reason>`: branches `bracket`, `narrative`, `superscript`, `glued`, `paren`,
`refs`, `compound`, `standalone`; reasons such as `reference-section`, `duplicate`, `interval`,
`label-word`, `enumeration`, `weak-token` (a name-shaped glued token whose number does not fit
the citations near it), `paradigm-off` (glued citations in a bracket or round-bracket paper) and
`glued-paradigm` (round-bracket groups in a glued-superscript paper), and since 0.7.94
`affiliation`, `acronym-list`, `year-context`, `percent-context` and `greek-symbol`, and since 0.7.96
`statistic-value` (`bracket:statistic-value`: a statistic's value in square brackets after a number,
the statistic named the same way earlier in the clause, as in `mean [SD] age, 42 [11] years`). The citations returned are
the same with or without it. Use it to see which rule moved when a release changes what is found.

### `detectDoiCitations(text: string, references: ParsedReference[], referenceSectionStart: number | undefined, existing?: DetectedCitation[]): DetectedCitation[]`

Since 0.7.94. A listed reference cited in the body by its DOI alone (`as shown in
https://doi.org/10.1111/abc.123`, `doi:10.1111/abc.123`, a bare `10.1111/abc.123`): one citation
of type `doi` for each body DOI before `referenceSectionStart` that equals a parsed reference's
DOI (case-insensitive) and does not overlap a citation in `existing`. A DOI that is not in the list
(a data set, a preregistration) is not returned, so it never reads as a citation with no reference.
Returns `[]` without a reference-section start, since the list's own DOIs would then cite
themselves. `analyze` calls it after `parseReferences`. Since 0.7.95 DOIs joined by a comma or a
semicolon ("10.1/a,10.1/b", "10.1/a; doi:10.1/b") are read one by one, and when two references share
one DOI the citation takes the year of the first, the reference the matcher takes (the second is
kept as an alternative match).

### `detectInlineFullReferences(text: string, referenceSectionStart: number | undefined, existing?: DetectedCitation[]): DetectedCitation[]`

Since 0.7.95. In a numeric paper, a work cited inline with its whole reference
(`(Palermo et al. 2018 J. Exp. Psychol. 44, 503-517)`, `(Attwood 2017 R. Soc. Open Sci. 4,
160855)`): each member of a parenthesis, split at `;`, that holds authors, a year, a source starting
with a capital, a volume and pages or an article number gives one author-year citation. Its `raw`
and `position` cover the authors and year. A name and year with no source, volume and pages
(`(Smith 2015)`) is not read, nor is text after `referenceSectionStart`; a citation overlapping one
in `existing` is dropped. `analyze` calls it for numeric styles.

### `findClaimSpan(text: string, citeStart: number, citeEnd: number): ClaimSpan`

The sentence (or two) a citation is tied to: what the author says about the cited work. A
detection's `context` is a fixed character window; this returns sentence boundaries instead.
Pass the same `text` the detection ran on, and the citation's `position.start` and
`position.end` as `citeStart` and `citeEnd`. Throws `RangeError` for positions outside the text.

```ts
const text = 'Prior work was mixed. Smith (2020) found that nudges cut energy use by 2%. Later work disagreed.';
const [c] = detectCitations(text);
const span = findClaimSpan(text, c.position.start, c.position.end);
text.slice(span.start, span.end); // 'Smith (2020) found that nudges cut energy use by 2%.'
```

| `ClaimSpan` field | Meaning |
|---|---|
| `start`, `end` | offsets of the span in `text` |
| `citingSentenceStart` | start of the sentence containing the citation; equals `start` unless `includesPrevious` |
| `includesPrevious` | `true` when the sentence before was added: the citing sentence opens with a continuation word (`This`, `However`, `For example`, `Both`, `The latter`, …; not a dummy `It is … that` or an existential `There`), has at most one word of its own outside the citation's bracket group, or is a bare citation printed after the previous sentence's period (`…replicate. [12] Next`). Never across a paragraph break or a heading |
| `truncated` | `true` when no sentence boundary was found within 500 characters on a side (tables, lists), so the span was capped there |

Boundaries: `.`, `!`, `?` followed by whitespace and a capital, digit, quote or bracket; blank
lines; the line breaks around a heading line. Not boundaries: abbreviations (`et al.`, `e.g.`,
`Fig.`, `Ref.`, `vs.`, …); weak abbreviations (`no.`, `p.`, `U.S.`, `Inc.`, …) unless a capitalised
word follows; author initials, recognised only with evidence (`Smith, J.`, `J. K.`,
`J. Smith (2001)`), so `vitamin D.` still ends its sentence; decimals; a blank line after unfinished
text (a page or column break), including page numbers and running heads between it and lowercase
text. A citation marker glued to the period (`kcal/d.3-5 Moreover`, `replicate.[12] Then`,
superscript digits) ends that sentence.

## Reference parsing

### `parseReferences(text: string, style?: CitationStyleType, rejects?: ReferenceRejectCounts): ParsedReference[]`

Finds the reference section with `findReferenceSectionStart`, splits it into entries and
parses each entry into a `ParsedReference`. `style` selects the splitting and parsing rules
(for example the bare-year AOM form, or numbered lists for numeric styles). Without `style`
the author-year (APA) rules apply, so pass the style `detectCitationStyle` returns: a
Vancouver or IEEE entry read with the APA rules loses its title to the last author ("Caplan
AL. Solid-organ …") or keeps the initials in the surname ("D. P. Kingma"). An entry is kept
only if it has authors and a year, a DOI or URL, or (numeric styles) a list number.

Returns `[]` and writes `No reference section found in document` to `console.warn` when no
heading is found. The result has been through `reconcileListNumbering`.

**Reject counts.** Pass an empty object as `rejects` (type `ReferenceRejectCounts`,
`Record<string, number>`) to have it filled with one count per reason a value read from an
entry was not reported: `doi:not-doi-shaped` (a DOI value that is not DOI-shaped after
cleaning) and `doi:labelled-not-doi` (a labelled value that cannot become a DOI and gives way
to a bare DOI later in the entry). The references returned are the same either way.

The same object also counts what the list splitter and the entry filter turned down (0.7.96):

| reason | what was not taken |
|---|---|
| `entry:no-author-and-year-or-link` | an entry with neither authors and a year, nor a DOI or URL, nor (numeric styles) a list number |
| `entry:prose-as-author` | an entry whose first author reads as prose ("Participants who did not finish …") with no date right after the name or at the end |
| `entry:prose-as-author-not-counted` | the same reading, left out when the list is read again in another style and the readings are compared by how many entries have a name and a year (counted once per list) |
| `entry:main-text` | a block that opens like body text ("Table", "Figure", "Note.") |
| `entry:author-bio` | an author biography |
| `entry:manuscript-header` | a PubMed Central manuscript header |
| `entry:orphaned-editor-list` | an editor list cut from its entry |
| `split:fragment-merged-into-previous` | a short piece with no date, joined to the entry before it |
| `split:after-unfinished-author-list` | not a drop: a piece whose entry before ends in an unfinished author list (`&`, `and`, an initial's comma, a particle such as `Van`), joined to that entry |
| `split:url-tail-moved-to-previous` | the rest of a web address cut at a line end, opening the next chunk, moved back to its entry |
| `split:running-head-before-opening` | a page's running head (two surnames, "Sun, Vazire") between two entries, left as the tail of the entry before so the next opens at its first author |
| `split:running-head-without-whole-entry-before` | the same shape where the text before it is no whole entry (a journal name, "… Perceptual and Motor Skills, D. (2019)."), not taken as a running head |
| `split:place-of-publication` | a place of publication ("Oxford, England: Blackwell.") read as an opening; the next entry opens after the place and its publisher when a year follows |
| `split:already-split` | a split point at or before one already taken (the opening after a place and its publisher) |
| `split:list-number-before-opening` | not a drop: an entry printed after the one before on the same line opens at its list number ("… 167-185. 24. Özdemir Ç, …"), the next number after the entry before, not at its first author |
| `split:inside-numbered-entry` | in a block that opens with a list number, a split that is not at a list number ("… counselling. Culture, Health & Sexuality. 2016;18(9) …", a journal read as a name before its year): the entry stays whole (since 0.7.96) |
| `split:entry-ending-moved-to-previous` | "Journal. Advance online publication." opening a chunk, moved back to the entry it ends |
| `split:bracket-numbered-sentence-end` | a sentence end inside a "[N]"-numbered entry, as a split point |
| `split:after-page-range` | a split point right after a page range ("94–107.") |
| `split:after-article-number` | a split point right after an article number ("e123.") |
| `split:org-opening-without-whole-entry-before` | an organisation opening where the text before it is no whole entry (a person opening is still judged) |
| `split:part-of-work-opening` | "Volume I.", "Part E.", "Chapter 3." read as an opening |
| `split:month-date-after-comma` | "Surname, March 5" read as an opening |
| `split:harvard-no-year-after-name` | a Harvard-family opening with no year right after the name |
| `split:no-author-and-date` | a split point not followed by an author and a date |

### `reconcileListNumbering(refs: ParsedReference[], refSection: string, style?: CitationStyleType): ParsedReference[]`

Repairs a numbered list whose numbers text extraction separated from their entries (a
two-column layout printed as a line `9. 10. 11. … 39.` followed by unnumbered entries).
`refs` are the parsed entries, `refSection` the reference-section text and `style` the
document's citation style. Applies only when `style` is numeric (`vancouver`, `ieee`, `nature`,
`ama`; otherwise, or with no `style`, `refs` is returned unchanged) and the list has a
number-only line or any numbered entry beside an unnumbered one. Then:

- entries that are nothing but numbers are dropped (they are the separated number column);
- a run of unnumbered entries between two known numbers gets the numbers in between, only
  when the run is exactly as long as the gap; the end of the list is known only from a
  number-only line. These entries carry `listNumberRecovered: true`;
- every other unnumbered entry carries `listNumberLost: true`. Nothing is guessed.

Any other list is returned unchanged. `parseReferences` calls it itself.

### `findReferenceSectionStart(text: string): number | null`

Character offset of the reference-section heading, or `null`. Recognised headings, at the
start of a line and optionally numbered (`7. References`): `References`, `Bibliography`,
`Works Cited`, `Literature Cited`, `Literature`, `Cited Literature`, `Reference List`,
`List of References`; markdown `# References`; underlined (`References` over `---`); and
letter-spaced `R E F E R E N C E S`. When several match, the likeliest main reference list
is chosen, so a short supplementary "References" block does not win.

### `splitConcatenatedApaReferences(block: string): string[]`
### `splitConcatenatedHarvardReferences(block: string): string[]`
### `splitConcatenatedAomReferences(block: string): string[]`

Split a block in which PDF text extraction has joined several complete references without a
line break (for example after a DOI with no final period). Each returns `[block]` unchanged
when it finds no confident boundary, so they are safe on clean input. `parseReferences` calls
them itself; they are exported for callers who split reference lists on their own.

## Matching

### `matchCitationsToReferences(citations: DetectedCitation[], references: ParsedReference[], citationStyle?: CitationStyleType): MatchResult[]`

Matches every citation. Numeric citations (or any citation when `citationStyle` is in
`NUMERIC_STYLES`) are matched by list number: one `MatchResult` per cited number, with
`matchMethod: 'numeric_position'` and confidence `1` when the numbered entry exists. A number
printed on more than one entry is `ambiguous` at confidence `0.5` (`matchMethod:
'numeric_duplicate_number'`), with the other entries in `alternativeMatches`. An entry
with no `listNumber` stands for its position only where no entry prints that number.
`parseReferences` marks entries whose number was lost with `listNumberLost`; when one does, a cited number with no entry is `status: 'unverifiable'`
(`matchMethod: 'numeric_numbering_lost'`, `reference: null`), never a position guess. A number
above the highest reference number (in that case, above the higher of that and the entry
count) is skipped. Author-year citations go through
`matchCitationToReferences`. With no references, every citation is returned as `no_match`.

### `matchCitationToReferences(citation: DetectedCitation, references: ParsedReference[]): MatchResult[]`

Scores one author-year citation against every reference and returns the best match (a
one-element array; `status: 'no_match'` and `reference: null` when nothing scores above 0.3).

- Year score: exact year and suffix, with a tolerance for suffix differences; a year score
  below 0.3 short-circuits to `matchMethod: 'year_mismatch'`.
- Author score, by citation `type`: first author for `single`; both authors for
  `two_authors`; first author for `et_al`; abbreviation or full name for `group` /
  `group_full`; the citing author for `secondary`.
- `confidence = 0.7 × authorScore + 0.3 × yearScore`, times 0.9 when the reference does not
  fit the citation type (an `et_al` citation against a reference with fewer than 3 authors).
- `matchDetails.exactAgreement` is `true` when the cited surname or surnames are the entry's own
  (the same name, or a whole word of it) and the year is the same. A similar surname, a later author
  of the entry, a cited co-author the entry does not name, a year one off or another year letter
  is a tolerance: `false`. So are printed initials that contradict the entry's ("C. Smith"
  against "Smith, A.", "J. M." against "J. A."); the same initials, fewer of them or none do not.
- `status`: `matched` at 0.75 or above with `exactAgreement`, `suggested` at 0.4 or above,
  `ambiguous` when another reference scores within 0.1 of the best one (listed in
  `alternativeMatches`; a merely similar entry does not make an exact one ambiguous), otherwise
  `no_match`. Without `exactAgreement` the confidence stays under 0.75.

### `getMatchStatistics(results: MatchResult[])`

Returns `{ total, matched, suggested, ambiguous, noMatch, unverifiable, matchRate }`.
`unverifiable` counts `status: 'unverifiable'` results; they are in `total`.
`matchRate = (matched + suggested + ambiguous) / total` (0 when `total` is 0).

## APA 7 validation

The APA checks take plain records, so they work on text from any source:

```ts
interface CitationInput {
  id: string;
  citation_text: string;
}

interface ReferenceInput {
  id: string;
  raw_text: string;
  doi?: string;
  parsed_data?: ParsedReferenceDataInput;
}

interface ParsedReferenceDataInput {
  title?: string;
  url?: string;
}
```

Every check returns `APAViolation[]`:

```ts
interface APAViolation {
  type: 'citation' | 'reference' | 'reference-match';
  severity: 'error' | 'warning' | 'info';
  code: string;          // see "Violation codes"
  description: string;
  location: string;      // the record id, or the start of the text
  suggestion?: string;
  affectedText?: string;
}
```

| Function | Checks | Codes |
|---|---|---|
| `validateCitation(citation)` | runs `validateCitationFormat` | as below |
| `validateCitationFormat(citation)` | author-year form of `citation_text`, read per parenthesis and per `;` member, for any author shape (one name, `&`/`and` lists, `et al.`, particles, organisations) | `CITATION_MISSING_COMMA`, `CITATION_MISSING_PARENS`, `CITATION_MISSING_PERIOD`, `CITATION_SHOULD_USE_ET_AL` |
| `validateReference(reference)` | runs every reference check below; the title check only when `parsed_data.title` is set | as below |
| `validateReferenceAuthors(reference)` | author list in `raw_text` | `AUTHOR_FULL_FIRST_NAME`, `MISSING_AMPERSAND` |
| `validateReferenceYear(reference)` | year in parentheses and followed by a period | `MISSING_YEAR_PARENS`, `YEAR_MISSING_PERIOD` |
| `validateJournalFormatting(reference)` | spacing and "Volume"/"Vol." | `JOURNAL_SPACING`, `JOURNAL_ABBREVIATION` |
| `validateDOIFormat(doi, rawText?)` | DOI prefix and scheme; no prefix complaint when `rawText` already shows the DOI as `https://doi.org/…` or `doi:…` | `DOI_INVALID_PREFIX`, `DOI_INSECURE` |
| `validateURLFormat(url)` | URL scheme and a trailing comma | `URL_MISSING_PROTOCOL`, `URL_INSECURE`, `URL_TRAILING_PUNCTUATION` |
| `validatePageFormat(reference)` | page ranges in `raw_text` | `PAGE_FORMAT`, `PAGE_EXTRA_PERIOD`, `PAGE_DASH` |
| `validateTitleCapitalization(title)` | sentence case: more than 2 capitalised words after the first, not counting short function words | `TITLE_CAPITALIZATION` |
| `validateReferenceCitationMatch(citation, reference)` | the first 4-digit year in `citation_text` against the year of the first parenthesised date in `raw_text` (`(2019)`, `(2019a)`, `(2019, March 3)`; `(n.d.)` and `(in press)` give no year, so no comparison). **Not** run by `validateReference` or `validateCitation`; call it yourself | `YEAR_MISMATCH` |

Summaries:

- `getSeverityCounts(violations)` → `{ errors, warnings, info }`.
- `groupViolationsByType(violations)` → `Record<string, APAViolation[]>`, keyed by `type`.

The checks are regular-expression rules. A string can break APA 7 in ways no rule looks for,
and an empty result means "none of these rules fired", not "APA-compliant".

## Other styles: `validateForStyle`

### `validateForStyle(style: CitationStyleType, citations: any[], references: any[]): StyleViolation[]`

`StyleViolation` has the same fields as `APAViolation` (`type`, `severity`, `code`,
`description`, `location`, `suggestion`, `affectedText`).

The inputs are database-row shaped records, **not** `DetectedCitation` / `ParsedReference`:

| Record | Fields read |
|---|---|
| citation | `citation_type` (`'parenthetical'` or `'numeric'`), `citation_text`, `citation_number` |
| reference | `raw_text`, `authors` (an array; only its length is read) |

| `style` | Code | Fires when |
|---|---|---|
| `harvard` | `HARVARD_COMMA_BEFORE_YEAR` | a `parenthetical` citation has a comma before the year |
| `vancouver`, `ama` | `VANCOUVER_MISSING_REFS` | the highest `citation_number` of the `numeric` citations exceeds the number of references, and no reference lost its number |
| `vancouver`, `ama` | `VANCOUVER_NUMBERING_UNREADABLE` | instead of the above, when any reference has `listNumberLost`, or (host rows) has no `listNumber`/`list_number` while another reference has one: the count cannot be checked |
| `nature` | `NATURE_AUTHOR_LIMIT` | a reference has more than 5 `authors` and no "et al" in `raw_text` |
| `ieee` | `IEEE_NUMBERED_REFS` | a reference's `raw_text` does not start with a number |
| `aom` | `AOM_YEAR_NOT_PARENS` | a reference's `raw_text` has a `(YYYY)` year |
| `asa`, `chicago-ad` | — | never: no rules are implemented yet, the result is always `[]` |
| `apa` | — | never: APA is checked by the functions in the previous section |

## Text and name helpers

| Function | Returns |
|---|---|
| `normalizeText(text)` | comparison form: lowercased, ligatures spelled out, accents removed, straight apostrophes unified, `.,;:` removed, whitespace collapsed |
| `normalizeName(name)` | comparison key for a surname: lowercase, no accents, hyphens, apostrophes or other punctuation (`Müller-Lüdenscheidt` → `mullerludenscheidt`) |
| `normalizeAuthorName(name)` | the one author key both in-text detectors and the reference parser use (since 0.7.91): `normalizeName` that also drops hyphens and unifies apostrophes, so `Rhodes-Purdy` in the text and `Rhodes‐Purdy` in the reference list both key as `rhodespurdy` |
| `foldNameTypography(text)` | the text with a typographic hyphen (U+2010, U+2011) between two letters turned into `-` and a curly apostrophe (U+2019, U+02BC) into `'`; same length, so every offset still indexes the original string |
| `isMonthName(str)` | `true` for a month name or abbreviation (`March`, `Sept`); a month before a year is a date, not an author |
| `orgLeadAllowed(firstWord)` | `true` when `firstWord` may start an organisation author (`World`, `National`), `false` for a sentence word that only looks like one |
| `BUNDLE_LEAD_IN` | the regular expression for the lead-in before a citation in a `;`-list (`e.g.,`, `see also`, `but see`, `reviewed in`, `cf.`), shared by the APA and Harvard detectors so both strip the same words |
| `leadInLength(s)` | the length of the lead-in (`BUNDLE_LEAD_IN`) at the start of `s`, or 0; the surname See followed by co-authors, `et al.` or a year is not a lead-in, so "(e.g., See et al., 2011)" keeps See |
| `decomposeLigatures(text)` | the text with Latin ligatures U+FB00–U+FB06 spelled out (`ﬁ` → `fi`); the shared helper behind every text comparison |
| `maskRepeatedPageLines(text)` | the text with every line that repeats verbatim three or more times, at least two copies at a page break (a form feed within two lines), replaced by the same number of spaces: a running header or footer, at least 30 characters and four words, or (since 0.7.95) a line holding only a DOI. Since 0.7.95 a short head (12 characters or more, two words or more, no digit or bracket, no closing stop or comma) is masked too when every copy stands alone between blank lines and one copy is at a page break; a CRLF counts as one line end. Text without form feeds is returned unchanged. Used by `detectCitations`, `detectHarvardCitations` and `detectNumericCitations` since 0.7.91, and by `detectDoiCitations` since 0.7.95, so a header that names a study is not counted once per page |
| `ownDoiOfPaper(text)` | the paper's own DOI (lowercase), read from its page furniture: a DOI printed on three or more lines that are the same but for their numbers (`PLOS ONE \| https://doi.org/10.1371/x July 11, 2024 3 / 15`, a bare DOI under each page, `Please cite this article as: ... http://dx.doi.org/10.1016/x`), one copy in the first 8,000 characters; `undefined` when there is none. Since 0.7.95 `detectDoiCitations` never returns a citation of it and `parseReferences` gives no reference this DOI |
| `maskOwnDoiFooters(text)` | the text with every copy of the own-DOI footer (`ownDoiOfPaper`) replaced by the same number of spaces, a form feed kept, including a copy the extraction joined into the middle of a line, and the own DOI wherever else it stands in a line (a footer's DOI joined into an entry's title); a longer DOI that starts with the own DOI is not touched. Text without such a footer is returned unchanged. Since 0.7.95; `parseReferences` reads the masked text, so the footer is not read as an entry or joined to one |
| `isSplitTableCellCitation(text, start, end)` | `true` when the narrative citation at `text[start, end)` has the shape of two PDF table cells: the author begins its line, a blank line follows with no page break (form feed), and the `(year)` stands alone on its line (`Design` + blank line + `(2020)`). Since 0.7.91 both author-year detectors drop such a citation; prose split by a blank line is kept |
| `splitTwoOrganisations(name)` | `[first, second]` when an organisation run with "and" joins two organisations (`International Test Commission and Association of Test Publishers`): the words before "and" name an organisation and the words after it open with one (`Association of`). `null` for one organisation whose name holds "and" (`Centers for Disease Control and Prevention`, `Department of Health and Human Services`). Since 0.7.94; both author-year detectors read the two as two authors |
| `narrativeOrganisationsWithAnd(text)` | each narrative organisation-with-"and" citation in `text` (`Centers for Disease Control and Prevention (2020)`), as `{ start, end, names, yearToken }`: `names` holds one organisation, or two (`splitTwoOrganisations`); `yearToken` is the year as written. Since 0.7.94; the Harvard detector reads these with it instead of as the two people `Control` and `Prevention` |
| `narrativeOrganisations(text)` | each narrative organisation citation with no "and" in its name (`World Health Organization (2020)`, `Department of Justice (2019)`), as `{ start, end, names, yearToken }`. A name qualifies when it has two words or more and ends in an organisation noun no surname ends in (`Organization`, `Association`, `Institute`, `Agency`, `Foundation`, `Committee`, `Commission`, `Administration`, `Ministry`, `Society`, `Academy`, `Authority`, `Department`, `Bureau`, `Center`, `Council`, `Consortium`, `Federation`, `Institution`, `University`, `Corporation`, `Laboratory`, `Collaboration`) or holds `Noun of/for/on Name`. A prose lead-in (`As the`, `Based on`, `Recent`), the text up to the last sentence end (an abbreviation such as `St.` or `Natl.` is none) and a heading line are not part of the name; a whole organisation name on the line before another name ends the run there (`Department of Psychology⏎Smith (2020)` stays a person). Only a whole line not opening with an article is a heading: a name wrapped by a line break (`the Open⏎Science Collaboration (2012)`) is one name. Since 0.7.95; both author-year detectors use it |
| `rekeyQualifiedOrganisations(text, citations)` | re-keys, in place, the narrative organisation citations with a page or a second year after the year (`World Health Organization (2020, p. 4)`, `… (2020a, 2020b)`), which a reader keyed on the name's last words, onto the whole organisation; the first citation's span then starts at the name. `text` is the text the positions refer to. Since 0.7.95; both author-year detectors call it last |
| `commaListOrganisations(text)` | each organisation citation whose name holds a comma list (`Department of Health, Education, and Welfare (1979)`, `(Ministry of Food, Agriculture and Fisheries, 2001)`), as `{ start, end, name, yearToken, narrative }`; `narrative` is false for the parenthetical form. Since 0.7.95; before, the name was cut to its last word (`Welfare`) |
| `COMMA_LIST_ORG` | the pattern source behind `commaListOrganisations`, for a `u`-flag `RegExp`: up to three capitalised words, an organisation noun, `of`/`for`/`on`, then a list of one- or two-word names joined by commas and a final `and` or `&`. Since 0.7.95; the Harvard `;`-list member reader uses it |
| `maskPageRunningHeadYears(text)` | the text with a page running head that is a bare year, trapped inside a parenthetical citation, replaced by the same number of spaces, so the real year is detected and every offset still indexes the original string |
| `expandNumericRange(rangeStr)` | `'1,3-5,7'` → `[1, 3, 4, 5, 7]`. Every comma separates numbers, with or without a space: `'110,111'` → `[110, 111]` (before 0.7.89 it was read as 110111). A range over 100 numbers is expanded in full and a reversed range keeps both ends (before 0.7.90 they were cut at 100 and dropped) |
| `expandNumericRangeDetailed(rangeStr)` | `{ numbers, issues }`: the numbers of `expandNumericRange` and the `NumericCitationIssue[]` found (`long-range`, `range-too-long`, `reversed-range`) |
| `estimateNumberedReferenceCount(text, referenceSectionStart)` | the number of entries in a numbered reference list (`1. …`, `[2] …` at line starts after `referenceSectionStart`), the largest line-start label up to which at least half of the numbers appear as labels (labels lost at page and column breaks do not stop it); `undefined` when there are fewer than five labels, the first is above 3, or there is no `referenceSectionStart`. An estimate: on PDF text it can still run low |
| `isThousandsFormattedNumber(s)` | `true` when the whole string is one number with thousands separators (`'1,234'`, `'12,345,678'`). Used through `hasThousandsFormattedMember` by the round-bracket `(n)` branch, to skip counts such as `(1,234)` |
| `hasThousandsFormattedMember(s)` | `true` when any member of a list or range is a formatted count: `'1,234, 2,345'` (members split at a comma followed by a space) or `'1,200–1,500'` (a dash pair whose two sides are both counts; `'3-5,110'` is `false`). The round-bracket `(n)` branch uses it to skip counts |
| `isIntegerIntervalBracket(inner, before, after)` | `true` when a bracket of two plain integers is a numeric interval, not citations: `inner` is the text between the brackets (`'1,100'`, `'13–37'`), `before` and `after` the text around it. An interval has a math operator before it (`x ∈ [2,500]`, `CI = [5, 39]`, `~ U[1,100]`), a glued lone capital with an operator after it (`F[1, 101] < 1`), a singular named interval directly before it (`the interval`, `, range`, `range of`, `CI`, `IQR`, `HPD`, `confidence interval`, `uniformly from`), or, for a comma pair only, a unit after it (`[10,200] ms`). A dash pair (`'13–37'`) needs an operator, a statistical label or `the interval`; `range` never makes it an interval. A plural (`bootstrapped CIs [7, 8]`) or a bare glued capital (`vitamin D[12, 45]`) is not enough. Used by the square-bracket, `Name [n]` and round-bracket branches |
| `isNonAuthorBeforeBareYear(word, year?)` | `true` when the word before a year written without a comma is not an author: a lowercase word (other than a particle before a surname, `van Dijk`), a month, a sentence connector or lead-in (`Since`, `In`), or a numbered-item label (`Image`, `Study`, `Item`, …); or when the numeric `year` is before 1600 or after next year. Used by the no-comma patterns of both author-year detectors |
| `isDigitGluedSourceIndex(text, c)` | `true` when the author-year citation `c` sits in a catalogue entry whose author list is glued to a digit (`12Aguinis, Vandenberg (2014)`), so it is an index entry, not a citation. Shared by both author-year detectors since 0.7.95 |
| `isPlaceOrGroup(w)` | `true` when the word `w` is a place or group name (`Spain`, `Reviewed`), never a person's surname at the head of an author list. Since 0.7.95 |
| `isProsePlaceAt(text, at, w)` | `true` when the place word `w` at offset `at` heads a list as prose: always for a word that is never a surname (`States`), and for a country only after `in`, `across`, `within`, `throughout`, `outside`, `inside` or `from` ("In Spain, Lee (2001, 2003)"). "As shown by Ireland, Smith, and Lee (2001)" keeps Ireland as an author. Since 0.7.95 |
| `isPresentationVenue(text, c)` | `true` when the narrative citation `c` names a meeting where a work was presented, not a source: after "presented at (the)", "delivered to (the)", "given at", or "meeting / conference / congress / symposium / convention / workshop of (the)", or when its only "author" is a meeting word (`Conference (2024)`). "As the Population Association of America (2024) reports" stays a citation. Shared by both author-year detectors; its rejects count as `presentation-venue`. Since 0.7.96 |
| `isProseBeforeEtAl(text, start, firstToken)` | `true` when `firstToken`, the first of two names before `et al.` with no comma at `start`, is prose: a place or group, the noun closing a named instrument (`Inhibition Theory, Keltner et al.`), a hyphenated word, or a word after a determiner. `false` for the first of two authors (`Murray, Holmes et al.`). Since 0.7.95 |
| `orgTitleLeadCut(run)` | where a narrative organisation's name starts inside the run of capitalised words `run`: at its first organisation noun when a title's gerund or a lead word comes before it ("Reducing Avoidance Centers for Disease Control and Prevention (2011)"), else 0. Since 0.7.95 |
| `endsInBracketLabel(before, tail?)` | `true` when the text before a `[n]` ends in a label word (`Table`, `Fig`, `Eq.`, `Supplementary-Table`, …) rather than a citing word. The label must be a whole word; lowercase `model`, `sample`, `protocol` and `condition` count as prose. `tail` overrides the label pattern |

## Organisation authors

| Function | Returns |
|---|---|
| `getOrganizationFullName(abbreviation)` | full names for a known abbreviation (`'WHO'` → `['World Health Organization']`), or `undefined` |
| `getKnownOrganizationAbbreviations()` | the abbreviation table the citation detector uses to accept `(WHO, 2020)` as a citation |
| `getOrganizationAbbreviations()` | the larger abbreviation table the reference parser and matcher use to link an abbreviation to a group-author reference |

## Result types

### `DetectedCitation`

| Field | Type | Meaning |
|---|---|---|
| `raw` | `string` | the citation as it appears: `(Smith et al., 2020)`; always the caller's input text, and the text at `position` except for a year list. A member of a `;`-list is that member's text (`Kim, 2003`; before 0.7.94 the APA detector rebuilt it as `(Kim, 2003)`). Every member of a year list carries the whole list (`Kim, 2003, 2005`, `Ross (1999, 2001)`), which holds the member's own text at `position` |
| `normalized` | `string` | cleaned form of `raw` |
| `type` | `CitationType` | see below |
| `citationStyle` | `'parenthetical' \| 'narrative'` | `(Smith, 2020)` vs `Smith (2020)` |
| `authors` | `ParsedCitationAuthor[]` | cited authors; empty for numeric citations |
| `year` | `string` | `"2020"`; `""` for numeric citations; inferred for a year-elided back-reference (README, Known limits) |
| `yearSuffix` | `string?` | `"a"` for `2020a` |
| `pageNumbers` | `string?` | `"p. 4"`, `"pp. 15-20"` |
| `position` | `{ start: number; end: number }` | character offsets of this citation in the input (for a year-list member, its own span inside the list that `raw` gives) |
| `context` | `string` | surrounding text |
| `originalAuthor`, `originalYear` | `string?` | for a `secondary` citation, the work cited within the citing source |

`CitationType`: `single` `(Smith, 2020)`, `two_authors` `(Smith & Jones, 2020)`, `et_al`
`(Smith et al., 2020)`, `group` `(WHO, 2020)`, `group_full` `(World Health Organization,
2020)`, `secondary` `(Freud, 1923, as cited in Smith, 2020)`, `multiple`, `numeric` `[1]`,
`doi` (since 0.7.94: a listed reference cited by its DOI alone, `https://doi.org/10.1111/abc.123`;
see `detectDoiCitations`). A `doi` citation carries `doi: string`, the DOI as written, without a
trailing full stop.

### `ParsedCitationAuthor`

| Field | Type | Meaning |
|---|---|---|
| `raw` | `string` | `"Smith"` |
| `normalized` | `string` | lowercase, no accents: `"smith"` |
| `isEtAl` | `boolean` | the citation continued with "et al." |
| `isOrganization` | `boolean` | an organisation author |
| `abbreviation` | `string?` | `"WHO"` for an organisation |
| `initials` | `string?` | the initials written with this author, after the surname before "et al." (`Wang C. et al.` → `"C."`) or before it (`M. D. Lee` → `"M.D."`); absent when none is written. Since 0.7.94 (first author only before 0.7.99); the matcher prefers the reference whose author has these initials when two share a surname and year, and never reports one whose printed initials contradict them as `matched`, unless `initialsUncertain` |
| `initialsUncertain` | `boolean?` | `true` when the `initials` may not be this author's first ones: they can be the end of the sentence before (`… of vitamin D. Smith (2020) found`), or follow a given name (`Tanya L. Smith` → `"L."`); they then only rank references. Since 0.7.99 |
| `givenName` | `string?` | the capitalised word printed before `initials`, which can be the given name (`Tanya L. Smith` → `"Tanya"`); the matcher prefers the reference that fits both (`Smith, T. L.` before `Smith, L.`). Since 0.7.99 |

### `ParsedReference`

| Field | Type | Meaning |
|---|---|---|
| `raw` | `string` | the entry text |
| `authors` | `ParsedReferenceAuthor[]` | parsed authors |
| `authorCount` | `number` | number of authors |
| `firstAuthorLastName`, `firstAuthorLastNameNormalized` | `string` | first surname, as written and as a `normalizeName` key |
| `secondAuthorLastName`, `secondAuthorLastNameNormalized` | `string?` | second surname |
| `allAuthorLastNames`, `allAuthorLastNamesNormalized` | `string[]` | every surname |
| `year` | `string` | `"2019"` |
| `yearSuffix` | `string?` | `"a"` for `2019a` |
| `title` | `string` | work title |
| `source` | `string?` | journal or book title |
| `volume`, `issue`, `pages` | `string?` | `"12"`, `"3"`, `"45-67"` |
| `doi` | `string?` | bare DOI, `10.xxxx/…`, without the `https://doi.org/` prefix |
| `url` | `string?` | URL |
| `isGroupAuthor` | `boolean` | an organisation is the author |
| `groupName`, `groupAbbreviation` | `string?` | the organisation's name and abbreviation |
| `listNumber` | `number?` | the entry's number in a numbered list |
| `listNumberRecovered` | `true?` | `listNumber` was not printed on the entry; `reconcileListNumbering` recovered it |
| `listNumberLost` | `true?` | the entry is in a numbered list but its number was lost in text extraction and not recovered |
| `type` | `'journal' \| 'book' \| 'chapter' \| 'website' \| 'report' \| 'unknown'` | inferred reference type |

### `ParsedReferenceAuthor`

`lastName`, `lastNameNormalized`, `firstName?`, `initials?`, `suffix?` (`Jr.`, `III`),
`isOrganization`.

### `Author`

Legacy shape kept for backward compatibility and not returned by any function:
`{ lastName; firstName?; initials? }`.

### `MatchResult`

| Field | Type | Meaning |
|---|---|---|
| `citation` | `DetectedCitation` | the citation |
| `reference` | `ParsedReference \| null` | best reference, or `null` |
| `confidence` | `number` | `0`–`1` rule score |
| `status` | `'matched' \| 'suggested' \| 'ambiguous' \| 'no_match' \| 'unverifiable'` | see [Matching](#matching); `unverifiable`: a numeric citation to a number lost in extraction |
| `matchMethod` | `string?` | `single_author`, `two_authors`, `et_al`, `group_author`, `secondary_source`, `multiple`, `fallback`, `year_mismatch`, `numeric_position`, `numeric_duplicate_number`, `numeric_numbering_lost`, `doi` (since 0.7.94: a `doi` citation matched by exact DOI, case-insensitive, confidence 1) |
| `matchDetails` | `{ authorScore; yearScore; typeValidation?; exactAgreement? }?` | score components; `typeValidation` is `false` when the reference does not fit the citation type; `exactAgreement`: see [Matching](#matching), absent on numeric and DOI matches |
| `alternativeMatches` | `{ reference; confidence }[]?` | close runners-up |

## Violation codes

| Code | Severity | Emitted by | Fires when |
|---|---|---|---|
| `CITATION_MISSING_COMMA` | warning | `validateCitationFormat` | `(Smith 2020)`, `(Smith et al. 2020)`, `(Kass, 1995; Lee & Ng 2020)`: no comma between an author and year inside parentheses |
| `CITATION_MISSING_PARENS` | warning | `validateCitationFormat` | `Smith et al. 2020`, `Smith et al., 2020` or `Smith & Lee, 2020` outside any parentheses (a single `Name, 2020` is not read: a place and year has the same shape) |
| `CITATION_MISSING_PERIOD` | warning | `validateCitationFormat` | `et al` without its stop, anywhere in the citation |
| `CITATION_SHOULD_USE_ET_AL` | warning | `validateCitationFormat` | `(Smith, Jones & Brown, 2020)` or `Smith, Jones, and Brown (2020)`: three names instead of "et al." |
| `AUTHOR_FULL_FIRST_NAME` | warning | `validateReferenceAuthors` | the entry starts `Surname, Firstname` instead of an initial |
| `MISSING_AMPERSAND` | warning | `validateReferenceAuthors` | the text ends in `Word, Word.` (a last author without `&`) |
| `MISSING_YEAR_PARENS` | warning | `validateReferenceYear` | no APA 7 date in parentheses anywhere in the text. Accepted: `(2020)`, `(2020a)`, `(n.d.)`, `(n.d.-b)`, `(in press)`, `(in press-a)`, `(2020, March 3)`, `(2020, Spring)`, `(2020, March 3–5)`, `(2020, May–June)`, `(2020, December 30–January 2)`; the word after the comma must be a month or season |
| `YEAR_MISSING_PERIOD` | warning | `validateReferenceYear` | the parenthesised date not followed by a period |
| `TITLE_CAPITALIZATION` | info | `validateTitleCapitalization` | more than 2 capitalised words after the first |
| `JOURNAL_SPACING` | info | `validateJournalFormatting` | a letter directly followed by `12(` (missing space before the volume) |
| `JOURNAL_ABBREVIATION` | info | `validateJournalFormatting` | `Volume 12` or `Vol. 12` instead of the bare number |
| `DOI_INVALID_PREFIX` | warning | `validateDOIFormat` | the DOI lacks `https://doi.org/` or `doi:` (and `rawText` does not already show it that way) |
| `DOI_INSECURE` | warning | `validateDOIFormat` | the DOI uses `http://` |
| `URL_MISSING_PROTOCOL` | warning | `validateURLFormat` | the URL has no `http://` or `https://` |
| `URL_INSECURE` | warning | `validateURLFormat` | the URL uses `http://` |
| `URL_TRAILING_PUNCTUATION` | warning | `validateURLFormat` | the URL ends in a comma |
| `PAGE_FORMAT` | info | `validatePageFormat` | `page 12` / `pages 12` instead of `p.` / `pp.` |
| `PAGE_EXTRA_PERIOD` | info | `validatePageFormat` | `pp. 123-145.` |
| `PAGE_DASH` | info | `validatePageFormat` | a hyphen between two page numbers after `p.`/`pp.` or after the volume/issue (`10(2), 123-145`), including article numbers with a letter (`e1234-e1240`); APA 7 uses an en dash (`–`), which is not flagged. A hyphen inside a DOI is not read as a page range |
| `YEAR_MISMATCH` | error | `validateReferenceCitationMatch` | citation year and reference year differ |
| `HARVARD_COMMA_BEFORE_YEAR` | warning | `validateForStyle('harvard', …)` | see [Other styles](#other-styles-validateforstyle) |
| `VANCOUVER_MISSING_REFS` | error | `validateForStyle('vancouver' \| 'ama', …)` | see above |
| `VANCOUVER_NUMBERING_UNREADABLE` | info | `validateForStyle('vancouver' \| 'ama', …)` | see above |
| `NATURE_AUTHOR_LIMIT` | warning | `validateForStyle('nature', …)` | see above |
| `IEEE_NUMBERED_REFS` | info | `validateForStyle('ieee', …)` | see above |
| `AOM_YEAR_NOT_PARENS` | warning | `validateForStyle('aom', …)` | see above |
