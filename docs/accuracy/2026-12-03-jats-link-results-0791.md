# Results: citation-to-reference link accuracy, v0.7.91 vs v0.7.90

**Run:** 2026-12-03. **Plan:** `docs/accuracy/2026-11-18-jats-link-preregistration.md` (unchanged).
**Harness:** `scripts/jats-link-eval.mjs` (unchanged). **Gold:** the same 80 PubMed Central
open-access papers, renderer version 2 (13,008 gold links), held outside this repository. The
harness refuses to compare runs built on different gold, and it compared these two.

All numbers are produced by the harness. 95% confidence intervals are paper-cluster percentile
bootstrap, 2,000 resamples, seed 20261118. Verdicts follow the plan: PASS when the lower bound is
at or above the threshold, FAIL when the upper bound is below it, otherwise INCONCLUSIVE.
Thresholds: link precision 0.95, link recall 0.85, span position 0.95.

0.7.91 changes author-year detection, style detection, running-header and table-cell handling,
and the tie-break between references with the same first author and year (see CHANGELOG).

## Primary outcomes, v0.7.91

| Group | Papers | Link precision | Link recall | Span position |
|---|---|---|---|---|
| APA author-year (comma) | 16 | 99.8% [99.5, 100.0] PASS | 96.6% [94.5, 98.4] PASS | 99.6% [98.9, 100.0] PASS |
| Harvard author-year (no comma) | 16 | 99.2% [98.8, 99.8] PASS | 95.0% [92.0, 97.6] PASS | 99.4% [99.1, 99.8] PASS |
| Numeric, brackets | 22 | 100.0% [100.0, 100.0] PASS | 99.6% [99.1, 99.9] PASS | 100.0% [100.0, 100.0] PASS |
| Numeric, superscript | 22 | 98.4% [97.1, 99.4] PASS | 89.7% [85.1, 92.3] PASS | 100.0% [99.9, 100.0] PASS |
| Numeric, parentheses | 4 | 98.9% [97.8, 99.7] PASS | 98.8% [96.5, 100.0] PASS | 100.0% [100.0, 100.0] PASS |
| More than 100 references | 26 | 99.1% [98.4, 99.6] PASS | 95.2% [93.2, 97.1] PASS | 99.9% [99.7, 100.0] PASS |
| All papers | 80 | 99.2% [98.7, 99.6] PASS | 94.6% [92.9, 96.0] PASS | 99.9% [99.7, 99.9] PASS |

Counts (pooled): 12,306 correct links of 12,409 made, of 13,008 gold links (v0.7.90: 11,417 of
11,517). 12,288 of the 12,306 correct links have the exact span. Style paradigm correct: 80 of 80
papers (v0.7.90: 75).

## Before / after: v0.7.90 → v0.7.91 (point estimates, %)

| Group | Precision | Recall | Position | Paradigm |
|---|---|---|---|---|
| APA | 99.8 → 99.8 | 94.8 → 96.6 | 99.4 → 99.6 | 16/16 → 16/16 |
| Harvard | 99.2 → 99.2 | 85.5 → 95.0 | 97.7 → 99.4 | 16/16 → 16/16 |
| Numeric, brackets | 100.0 → 100.0 | 96.5 → 99.6 | 100.0 → 100.0 | 20/22 → 22/22 |
| Numeric, superscript | 98.3 → 98.4 | 78.6 → 89.7 | 100.0 → 100.0 | 19/22 → 22/22 |
| Numeric, parentheses | 98.9 → 98.9 | 98.8 → 98.8 | 100.0 → 100.0 | 4/4 → 4/4 |
| More than 100 references | 99.0 → 99.1 | 88.5 → 95.2 | 99.7 → 99.9 | 25/26 → 26/26 |
| All papers | 99.1 → 99.2 | 87.8 → 94.6 | 99.6 → 99.9 | 75/80 → 80/80 |

No estimate fell; the harness reported "no regression against the comparison run". Verdict
changes: Harvard, superscript, more-than-100-references and all-papers recall INCONCLUSIVE → PASS.
Every primary outcome now passes.

Harvard precision stayed at 99.2% (1,656 of 1,669 → 1,840 of 1,854). An intermediate build made
5 new wrong links there: 3 were ties between references with the same first author and year,
fixed by the co-author tie-break; 2 point at a reference the publisher's own markup gets wrong
(the text names two different works, the markup links both to one), so our link is the right one
and the gold's is not.

## What the remaining author-year misses are

