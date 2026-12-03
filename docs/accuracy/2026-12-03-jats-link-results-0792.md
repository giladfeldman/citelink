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
CHANGELOG). The reference fields are secondary outcomes of the plan; they had no threshold.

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
| Title | 2,519/2,716 (92.7%) | 2,523/2,720 (92.8%) |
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
| Numeric, superscript | 0.0 → 99.9 | 0.0 → 99.9 | (none) | 96.5 → 99.8 | 93.8 → 98.5 | 87.5 → 87.5 |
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

**Citation detections on 9,138 papers** (the article repository's AI-extracted corpus), v0.7.91
against v0.7.92: 615,609 → 615,876 detections, 414 gained, 147 lost. Every lost detection was
replaced by the organisation's full name at the same place ("Control" and "Prevention" →
"Centers for Disease Control and Prevention"). The 267 other gained detections are all
organisations named with "and" (for example "Organisation for Economic Co-operation and
Development, 2015"). No citation of two people ("Carlston & Skowronski") was lost; four such
losses found by an earlier build were fixed before release.

**Cross-model review**: three rounds by a second model (Sonnet), each finding reproduced before
acting. Round 1, the organisation rule and `PAGE_DASH`: 4 findings, 3 reproduced and fixed, 1
accepted as correct APA 7 behaviour. Round 2, the reference parser and the APA date forms: 4
findings, 2 fixed, 1 refuted, 1 present in v0.7.91 too (logged, d-656198). Round 3, the locator,
DOI, author-list and boundary code: 7 findings; 4 new in 0.7.92 were fixed (a book's or
proceedings' year read as the volume, "2nd ed." read as the issue, a `10.xxxx/` path inside a web
address read as the DOI, the IEEE label ", vol" left on the source) and 3 present in v0.7.91 were
fixed too (an Elsevier DOI broken after "(20)", "J. Smith, Jr." read as two authors, Nature's
"A. Smith and B. Jones" read as one); 1 refuted.

The first build with the round-3 fixes lost 4 DOIs and 1 volume on this gold: a DOI behind a
library proxy address (`https://doi-org.<proxy>/10.…`) and a Vancouver "2015;2015." volume. Both
were fixed (`tests/locatorConsult0792.test.ts`) and the gold numbers above are from the fixed
build.

**Downstream**: the consumer platform's worker and shared-package test suites were run against
v0.7.88 (its pinned version) and against this build: no test fails on the new build that passes on
the old one.

## Still open

Table-cell citations (d-d195a6), a citation that is only a DOI (d-933fde), a Harvard year range
"Smith, J., 2019–2020." (d-656198), organisation names that take in a title word or a second
organisation (d-42425a), and organisation names with "and" but no function word (d-15992a).

## Reproduce

```
node scripts/jats-link-eval.mjs --gold <gold dir> --lib dist/index.js --label v0.7.92 \
  --out <gold dir>/runs/v0.7.92 --boot 2000 --compare <gold dir>/runs/v0.7.91/summary.json
```
