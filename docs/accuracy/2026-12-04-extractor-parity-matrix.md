# Extractor parity matrices (Q1), 2026-12-04

A parity matrix renders one fact (the same cited numbers, the same author and year, the same
reference fields) in every shape the tool claims to read, and requires the same reading in every
cell. A family with no matrix can read one shape and silently miss its siblings.

Every family below now has a matrix. All cells pass on the v0.7.93 candidate. All text is synthetic.

| Family | Test file | Axes | Cells | Failing |
|---|---|---|---|---|
| Numeric citations | `tests/extractorParityMatrix.test.ts` (A) | wrapper (square, round, Unicode superscript) × member shape (single, two-digit, list with and without space, range with hyphen / en dash / em dash, list + range, three-digit member with and without space) × position (mid sentence, before full stop, before comma, after a line break) | 104 | 0 |
| Reference fields | `tests/extractorParityMatrix.test.ts` (B) | style (APA 7, APA with `doi:`, Harvard, Vancouver, AMA, IEEE, Nature) × field (one entry, first author, year, volume, issue, first page, DOI, list number) | 51 | 0 |
| Author-year members | `tests/authorYearMemberParity0791.test.ts` | member shape × the two author-year detectors (APA and Harvard) | 40 | 0 |
| Author-year bundles | `tests/bundleMemberConnectorParity.test.ts` | bundle member × connector × position, plus prose and date controls | 187 | 0 |
| No-date and in-press years | `tests/nonNumericYearParity.test.ts` | "in press" wherever "n.d." is accepted, lettered "n.d.a", controls | 14 | 0 |
| Style detection vs numeric detection | `tests/styleDetectorBracketLabelParity.test.ts` | bracket label shapes counted by both | 3 | 0 |

## What the new matrices found

1. **Harvard quoted titles lost the journal, volume, issue and pages** (fixed in v0.7.93). In
   `(2014) 'Title', Journal of Test Methods, 27(3), pp. 412-430.` the title ran to the first period,
   which is the one in `pp.`, so it absorbed the journal and the locator. A title that opens with a
   quotation mark now ends at its closing quote; the journal locator also accepts `pp.` before the
   pages. Regression test: `tests/quotedTitleSourceFields.test.ts` (6 of 8 cases fail on v0.7.92).
2. **`(8,112)` in round brackets is not read as a citation.** This is decided behaviour, not a gap:
   with no space, the text reads as the number 8,112 (a count or a sample size), and the
   round-bracket detector rejects it on purpose (counted reject `paren:thousands`). `(8, 112)` with a
   space is read. The matrix asserts both.

## Cells deliberately left out

- Unicode superscript with a spaced list or an en / em dash range: superscript text has no
  superscript space or long dash, so the shape does not occur.
- Nature style issue and DOI: the style prints neither.

## Q4: style × feature coverage of the JATS link gold

The coverage table of the 80-paper JATS link gold (built by the article-finder gold script, written
next to the gold as `coverage.md`) gained the shape families added in 0.7.90 to 0.7.92 and the
reference-side fields, computed from the stored gold without rebuilding it:

| Feature | apa-comma | harvard-nocomma | numeric-bracket | numeric-paren | numeric-superscript |
|---|---|---|---|---|---|
| organisation author, in-text | 17 | 8 | – | – | – |
| organisation author, reference | 12 | 7 | 22 | 1 | 17 |
| surname particle, reference | 12 | 12 | 25 | 28 | 53 |
| superscript glued to the word | – | – | – | – | 3703 |
| "in press" / "n.d.", in-text | 0 | 0 | – | – | – |
| reference DOI / volume / issue / first page | 848 / 392 / 15 / 338 | 1031 / 198 / 166 / 196 | 1684 / 607 / 137 / 596 | 817 / 596 / 0 / 596 | 3903 / 859 / 0 / 859 |

Each new feature was checked by reading samples of its hits (organisation authors: every in-text hit
read, 25 of 25 organisation or group authors), and each zero was checked against a direct search of
the gold text: no gold paper cites an "in press" or "n.d." work in its body. Those four cells are
named gaps of the gold; the shapes are covered by the synthetic matrix `nonNumericYearParity`.
Citations inside table cells and Unicode superscript digits cannot occur in this gold (the renderer
skips tables and flattens superscripts), so they too rest on synthetic tests.