Citations in the gold that v0.7.91 does not detect: APA 38 (v0.7.89 measurement: 62), Harvard
52 (216). Read by hand, they are: citations outside parentheses ("proposed by Horvath, 2013",
one eLife paper holds 14), prose before a member inside a paren ("reviewed by Katju 2012",
"Figure 2, Anderson & Andrade, 2017", "see discussion in Shuker 2010"), square-bracket years
("Roco et al. [2015]"), initials ("Wang C. et al., 2020"), two-word surnames without a particle
("Levy Karin et al. 2020", "Oude Munnink et al. 2021") and nested parentheses ("World Health
Organization (WHO), 2020"). These stay open (CHANGELOG, Not fixed).

## Check on papers outside the gold (no gold links)

Style detection was run, v0.7.90 against v0.7.91, on all 8,824 texts in the article
repository's AI-extracted corpus. 4 papers changed style, each read by hand:

| Paper (journal) | v0.7.90 → v0.7.91 | Reading |
|---|---|---|
| Nature Human Behaviour | APA → Nature (numeric) | correct: superscript numbers glued to words ("medicine1-9"); the 2 author-year parens name organisations |
| Scientific Reports | APA → Nature (numeric) | correct: 74 glued superscripts, 2 stray author-year parens |
| Royal Society Open Science | APA → AMA (numeric) | correct: numbered list, no author-year citation |
| Psychological Science (2011) | Harvard → APA | correct for the journal; both are author-year |

A first run of this check found a fifth paper, an APA paper in Psychological Science that cites
mostly in `;`-bundles, read as numeric. The stray and plain-digit rules had trusted a count that
misses bundled citations. The rules now read a member-level count of the body before the
reference list, and the paper is author-year again (`tests/styleBundleMembers0791.test.ts`).

Detections, old build against new, were compared on every paper whose style did not change
(see the corpus line below). Every gained or lost detection was listed with its text.

Final build, 8,824 papers: 606,013 → 607,291 detections. 1,529 gained (951 papers), 251 lost
(67 papers). Every lost detection was read or grouped:

| Lost | Count | Reading |
|---|---|---|
| Running-header copies (same citation 3 or more times, each at a page break) | 182 | correct: a title such as "A Replication of Pennycook et al. (2020)" printed on every page |
| A corrected detection within 120 characters | 45 | correct: the author behind a label ("SHH: Rand, 2016" was keyed "shh"), See kept as first author ("See, Morrison, Rothman, & Soll, 2011" was keyed without See), a year list now giving every year ("Vallacher & Wegner 1987, 1989"; v0.7.90 found only 1987, spanning the paren), folded name keys ("Bergþórsson" → "bergthorsson", "O'Keeffe") |
| Other | 24 | correct: table cells ("Self-developed (2020)", "Design (2020)", "Gender (2008)") and labels ("ACT: Koenig et al., 2008" keyed "act") |

Three real losses turned up across two rounds of this check and were fixed before release, each
with a test watched failing first:

- The surname See was stripped as the word "see" ("(e.g., See et al., 2011; ...)"): 6 citations
  in the APA reader. The Harvard reader rejected See in every position, which v0.7.90 also did
  (`tests/seeSurname0791.test.ts`).
- Blanking a running header also removed its brackets. A citation split by that page break
  then ran on into the next page's bundle and dropped "Allen & Mehler, 2019". Header brackets
  are now kept (`tests/consultRound2Fixes0791.test.ts`). Three detections gained only through
  that run-on (for example "per Powers et al., 2014)" behind a journal header) are gone again;
  v0.7.90 did not find them either.

## Reject counts (added before release)

`detectCitations` and `detectHarvardCitations` now take an optional `rejects` object, as the
numeric detector has since 0.7.90 (`docs/API.md`). On every 8th paper of the corpus (1,107 papers)
each detector was run with and without it: no output changed, and the totals were

| Detector | Counts (reason: total) |
|---|---|
| APA | duplicate:overlap 25,974 · bundle:unread-member 23,265 · contained 3,182 · duplicate:position 1,183 · header:masked-line 609 · sentence-connector 130 · digit-glued-index 29 · non-author-before-year 20 · common-word 14 · month-name 12 · see:lead-in 9 · org-lead 6 · see:surname 6 · table-cell:narrative 1 |
| Harvard | duplicate:paren 37,916 · duplicate:position 2,258 · header:masked-line 609 · month-name 56 · non-author-before-year 56 · common-word 25 · see:surname 14 · see:lead-in 11 · table-cell:narrative 1 |
| Numeric | header:masked-line 609 |

(Both author-year detectors were run on every paper, whatever its style, so these totals
describe the rules, not a style's papers.) Three counted rules fired neither on these papers nor
on any test text tried: `lead-word-only`, `duplicate:identity`, `duplicate:multi-year-span`. They
are wired to real branches but have no test. Every other key has one, watched failing with
counting switched off (`tests/authorYearRejects0791.test.ts`).

## A hang found by that check, fixed before release

The first run of that check never finished: the 0.7.91 Harvard detector did not return on one
APA paper of 57,000 characters (v0.7.90: 0.17 s). The 0.7.91 surname piece gained an optional
inner capital ("McCullough"), and five Harvard parenthetical patterns run case-insensitively.
There the inner capital matches any letter, so each word of a parenthetical comma list could be
split many ways and the matcher tried every combination: about ten times slower per word (seven
plain words, 8 s; v0.7.90, 0.05 s). The particle lists added a second reading of every "van der"
name. Those five patterns now use forms with one reading per word, which match the same names.
After the fix the paper takes 0.19 s, the JATS evaluation output is identical, and the slowest
call over the 1,107 papers was 0.45 s (`tests/harvardBacktracking0791.test.ts`, watched failing).

A synthetic stress run over eight name shapes, nine endings and four separators found one more
member of the same kind in the APA detector: a parenthetical list of "De La" surnames
(11 names, up to 4 s; 13 names, up to 46 s). v0.7.90 is as slow, so this is not new in 0.7.91;
it is logged as debt d-18b616.

## Reproduce

```
node scripts/jats-link-eval.mjs --gold <gold dir> --lib dist/index.js --label v0.7.91 \
  --out <gold dir>/runs/v0.7.91 --boot 2000 --compare <gold dir>/runs/v0.7.90/summary.json
```
