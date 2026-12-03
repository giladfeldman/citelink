# Results: reference fields and citation-to-reference links, v0.7.92 vs v0.7.91

**Run:** 2026-12-03. **Plan:** `docs/accuracy/2026-11-18-jats-link-preregistration.md` (unchanged).
**Harness:** `scripts/jats-link-eval.mjs` (unchanged). **Gold:** the same 80 PubMed Central
open-access papers, renderer version 2 (13,008 gold links, 9,238 gold references), held outside
this repository. The harness refuses to compare runs built on different gold, and it compared
these two.

All numbers are produced by the harness. 95% confidence intervals are paper-cluster percentile
bootstrap, 2,000 resamples, seed 20261118. Verdicts follow the plan: PASS when the lower bound is
at or above the threshold, FAIL when the upper bound is below it, otherwise INCONCLUSIVE.
Thresholds: link precision 0.95, link recall 0.85, span position 0.95.

0.7.92 changes reference parsing (the fields of each reference and the list's boundaries), the
in-text reading of organisations named with "and", and three APA 7 reference checks (see
CHANGELOG). The numbers below are from the released build (`dist/`, 2026-12-04). The reference fields are secondary outcomes of the plan; they had no threshold.

## Reference fields, v0.7.91 → v0.7.92

A field counts as correct when it equals the publisher's JATS value for that reference. The
denominator is the references whose gold carries the field and which the parser mapped to a gold
reference, so it moves slightly when more references are mapped.

### All 80 papers

| Field | v0.7.91 | v0.7.92 |
|---|---|---|
| Volume | 250/2,646 (9.4%) | 2,637/2,650 (99.5%) |
| First page / article number | 250/2,581 (9.7%) | 2,550/2,583 (98.7%) |
| Issue | 250/318 (78.6%) | 314/318 (98.7%) |
| DOI | 6,380/7,338 (86.9%) | 7,339/7,350 (99.9%) |
| First author's surname | 2,561/2,683 (95.5%) | 2,643/2,687 (98.4%) |
| Title | 2,519/2,716 (92.7%) | 2,532/2,720 (93.1%) |
| Year | 2,779/2,780 (100.0%) | 2,783/2,784 (100.0%) |
| List number | 6,822/6,822 (100.0%) | 6,830/6,830 (100.0%) |
| Citation year | 3,302/3,302 (100.0%) | 3,308/3,308 (100.0%) |
| Citation first author | 875/880 (99.4%) | 878/882 (99.5%) |

### Per group (point estimates, %)

| Group | Volume | First page | Issue | DOI | First author | Title |
|---|---|---|---|---|---|---|
| APA | 0.0 → 98.2 | 0.0 → 95.6 | 0.0 → 93.3 | 43.6 → 99.9 | 99.0 → 99.5 | 99.1 → 99.1 |
| Harvard | 67.2 → 98.5 | 67.9 → 96.9 | 80.1 → 98.8 | 98.5 → 100.0 | 100.0 → 100.0 | 98.0 → 98.0 |
| Numeric, brackets | 19.3 → 99.7 | 19.7 → 98.3 | 85.4 → 99.3 | 92.9 → 99.9 | 96.1 → 97.6 | 91.7 → 91.7 |
| Numeric, superscript | 0.0 → 99.9 | 0.0 → 99.9 | (none) | 96.5 → 99.8 | 93.8 → 98.5 | 87.5 → 88.5 |
| Numeric, parentheses | 0.0 → 100.0 | 0.0 → 99.8 | (none) | 70.3 → 99.9 | 93.5 → 97.7 | 95.3 → 95.3 |
| More than 100 references | 5.4 → 99.8 | 5.4 → 99.6 | 87.3 → 99.1 | 89.0 → 99.9 | 96.1 → 98.2 | 90.6 → 90.6 |

No field fell in any group. Year, list number and citation year stayed at or above 99.9% in every
group. The APA counts: volume 385/392, first page 323/338, issue 14/15, DOI 821/822.

References found: 9,230 → 9,238 of the 9,238 gold references mapped exactly; gold references
split across two parsed entries 10 → 6; gold references with no parsed entry 18 → 6.

## Citation links, v0.7.92

| Group | Papers | Link precision | Link recall | Span position |
|---|---|---|---|---|
| APA author-year (comma) | 16 | 99.8% [99.5, 100.0] PASS | 96.7% [94.6, 98.6] PASS | 99.8% [99.3, 100.0] PASS |
| Harvard author-year (no comma) | 16 | 99.2% [98.8, 99.8] PASS | 95.2% [92.2, 97.7] PASS | 99.4% [99.1, 99.8] PASS |
| Numeric, brackets | 22 | 100.0% [100.0, 100.0] PASS | 99.8% [99.5, 100.0] PASS | 100.0% [100.0, 100.0] PASS |
| Numeric, superscript | 22 | 98.4% [97.1, 99.4] PASS | 89.8% [85.1, 92.3] PASS | 100.0% [99.9, 100.0] PASS |
| Numeric, parentheses | 4 | 98.9% [97.9, 99.7] PASS | 99.6% [98.6, 100.0] PASS | 100.0% [100.0, 100.0] PASS |
| More than 100 references | 26 | 99.1% [98.4, 99.6] PASS | 95.3% [93.3, 97.2] PASS | 99.9% [99.7, 100.0] PASS |
| All papers | 80 | 99.2% [98.7, 99.6] PASS | 94.8% [93.1, 96.2] PASS | 99.9% [99.8, 100.0] PASS |

Counts (pooled): 12,327 correct links of 12,430 made, of 13,008 gold links (v0.7.91: 12,306 of
12,409). 12,312 of the 12,327 correct links have the exact span. Style paradigm correct: 80 of 80.

### Before / after: v0.7.91 → v0.7.92 (point estimates, %)

| Group | Precision | Recall | Position | Paradigm |
|---|---|---|---|---|
| APA | 99.8 → 99.8 | 96.6 → 96.7 | 99.6 → 99.8 | 16/16 → 16/16 |
| Harvard | 99.2 → 99.2 | 95.0 → 95.2 | 99.4 → 99.4 | 16/16 → 16/16 |
| Numeric, brackets | 100.0 → 100.0 | 99.6 → 99.8 | 100.0 → 100.0 | 22/22 → 22/22 |
| Numeric, superscript | 98.4 → 98.4 | 89.7 → 89.8 | 100.0 → 100.0 | 22/22 → 22/22 |
| Numeric, parentheses | 98.9 → 98.9 | 98.8 → 99.6 | 100.0 → 100.0 | 4/4 → 4/4 |
| More than 100 references | 99.1 → 99.1 | 95.2 → 95.3 | 99.9 → 99.9 | 26/26 → 26/26 |
| All papers | 99.2 → 99.2 | 94.6 → 94.8 | 99.9 → 99.9 | 80/80 → 80/80 |

No estimate fell; the harness reported "no regression against the comparison run". Every primary
outcome passes, as in v0.7.91.

## Checks outside the gold

The texts for both comparisons below are the article repository's corpus of 9,138 papers, read
with v0.7.91 and with v0.7.92.

**Citation detections**: 615,609 → 615,658 detections, 196 gained, 147 lost. Every lost
detection was replaced by the organisation's full name at the same place ("Control" and
"Prevention" → "Centers for Disease Control and Prevention"). The 49 other gained detections are
in-text citations of organisations named with "and" (20 of 20 read by eye were real citations).
No citation of two people ("Carlston & Skowronski") was lost. A first build also detected 213
reference-list lines ("Centers for Disease Control and Prevention. (2020). Title.") as narrative
citations; v0.7.91 detected no organisation in that form, and the release does not either.

