# Results: citation-to-reference link accuracy, v0.7.90 vs v0.7.89

**Run:** 2026-11-30. **Plan:** `docs/accuracy/2026-11-18-jats-link-preregistration.md` (unchanged).
**Harness:** `scripts/jats-link-eval.mjs` (unchanged since the 2026-11-18 scorer fixes). **Gold:**
the same 80 PubMed Central open-access papers, renderer version 2 (13,008 gold links, 9,137
citation groups, 9,238 references), held outside this repository. The harness refuses to compare
runs built on different gold, and it compared these two.

All numbers are produced by the harness. 95% confidence intervals are paper-cluster percentile
bootstrap, 2,000 resamples, seed 20261118. Verdicts follow the plan: PASS when the lower bound is
at or above the threshold, FAIL when the upper bound is below it, otherwise INCONCLUSIVE.
Thresholds: link precision 0.95, link recall 0.85, span position 0.95.

0.7.90 changes only numeric citation detection (superscript, glued-digit and round-bracket
citations; see CHANGELOG). The author-year and bracket groups are therefore expected to stay
the same, and they do.

## Primary outcomes, v0.7.90

| Group | Papers | Link precision | Link recall | Span position |
|---|---|---|---|---|
| APA author-year (comma) | 16 | 99.8% [99.5, 100.0] PASS | 94.8% [92.9, 96.9] PASS | 99.4% [98.7, 100.0] PASS |
| Harvard author-year (no comma) | 16 | 99.2% [98.7, 99.7] PASS | 85.5% [78.3, 91.2] INCONCLUSIVE | 97.7% [96.4, 98.6] PASS |
| Numeric, brackets | 22 | 100.0% [100.0, 100.0] PASS | 96.5% [89.9, 99.8] PASS | 100.0% [100.0, 100.0] PASS |
| Numeric, superscript | 22 | 98.3% [96.7, 99.3] PASS | 78.6% [57.9, 89.8] INCONCLUSIVE | 100.0% [99.9, 100.0] PASS |
| Numeric, parentheses | 4 | 98.9% [97.8, 99.7] PASS | 98.8% [96.5, 100.0] PASS | 100.0% [100.0, 100.0] PASS |
| More than 100 references | 26 | 99.0% [98.3, 99.6] PASS | 88.5% [76.6, 95.1] INCONCLUSIVE | 99.7% [99.3, 99.9] PASS |
| All papers | 80 | 99.1% [98.6, 99.6] PASS | 87.8% [80.3, 93.0] INCONCLUSIVE | 99.6% [99.3, 99.8] PASS |

Counts (pooled): 11,417 correct links of 11,517 made, of 13,008 gold links (v0.7.89: 9,464 of
10,519). 11,370 of the 11,417 correct links have the exact span.

## Before / after: v0.7.89 → v0.7.90 (point estimates, %)

| Group | Precision | Recall | Position |
|---|---|---|---|
| APA | 99.8 → 99.8 | 94.8 → 94.8 | 99.4 → 99.4 |
| Harvard | 99.2 → 99.2 | 85.5 → 85.5 | 97.7 → 97.7 |
| Numeric, brackets | 100.0 → 100.0 | 96.5 → 96.5 | 100.0 → 100.0 |
| Numeric, superscript | 75.3 → 98.3 | 45.9 → 78.6 | 99.9 → 100.0 |
| Numeric, parentheses | 74.5 → 98.9 | 73.2 → 98.8 | 100.0 → 100.0 |
| More than 100 references | 89.7 → 99.0 | 65.1 → 88.5 | 99.5 → 99.7 |
| All papers | 90.0 → 99.1 | 72.8 → 87.8 | 99.5 → 99.6 |

No group fell. The harness's comparison check reported "no regression against the comparison
run". Verdict changes: superscript precision FAIL → PASS and recall FAIL → INCONCLUSIVE;
parentheses precision and recall FAIL → PASS; more-than-100-references precision
INCONCLUSIVE → PASS and recall FAIL → INCONCLUSIVE; all papers precision INCONCLUSIVE → PASS and
recall FAIL → INCONCLUSIVE.