**References**: 395,745 → 396,214 references; 394,556 have identical text in both versions and
were compared field by field.

| Field filled | v0.7.91 | v0.7.92 |
|---|---|---|
| Volume | 96,091 | 314,140 |
| Pages | 96,072 | 311,430 |
| Source | 94,655 (APA: a copy of the title) | 309,930 |
| Issue | 95,906 | 102,763 |
| DOI | 132,273 | 148,219 |
| DOI value that is not a DOI ("10", "https://", "10.1016/") | 28,379 | 0 (plus 300 short DOIs, "10/gftcnc", kept as printed) |

For each group of changed values, 20 (or all, when fewer) were read by eye against the entry
text: volume changed (20/20 right: v0.7.91 read the ISSN inside an Elsevier DOI), volume removed
(17 a wrong value removed or a garbled entry; 3 real volumes lost, of which 2 were caused by a
title word and are fixed, 1 garbled entry), pages changed (20/20 right), pages removed (19 wrong
values or garbled; 1 fixed as above), issue removed (20/20 right: the year in a DOI's "(93)"),
DOI changed (20/20 right: a DOI cut at a line break, completed), DOI removed (no recoverable DOI
in the sample after the fixes below), source changed (20/20 right: title copy → journal), title
changed (19/20 right, 1 unchanged in substance), year changed (6 of 7 right; 1 wrong in both
versions, logged), author count changed (20/20 right), papers whose number of references
changed (720 papers; 20/20 right or better: organisation and "(n.d.)" entries start their own
entry, entries split at a line break are joined).

This reading found three defects, fixed before release (`tests/locatorTail0792.test.ts`,
`tests/orgAuthorWithAnd0792.test.ts`): a title word "Available", "Retrieved" or "Accessed", or a
DOI printed inside the title, cut the entry before the journal and lost volume, pages and source
in every style (new in 0.7.92); the reference-list detection above (new in 0.7.92); and DOI values
that were not DOIs (present in v0.7.91: a "DOI: https://doi.org/" prefix kept, a DOI broken by a
space or printed with "%2F", reported as "10" or "10.1016/").

**Style parity**: one invented article written in each of the ten reference styles the parser
reads (APA, Harvard, AOM, ASA, Chicago, Vancouver, AMA, IEEE, Nature in two author forms) gives
the same volume, first page, source, author count and title in every style
(`tests/locatorConsult0792.test.ts`). It found two defects, fixed: ASA/Chicago
'"Title." Journal 12 (3): 45-67' lost the whole locator (present in v0.7.91), and a Nature journal
of several abbreviated words ("J. Things 12") was split between title and source.

**Cross-model review**: three rounds by a second model (Sonnet), each finding reproduced before
acting. Round 1, the organisation rule and `PAGE_DASH`: 4 findings, 3 reproduced and fixed, 1
accepted as correct APA 7 behaviour. Round 2, the reference parser and the APA date forms: 4
findings, 2 fixed, 1 refuted, 1 present in v0.7.91 too (logged, d-656198). Round 3, the locator,
DOI, author-list and boundary code: 7 findings; 4 new in 0.7.92 were fixed (a book's or
proceedings' year read as the volume, "2nd ed." read as the issue, a `10.xxxx/` path inside a web
address read as the DOI, the IEEE label ", vol" left on the source) and 3 present in v0.7.91 were
fixed too (an Elsevier DOI broken after "(20)", "J. Smith, Jr." read as two authors, Nature's
"A. Smith and B. Jones" read as one); 1 refuted. Round 4, the code of the two newest commits
(DOI value, locator cut-off, quoted titles, organisation names): 5 findings, 4 reproduced and fixed
(`tests/consultRound4_0792.test.ts`): a title word such as "Available on Request" still dropped the
locator in the AOM and IEEE readers (new in 0.7.92); a Nature title was cut at a capitalised phrase
and a number inside it ("Results in Group B 3 months"; new in 0.7.92); a labelled value
"doi:.org/10.…" hid the DOI inside it, and a DOI ending in "/" took the next word
("10.1016/Retrieved"; both wrong in v0.7.91 too). The fifth, an organisation name ending "Inc."
before the year, is missed by v0.7.91 as well and is logged.

The corpus comparison of the round-4 fix found that its first form also refused real DOI pieces
split at a line break (OSF and Dryad codes, short DOIs, Oxford "acprof:oso/…", Hindawi
"2011/156869"); the rule was rewritten and re-measured until no real DOI was lost. Against the
build before round 4, the released build changes 4,621 DOI values (a DOI cut at a line break after a
full stop is completed, e.g. "10.1016/j" → "10.1016/j.jesp.2010.07.012", and a publisher page word
"/full", "/abstract" or a following ").See" is removed; none of the appended pieces is an address,
a second DOI or text), removes 63 values that were not DOIs ("10.1037/in", "10.1126/DOI:",
"10.1002/ejsp" cut short), and finds 102 DOIs that a junk value hid before. Volume, issue, pages,
source, title and year are unchanged on the corpus; the JATS gold numbers are identical.

The first build with the round-3 fixes lost 4 DOIs and 1 volume on this gold: a DOI behind a
library proxy address (`https://doi-org.<proxy>/10.…`) and a Vancouver "2015;2015." volume. Both
were fixed (`tests/locatorConsult0792.test.ts`) and the gold numbers above are from the fixed
build.

**Downstream**: the consumer platform's worker and shared-package test suites were run against
v0.7.88 (its pinned version) and against the released build: shared 733/733 on both; worker 2,097
pass on v0.7.88 and 2,096 on this build. The failures seen only on this build were two 5-second
timeouts of mocked tests under machine load (both pass when run alone) and a live check of another
library's installation that fails identically with v0.7.88. No test fails because of this release.

## Still open

Table-cell citations (d-d195a6), a citation that is only a DOI (d-933fde), a Harvard year range
"Smith, J., 2019–2020." (d-656198), organisation names that take in a title word or a second
organisation (d-42425a), organisation names with "and" but no function word (d-15992a), and the
smaller reference-field cases logged from the corpus reading (see TODO.md).

## Reproduce

```
node scripts/jats-link-eval.mjs --gold <gold dir> --lib dist/index.js --label v0.7.92 \
  --out <gold dir>/runs/v0.7.92 --boot 2000 --compare <gold dir>/runs/v0.7.91/summary.json
```