Superscript recall is still the weakest number (78.6%, interval 57.9 to 89.8). Its remaining
misses are not classified in this note.

## Check on papers outside the gold (no gold links; read by hand)

The gold covers 80 papers. To look for losses the gold cannot show, both versions were run on
every paper in the article repository's AI-extracted corpus that citelink reads as a numeric
style (944 texts: real papers plus rendered analysis reports used as test fixtures). Every
detection that differs between the versions was listed with its text.

| | v0.7.89 | v0.7.90 |
|---|---|---|
| Detections | 104,341 | 101,470 |
| Lost (in v0.7.89 only) | | 3,013 |
| Gained (in v0.7.90 only) | | 142 |

- **In the rendered analysis reports**, almost all of the 3,013 losses are table markup and
  counts (`colspan="2"` read as citation 2, "(52)13 (52)" table cells). None of those texts
  has a reference list.
- **In real papers**, 133 detections were lost and 140 gained. Read one by one, the lost ones are
  mostly not citations: enumerations "(1) … (2) …", table cells, statistics ("chi2(1)"),
  ethics-approval codes ("IRB-2014-08-013") read as reversed ranges, author affiliations, and
  long false ranges. About 6 were real citations: "ants9", "GAGA Project47", "Memory Test20",
  "CFMT-Chinese24", "CFMT-Australian25" and "CFMT-original20", in two Nature-family papers. Each
  is a digit glued to a short or capitalised word whose number does not fit the citations near
  it, which the new token-shape rule treats as a possible gene or tool name.
  The gained ones are almost all real (Vancouver and AMA superscripts after
  punctuation, PNAS "(45)", "ref. 69"); the exceptions are 2 affiliation markers and 3
  "eta2 = 0.22" values, and the last were removed before release (statistic and function names
  glued to a digit are no longer read as citations: eta, chi, log, ln, omega, epsilon, df).

### The reference-count estimate

0.7.90 first let the numbered reference list's length set the largest accepted glued number.
The corpus check showed the estimate, a chain of consecutive line-start labels, ran low on text
extracted from PDFs: labels lost in extraction break the chain. It was rewritten as a density
rule (the largest label n with at least n/2 labels at or below it), and it can now only raise the
cap above 300, never lower it.

| Estimate | Papers with an estimate | Too low (below the largest real bracket citation) |
|---|---|---|
| Chain (first draft) | 281 | 197 |
| Density (released) | 312 | 33 |
| Density, on the 80 gold papers | 48 | 0 |

Because the estimate still runs low on some PDF text, it never lowers the cap. A glued formatted
count such as "kcal1,250" is therefore still read as a citation list when it fits under 300.

## Cross-model review

A second Claude model (Sonnet, tier 2, one provider) reviewed the change on 2026-11-30 and proved
it had read the code. It reported 15 findings. Each was reproduced on both builds before it was
accepted or rejected:

- **Fixed, each with a test watched failing first:** abbreviated year ranges "[2019–20]";
  long ranges past 500; "weight72.5" decimals; mixed-case plural acronyms ("miRNAs12");
  year pairs "NHANES-2015-16"; "Figs.2", "Tab.2", "Sec.3"; "refs. 5–3" and "ref. 1999"; a
  reference-count estimate that could run low.
- **Kept, with measurement:** a spaced continuation "cells12, 15 patients" can add a wrong
  member, but on the gold the rule adds 14 real members and 2 false ones.
- **Not fixed, logged as debt:** ranges wholly above the reference count, glued thousands
  ("kcal1,250", pre-existing), round-bracket guards that skip real citations, mid-clause
  enumeration "(1) examine", superscripts after a digit or "%", "vitamin D²", issue flags missing
  in four branches, affiliation markers.

## Reproduce

```
node scripts/jats-link-eval.mjs --gold <gold dir> --label v0.7.90 --boot 2000 \
  --compare <gold dir>/runs/v0.7.89-h2/summary.json
```
