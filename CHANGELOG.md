# Changelog

## 0.7.99

A link to an entry by another person of the same surname is no longer `matched`. Each fix has a test
that fails on the code before it (`tests/conflictingInitials.test.ts`).

### Changed: printed initials that contradict

- **"(C. Smith, 2020)" with only "Smith, A. (2020)" in the list is `suggested`, not `matched`.** The
  initial only chose between two entries; with one entry the link was `matched` at 0.98 with
  `exactAgreement: true`. Now `exactAgreement` is `false` and the confidence is under 0.75. The same holds for a later initial
  ("J. M." against "J. A."), hyphenated initials ("J.-P.") and any cited author, not only the first
  ("B. Jones & C. Smith").
- **What does not contradict stays `matched`:** the same initials, fewer of them on one side, none on
  one side, an accent left out, a given name that starts with the initial. Two-letter initials of
  romanised names ("Yu. V.") have several spellings, so they never block a match.
- **An alternative that rests on a tolerance has a confidence under 0.75** in `alternativeMatches` too.

### Added

- `initials` is set on every cited author, not only the first, and reads hyphenated, two-letter and up to four initials.
- `initialsUncertain` is `true` on a cited author when the letter may be the end of the sentence
  before ("... of vitamin D. Smith (2020) found"), or when it follows a given name ("Tanya L.
  Smith" has the initial T, not L). Such initials only rank entries, as in 0.7.98.
- `givenName` is the capitalised word before the initials, when it can be a given name. Of "Smith, A.",
  "Smith, L." and "Smith, T. L.", "Tanya L. Smith (2020)" now goes to "Smith, T. L."; 0.7.98 preferred "Smith, L.",
  or took the first one listed.

### Fixed

- **Hyphenated, two-letter and three or four initials before "et al." are read:** "(Jones J.-P. et al., 2020)",
  "Jones J. P. K. et al. (2020)". Such a citation was not detected at all.
- **A namesake cited just before no longer hides the initial of the next one.** In "(A. Li, 2019; C. Li, 2020)" each
  author keeps their own.
- **The suffix "III" is read whole;** "Smith, A. III" kept an "I" that read as an initial.

### Known limit

- Where a letter may end the sentence before, a real contradiction is not seen: "... vitamin D. Smith (2020)",
  "... the work of C. Smith (2020)" still match "Smith, A. (2020)". The initial blocks a match only inside the
  citation's own parenthesis, at the start of a text or sentence, and after words such as "by" or "However,".
- A contradiction by the last name of a list that the citation is cut from ("Jones, Price, & C. Smith, 2020") is not seen.
- A given name on its own does not block a match: "Tanya L. Smith (2020)" still matches "Smith, A. (2020)" when that is the
  only Smith listed, because the word before the initial can also be no name ("In Europe C. Smith (2020)").

### Measured against 0.7.98

- On 8,773 articles with 672,399 citations, 11 links in 8 articles change, and all 11 were read. Five
  `matched` links went to another author's work and now go to the right one ("(H.-K. Chen et al., 2019)"
  had matched "Chen, G."). Three `ambiguous` links are now `matched`, to the right work. Two `matched` links are `suggested`,
  because the printed initials differ from the entry's ("K. W. Brehm & Brehm, 1981" against "Brehm, S. S., & Brehm, J. W.").
  One link stays `ambiguous` and lists another entry first. No citation and no entry was lost or gained.
- The 80 articles with publisher-tagged links score the same as before.
- 4,780 tests pass.

## 0.7.98

Each fix has tests that fail on the code before it (`tests/lowercaseParticleOpening0798.test.ts`,
`tests/orgLowercaseLastWord0798.test.ts`, `tests/shortenedAuthorList0798.test.ts`).

### Fixed

- **An entry that opens with a lower-case particle is its own entry.** "'t Hart, P. (2013)",
  "van 't Veer, A. (2016)", "in 't Veld", "op de Beeck", "auf der Heide", "zu Guttenberg", "zur" and
  "vom" at the start of a line were joined to the entry before them, so the work was missing from
  the list. The left quote that word processors print ("‘t Hart") is read too.
- **Such a name inside an author list no longer costs the first author.** "Jansen, A., zu Knyphausen,
  D., & Bakker, C. (2016)" was read as Knyphausen and Bakker, so "(Jansen et al., 2016)" matched nothing.
- **A shortened author list keeps its first author.** In "Brandt, M. J., Geller, J., ... Woods, A. E.
  (2014)" the dots were read as the end of the entry before, so the work was listed under Woods and
  "(Brandt et al., 2014)" matched nothing. Also ". . .", and in the bare-year styles.
- **A long author list with "…" between the names no longer takes seconds to read.** Each "…" doubled
  the ways the splitter could match, so about 20 such names in a row could take over a second.
- **An OSF id printed apart from its link** ("OSF.IO/ JVZE5 Posit Team. (2023)") stays with the link; it was
  read as part of the next author's name.
- **A group author whose last word is printed in lower case is read,** in a citation and as the
  opening of an entry: "(R Core team, 2023)", "(JASP team, 2024)", "(Posit team, 2023)", "(Open Science collaboration, 2015)".
  "R Core Team (2023)" in running text was keyed "Team". Because "The US team (2012)" has the same
  form, such a citation counts only when an entry of the reference list opens with the name; others in brackets are counted as
  `organisation:lower-last-word-unlisted`, those in running text as `org-narrative:refused`.

### Measured against 0.7.97

On 8,773 articles with 672,396 citations, 5,375 more links are `matched`: 4,960 citations had no
match before, 397 were `suggested` and 18 `ambiguous`. No citation was lost; those read as "Team (2020)" are now
"R Core Team (2020)". Ten `suggested` links became `ambiguous`, because the list holds two works
that fit, and one `matched` link became `suggested`: "(..., Ryff, 2014)" had matched an entry that
0.7.97 had cut from the end of another entry's author list. The 80 articles with publisher-tagged
links score the same as before.

## 0.7.97

A link is `matched` only when the citation and the entry agree exactly. Each fix has a test that
fails on the code before it (`tests/matchCertainty.test.ts`).

### Changed: what `matched` means

- **A link that rests on a tolerance is `suggested`, never `matched`.** The matcher's tolerances
  (a surname one edit away, a surname that contains the cited one, a year one off, a different
  year letter) each scored above the auto-match threshold, so a citation whose reference is
  missing from the list was reported as `matched` to a different work: "(Wang, 2020)" to
  "Wong (2020)" at 0.93, "(King, 2020)" to "Hawking (2020)" at 0.97, "(Wang, 2019)" to
  "Wong (2020)" at 0.81, "(Smith, 2020a)" to "Smith (2020b)" at 0.79. These are now `suggested`
  with a confidence under 0.75. `matchDetails.exactAgreement` is `true` when the cited surname
  is the entry's own (the same name, or a whole word of it: "Berg" for "van der Berg") and the
  year agrees, `false` otherwise.
- **A later author of the entry is a tolerance too.** "(Lee, 2020)" with only "Kim & Lee (2020)"
  listed was `matched` at 0.89; it is `suggested`. So is a full organisation name against a
  full name that differs in a naming word ("National Institute of Mental Health" for "... of
  Dental Health", 0.93). A shorter form of the listed name ("Department of Health" for
  "Department of Health and Human Services", "US Census Bureau" for "United States Census
  Bureau") stays `matched`, as in 0.7.96.
- **An exact entry is not made `ambiguous` by a similar one.** "(Wang, 2020)" with both
  "Wang (2020)" and "Wong (2020)" listed read `ambiguous`; it is `matched` to Wang.
- **An entry that carries the whole cited name comes before one that only contains it.**
  "(Martinez et al., 2020)" with both "Martinez" and "Martinez-Escudero" listed, or "(United
  Nations, 2022)" with "United Nations Development Programme" listed too, is `matched` to its own
  entry in either list order. It must also fit the author count, the author order and any printed
  initial; otherwise the link stays `ambiguous`.
- **Two different entries are compared on their whole names.** Two entries whose surnames shared
  their first eight a-z letters ("Alexanderson" and "Alexanderov"), or held no a-z letter at all,
  counted as one, so a citation that fitted both equally was linked to whichever came first in
  the list; it is `ambiguous`.
- **A cited co-author the entry does not name is a tolerance.** "(Lee & Park, 2020)" with only
  "Kim, Lee, & Park (2020)" listed (0.90), and "(Klein, Hegarty, & Fischhoff, 2017)" with only
  "Klein, Hegarty, & Moore (2017)" listed (0.96), were `matched`; they are `suggested`. An entry
  that is itself cut short with "et al." stays `matched`.
- **An `ambiguous` link between two merely similar entries has a confidence under 0.75** as well.
- **"2020a" cited, "2020" listed is `suggested`,** not `no_match` (the mirror case, "2020" cited
  and "2020a" listed, was already a match); "n.d.-a" cited and "n.d." listed follows the same rule. "(Smith, in press)" against "Smith (2021)" is
  `suggested` as well: the rule for it existed and never ran.

### Fixed

- **An organisation's abbreviation is matched as a word.** "(WHO, 2020)" was linked to "Whorton
  (2020)", "(UN, 2019)" to "Dunning (2019)": the abbreviation was looked for as letters inside
  the entry's first author.
- **Two organisations with one abbreviation.** "(American Psychological Association [APA],
  2020)" was linked at confidence 1 to an entry of the American Psychiatric Association.
- **An organisation entry the parser took for a person** is compared as an organisation too:
  "(UN, 2008)" links to "United Nations. (2008)", and "VDB" does not link to "van der Berg, B.".
- **British and American spelling name one organisation.** "National Defence Research Centre" had no
  match in "National Defense Research Center".
- **A list number that names two entries is `ambiguous`.** The later entry used to win silently,
  at confidence 1, so the link depended on the order of the list (#1). A printed number outranks
  an unnumbered entry that stands at that position.
- **A narrative citation whose surname starts with a non-ASCII letter is read.** "Šimko et al.
  (2015)", "Østby (2019)" and "Čapek and Novak (2001)" were no citation at all, so their entries
  read as uncited, and "Ševčíková et al. (2015)" was read as "číková et al. (2015)": the
  narrative patterns, in the Harvard detector as well, were anchored on a word boundary that
  knows only ASCII letters (`tests/narrativeNonAsciiInitial.test.ts`). Surnames that start with a letter past Ÿ in Unicode
  order (Ź, Ż, Ž, Ș, Ț) are still not read.
- **A whole DOI is left whole.** "10.58079/pdf" was dropped, "10.1000/abc(1)" lost its closing
  bracket and "10.1000/PMC1234567" was dropped, and "10.1000/xyz/full/" kept its page word: the cuts for a trailing page word, bracket and
  PMC id now apply only to what follows a complete DOI.
- **The DOI and URL format checks read the prefix without regard to case,** and the suggested
  form holds the bare DOI once ("https://doi.org/http://doi.org/10.1000/x" before).

### Measured

- JATS citation-link test, 80 papers, 13,008 gold links, against 0.7.96: 6 items better, none
  worse; link precision 99.36% (12,636/12,718), link recall 97.14% (12,636/13,008). By status:
  30 correct links move from `ambiguous` to `matched`; 10 correct links move to `suggested`
  (7 from `matched`, 3 from `ambiguous`): the cited name, the year or both agree with the
  entry only within a tolerance.
- A reference entry removed from the list, one at a time (32 author-year papers, 160 entries,
  215 citations of a removed entry): 17 of those citations (7.9%) were `matched` to a different
  work before, 5 (2.3%) are now, and 12 are `suggested`. The remaining 5 agree with another
  listed work on first-author surname and year.
- Item-by-item comparison over 8,773 papers (680,050 citations) against 0.7.96: 5,291 citations
  in 2,342 papers change. 3,468 move from `matched` to `suggested` and 114 to `ambiguous`; 785
  become `matched`, and none goes from `matched` to `no_match`. 48 citation readings are gone and
  58 are new, mostly names that used to be cut at a non-ASCII letter.
- 4,459 tests pass.

## 0.7.96

Reference entries that ran into their neighbour, and the APA citation-form check. Each fix has a
regression test that fails on the code before it. Three second-model review rounds found further
members of each class; each was reproduced before it was fixed and is included below.

### Measured

- JATS citation-link test, 80 papers, 13,008 gold links, against 0.7.95: 79 items better, none
  worse; link precision 99.35% (12,635/12,718), link recall 97.13%, exact position 99.91%.
- Item-by-item comparison over 8,806 papers against 0.7.95: 2,628 papers change; 6,046 more
  citations are matched to an entry; 8,170 entry readings are new and 1,645 earlier readings
  (mostly two entries read as one) are gone. 289 links are removed; each was read: links to an
  entry cut out of another, to a wrong organisation or to a paragraph read as an entry, and
  positional links in column-numbered lists that pointed at the wrong entry.
- 4,332 tests pass.

### Fixed: readings found wrong when 0.7.94 and 0.7.95 were compared on 106 papers

- **A citation number after a sentence-ending stop is kept.** "reach 21.4 million by 2030.2 The"
  and "56% in 2023.7 Our" lost citations 2 and 7: 0.7.95's rule for a digit glued to a name
  ("Cytoscape7": only the next new number or a repeat close by) also held a digit after a full
  stop. It now holds only a digit glued to a letter.
- **A statistic's value in square brackets is no citation.** "(mean [SD] age, 42 [11] years" was
  read as citation 11, and the citations after it were then dropped as out of order. A number
  then a bracketed value, with SD, SE, IQR, range or CI named in brackets earlier in the clause,
  is skipped (present before 0.7.95).
- **A place before a narrative citation, across a line break.** "an experiment in⏎France, Pons
  and Liegey (2018)" read France as the first author; the place rule ran only when the
  preposition stood on the same line.
- **A footnote's number glued to its first author.** "5Gornick, Munzi et al. (2009) noted that"
  at the start of a note was taken for a catalogue's index entry and dropped. A number at a
  line's start before a citation that a sentence goes on from is now a footnote number; a
  catalogue entry ("3Aguinis and Vandenberg (2014), 7Aram …") is still no citation.
- **An entry split after an unfinished author list.** In a list printed without its numbers,
  "… Raichle, M. E. & Van⏎Essen, D. C. Trends …" was split at "Essen" and the leading authors
  were dropped. A line ending in "&", "and", an initial's comma or a name particle now goes on
  into the next, but only while the piece before is nothing but names and initials: a title line
  ending in "and" ("Young and old adults' concerns about morality and") ends its entry, and the
  next entry is no longer glued to it.
- **An entry cut after a comma or "&" kept the next entry.** An entry whose extracted text stops
  at "… in Study B," or "… Journal of Research &" took the next whole entry in (present before
  0.7.95). An entry that already has its "(year)." stays apart from a line that opens a whole new
  "Surname, I. … (year)." entry.
- **A paragraph printed in a list section is no entry.** "Phenotype definitions Discovery is
  conducted in the UK Biobank, …" was read as an entry and took two citations. A "name" with a
  sentence verb in it ("is", "were", "we") marks a paragraph.
- **A meeting where a work was presented is no citation.** "presented at the Population
  Association of America (2024), at the Divorce Conference (2024)" gave two citations (present
  before 0.7.95).
- **An organisation after "the" ending in Board, Office or Service is read whole.** "by the
  Conference Board (2020)" was read as a citation of "Board (2020)"; it is now "Conference Board
  (2020)". The surname Board ("by Board (2020)", "John Board (2019)") is unchanged.
- **In a numbered list an entry opens only at its number.** A journal read as "Surname,
  Firstname" before its year ("… counselling. Culture, Health & Sexuality. 2016;18(9) …") cut the
  entry in two, and its source, pages and DOI were left apart from its number (present before
  0.7.95; counted as `split:inside-numbered-entry`). This holds only where the numbers stand on
  their entries' lines; a name with initials and a second author or a year ("Rose KD. 2005",
  "Holland, P. W., Marletaz, F.") still opens an entry whose number was lost, while a journal
  ("Series B, Biological sciences", "World J. Gastroenterol. 2014;") does not. An entry numbered
  "1)" now has its number read; it stayed in the entry's text before.

### Fixed: reference lists

- **A short entry ends where the next one opens.** A line under 41 characters never ended an
  entry, a run of entries on one line under 200 characters was never split, and an organisation
  opening an entry ("JASP Team. 2023.") was not seen as an opening, so a short entry took its
  neighbour in and the neighbour's citations went unmatched. A short line that is a whole entry
  (author, date, title, stop) now ends it; two dated openings in one block split it; an
  organisation name before its date opens an entry in APA, Harvard, AOM and ASA shapes, but only
  after a whole entry (a date, then a title, then a source), including after a page range such
  as "5-6." or "101-119.". A line longer than 40 characters keeps its wrap, so an entry wrapped
  inside its editor list stays one entry.
- **What is not an entry opening.** A reply title ("Reply. Comment on Jones (2018)."), "In
  Proceedings of ... (2019)", a title naming a dated work, a capitalised title before a bare year,
  a journal before its year, and a prose note printed in a list ("Avakian and Roberts (2012a).
  Further ...") no longer open an entry. "(2) Revisited" at a line start splits only a list
  numbered "(1)", "(2)".
- **Authors, year, title with a stop after the year** (Royal Society style, "Walankiewicz W.
  2002. Breeding losses ..."): the surname is read alone for every author shape (one or two
  persons, et al., an organisation, a suffix). A year glued to its surname ("Hadfield2010") is a
  year when a wrapped numbered entry is rejoined, so that entry is no longer joined to the one
  before.
- **Every date form an entry prints.** An entry dated "(2008, Spring)" or "(2019, May 5-7)" had no
  year and was dropped from the list; an organisation dated "(2020, March 11)" never opened an
  entry. One date definition (year, suffix, month or season, day, day range, n.d., in press) now
  serves every step that splits a list or reads an entry's year.
- **An entry after a DOI, URL or PubMed number.** An entry that ends in its locator has no stop
  after it ("… doi: 10.1056/NEJMoa1011205 CDC (1981b). …"); the organisation entry after it is
  now split off. Text that goes on in the same entry ("… Accessed March 5, 2020.") is not.
- **Organisations named "U.S. …" or "U.K. …"** open an entry.
- **An '&' organisation is one author.** "Ernst & Young Global" or "Marsh & McLennan Companies"
  (no comma, no initial, an organisation or company word) is one organisation; "Smith & Lee",
  "Smith J & Lee K", "De Dreu & Nijstad" and "Lee & Van Lange" stay people.
- **An entry that ends in a bracketed note.** A title followed only by "(A. Evans, Ed.).",
  "(Vol. 2)." or "(Original work published 1340)." now ends an entry, so an organisation entry
  glued after it is split off.
- **A role after the author list is no author.** "Smith, J. (Ed.). (2010)." read "J. (Ed.)." as
  a second author; so did "(Illus.)", "(Narr.)", "(Prod.)", "(Chair)", "(Coord.)" and two roles
  joined ("(Ed. & Trans.)", "(Eds. and Trans.)"), and "Smith, J., Lee, K., et al. (Eds.)" kept
  only Smith (present before 0.7.95). One list of roles now serves the reference reader and the
  citation detector. A role after each contributor, as APA 7 prints films and recordings
  ("Geller, P. (Director), & Spencer, R. (Producer)."), is dropped too; "P. (Director)" was read
  as an author. A list with two "&" ("Williams, M., & Ahlberg, J. (Producers), & Morris, E.")
  lost its first author (present before 0.7.95).
- **The end of an entry that opens the next one.** "The Social Science Journal. Advance online
  publication. Defense Logistics Agency. (2019)." was read as one organisation's name; a phrase
  that only ends an entry ("Advance online publication.", "Manuscript submitted for
  publication.") now goes back to the entry it ends, and so does the rest of a web address cut
  at a line end ("…/All_about_" + "Risk_for_Prediabetes….pdf American Diabetes Association.
  (2017a)."). An "(n.d.)" after a page range, a place or a publisher ("… New York, NY: Academic
  Press. BBC. (n.d.).") does not open an entry there.
- **Undated works with a letter.** An entry dated "(n.d.-a)" (APA 7) or "(n. d.)" lost its year
  and its authors ("Smith;J. ("), two lettered undated entries by one author were read as one,
  and a short undated entry at the end of a list was joined to the entry before it; the citation
  detector did not read "(Smith, n.d.-a)", "Smith (n.d.-b)" or "(Smith, n. d.)" at all (present
  before 0.7.95). One definition of an undated date ("n.d.", "n. d.", "n.d.a", "n.d.-a") now
  serves every reader, and "n.d.-a" is listed under the year "n.d." with the letter "a", as
  "2019a" is under 2019. The lettered forthcoming form APA 7 uses, "(in press-a)", is read the
  same way (year "in press", letter "a"); before, both the entry and the citation were dropped.
  A citation's letter now decides between one author's undated works, so "(Merriam-Webster,
  n.d.b)" is no longer linked to the "n.d.a" entry.
- **A part of a work opens no entry.** "… guidance. Volume I. Human health evaluation manual …"
  was split at "Volume I." as if it were an author and an initial (present since before 0.7.95);
  "Volume", "Part", "Chapter", "Section", "Appendix", "Supplement" and the like followed by a
  number or letter now stay in their entry.
- **An entry that ends without a stop, a page header between entries, a list number after a web
  address** (all present before 0.7.95). An entry ending in a web address cut after "/" ("…
  -lei sten/ Statista. (2019c, February 28).") or in an ancient work's original date ("(Original
  work published ~500 BC) Statista. (2017a).") kept the next entry inside it, so "(Statista,
  2019c)" had no entry of its own. A page's running head left between two entries ("… doi:
  10.1002/per.1996 Sun, Vazire Wilson, R. E., …") was read as the next entry's first author; it
  now stays with the entry before, counted as `split:running-head-before-opening`. A web address
  ending in "-" or "/" before the next line's "22. Bhattacharyya M, …" swallowed entry 22.
- **One author before a title, year after the source.** "Gardner B. A review of habit. Health
  Psychology Review. 2015; 9 (3)." had its whole title read as the author's name, so "(Gardner,
  2015)" found no entry by Gardner; the "Surname Initials." list at the start is now the author
  list when the year comes after the source.
- **More openings in a list printed as one run of text** (all present before 0.7.95). A lead
  author with "et al." ("… (doi:10.7717/peerj.473) Muir WM et al. 2008 …"), a person's opening
  with its year right after a page range or an article number ("…, 473-480. Muir WM, Smith J.
  2008 …"), two Vancouver names whose year follows the journal ("… 295-336. Grolnick WS, Ryan RM,
  Deci EL. Inner resources …"), and an entry marked with an asterisk for a meta-analysis ("…
  (Original work published 1985) *Gelman, A., …") each stayed inside the entry before; in a list
  without numbers that also shifted every later citation by one entry. Each now opens its own
  entry. Still open: single-author entries whose year follows the journal ("Gagné M. Title.
  Journal. 2003; 15 (4) 372-390.") in such a list.
- **Further entry boundaries** (all present before 0.7.95). An entry ending in a DOI or web
  address whose last character follows a dot, then a bracket or a stop ("(doi:10.1111/j.1532-
  7078.2007.tb00230.x) Meyer M, …"), now ends there. A surname with a capitalised particle ("De
  Roni P,", "Van der Meer, L.") opens an entry. A place of publication ("London, England: Sagwan
  Press.") is no longer read as an author, which had cut the entry and kept the next one
  ("Statista. (2017a).") merged.
- **Not entry openings** (0.7.96). The running-head rule added in this release now applies only
  after a whole entry, so a journal name inside an entry run together from two columns
  ("Perceptual and Motor Skills, D. (2019).") no longer cuts it. A numbered note under the
  References heading ("1. Although many researchers theorize …") no longer counts as an entry
  when a short list is re-read in other styles (it had switched the list to the numbered
  reading, dropping co-authors and initials), and is dropped from an author-year list.
- **Organisation names and Vancouver years** (0.7.96). An organisation printed partly in lower case
  ("Committee on publication ethics. (2019).") or followed by its acronym in brackets ("General
  Data Protection Regulation (GDPR). (n.d.).") now opens an entry in every position (own line,
  run of text, Harvard, bare year); the lower-case form needs an organisation word in the name.
  An entry dated after its journal ("Behavior Research Methods. 2007; 39 (2) 175-191.") counts
  as a whole entry before such an opening, and a one-author Vancouver entry with that date
  ("Gagné M. … 2003; 15 (4) 372-390.") opens on its own with one author and its year.
  A web address cut after its "/" whose last part was printed apart ("https://hrs.isr.umich.edu/
  about U.S. Bureau of Economic Analysis. (2024, March 13).") now ends its entry there.
- **Openings kept after the corpus comparison** (0.7.96). Three earlier 0.7.96 changes had taken
  away boundaries the corpus run showed were right. The entry after a place of publication and its
  publisher ("… Oxford, England: Blackwell. Kovács, Á. M., …") now opens right after them. A dated
  entry whose name holds lower-case words ("BBC climate change poll. (2010).") is kept, not
  dropped as prose. Digits inside a DOI ("10.1037/0022-3514.70.5.945.") are no longer read as a page
  range. An accented initial ("Kovács, Á. M.") is an initial in every opening shape.
- **A numbered entry printed after the one before on the same line opens at its number**
  (present before 0.7.95). "… (doi:10.1093/applin/7.2.167) 24. Özdemir Ç, Rezvani SA. 2010 …" was
  cut at the name, so "24." stayed as the tail of the entry before; with the accented initial read
  as an initial, a list lost the numbers of both entries and its citations became unverifiable.
  The entry now opens at the next number after the entry before, also when its name opens with a
  lower-case particle ("24. de Vries C, …"), which no opening pattern read.
- **Numbered lists whose numbers were printed apart.** Where the list numbers were extracted as a
  separate column and the entries no longer match them one for one, numbered citations are
  reported as unverifiable instead of being linked by position. 0.7.95 found fewer entries in
  some of these lists (two entries read as one), so the count happened to match and links were
  made by position; after the first merged entry every such link pointed one entry off.

### Fixed: matching organisation citations

- **Two organisations that share only naming words are two bodies.** "(Pew Research Center,
  2014)" was linked to "Consumer Reports National Research Center. (2013)", and "American
  Psychiatric Association" could stand for "American Psychological Association": the names were
  compared on shared words that include "Research", "Center", "National" and "of", and on a
  shared abbreviation ("APA"). Only the words that name the body now count (every one of the
  shorter name's, written out or, for a word printed in capitals, as initials, so "US Census
  Bureau" still matches "United States Census Bureau" and "NICHD Early Child Care Research
  Network" its spelled-out name), and when both sides print a full name, a shared abbreviation
  does not decide. A two-letter abbreviation stands only for the body it is known to name ("US",
  "UK", "EU", "UN"), so "UK" is not the University of Kentucky; an abbreviation printed alone
  stands for the whole other name, so "APA" is not the "American Psychological Association Task
  Force on Statistical Inference", while "CDC" still stands for the "Centers for Disease Control
  and Prevention", "DPP" for the "Diabetes Prevention Program Research Group" and "NIAAA" for the
  "National Institute on Alcohol Abuse and Alcoholism" (a joining word gives a letter only when
  the abbreviation needs it).

### Diagnostics

- `parseReferences(text, style, rejects)` now also counts what the list splitter and the entry
  filter turned down (`split:*` and `entry:*` reasons, listed in docs/API.md), so a corpus run
  can tell an entry that was dropped from one that was never there.
- Every reason the readers count is now listed in docs/API.md; three Harvard name-list reasons
  (`list:too-short`, `list:prose-before-et-al`, `duplicate:list-span`) had no row, and a test now
  reads the reasons from the source and fails on one without a row.

### Fixed: APA citation-form check (`validateCitation`)

- "(Smith et al. 2020)" was reported as missing parentheses; the comma is what is missing. Each
  check was one pattern over the whole text, blind to parentheses and to the author's shape. The
  check now reads each parenthesis (nested and unclosed ones included) and each ";" member: a
  missing comma is found for any author shape and in any member, including a second author-year
  after "and" or "see also"; missing parentheses only outside them; "et al" without its stop
  anywhere; three names in any script and in narrative form.
- Not reported as citations: dates ("born in Boston, 1985", months, seasons), events ("(Tokyo
  2020 Olympics)"), places, a university with commas, initials, "Jr." and a sentence's lead word.
  Years from 1500 and reprint years ("1856/1953") are read.

### For consumers

- No API change. Papers whose reference list had short or run-together entries now match more
  citations; re-run them to pick up the matches.
- **Year shape of a lettered undated entry.** `ParsedReference.year` for an entry dated
  "(n.d.a)" was the string "n.d.a"; it is now "n.d." with `yearSuffix` "a", the shape citations
  already had and the one "2019a" has. Code that keys an entry on `year` alone, or that compares
  it with the string "n.d.a", must add `yearSuffix`.

## 0.7.95

Every open defect in the backlog, and the ones found while fixing them. Each fix has a regression
test that fails on the code before it; the classes a second-model review found are listed under
"Found by review".

### Measured

- JATS citation-link test, 80 papers, 13,008 gold links, against 0.7.94: link precision 99.22%
  (12,629/12,728) → 99.35% (12,633/12,716), link recall 97.09% → 97.12%, exact position 99.88% →
  99.91%. 37 items better; 2 worse, both superscript links lost to the lone-digit rule, which
  removes 16 false links.
- Item-by-item comparison over 8,806 papers against 0.7.94: 3,165 more citations matched to a
  reference, 900 fewer unverifiable and 194 fewer with no match; 626 false DOI citations of the
  paper's own DOI (67 papers) are gone. Every dropped citation and every lost reference group was
  read; the drops are running heads, page footers and the cases named below.
- 3,341 tests pass.

### Fixed: in-text citations (both author-year readers)

- **A lost opening bracket.** A citation list whose "(" the text extraction dropped ("as shown
  Lee, 2020) and") is read. A "(" is written back only where no earlier "(" may be the opener, and
  "(n = 5)" counts as a closed bracket.
- **Enumerators inside a parenthesis.** "(three groups: a) controls, b) Koch, 2020; Lee, 2016)",
  "((a) Koch, 2001; (b) Lee, 2003)" and "i) ... ii)", "1) ... 2)" read every member; before, the
  enumerator's ")" closed the parenthesis and nothing after it was read.
- **Bracketed members and long parentheses.** "[Koch, 2020]" inside a list is one member; the
  scans that decide this no longer stop after 600 characters, and see a blank line of spaces,
  tabs or a zero-width space.
- **Line ends.** A note wrapped over one Windows line break ("McAdams (2013b, Chapter" CRLF "7)")
  is read; before, one CRLF counted as a blank line and the citation was lost.
- **Lead words, connectors and places.** A narrative note is one shared pattern in both readers.
  Then, Yet, Later and Here can be surnames before "et al." or "and". A connector before a
  same-author year list ("However, Lee et al. (2020, 2021)") is dropped in both readers. A country
  heading a name list is dropped only after a place preposition ("In Spain, Lee (2001, 2003)"),
  so "by Ireland, Smith, and Lee (2001)" keeps Ireland; "To, Chan, and Lee (2018)" keeps To.
- **Two-word surnames and prose words.** "(Levy Karin et al. 2020)" and "(Schmid Mast, 2004)" keep
  both words inside a parenthesis; a lead or prose word is dropped instead ("(Recent Smith 2020)",
  "(Compare Lee, 2001)", "(Using ...)", a month).
- **Name lists in the Harvard reader.** "Kim & Lee (2010)" is two authors; a list of three or more
  names, or names before et al., is keyed on its first name; "(n = 40, Lee 2001)" keeps Lee.
- **Footnote digits, reprints, glued et al.** A footnote digit glued to a citation is read past.
  A reprint year "(Riegl, 1903/1996)" is keyed on 1996, the year its reference is listed under, in
  both readers and as a list member; "Schwartzetal.,1997" and "Smith,et al." read the same in both.

### Fixed: numeric citations and style

- A glued thousands count after a count noun ("patients1,234", "children1,050") and a lone name
  digit that fits nearby citations by chance ("Cytoscape7", "H3K4me3") are no longer read as
  citation numbers. A far-tail list glued to any other word or after a stop ("perfusion150,199",
  "outcome.2,436", "MERS-CoV28,29,50") is still a list.
- Software, standards, legal and taxonomic forms ("(SPSS, 2017)", "(Roe v. Wade, 1973)", "Homo
  sapiens (Linnaeus, 1758)") no longer count as author-year evidence in style detection, so a few
  of them cannot route a paper with a numbered list to the author-year reader.
- **New: `detectInlineFullReferences`.** A numeric paper that cites a work inline with its whole
  reference ("(Palermo et al. 2018 J. Exp. Psychol. 44, 503-517)") gives one author-year citation
  per work; `analyze` calls it for numeric styles.

### Fixed: reference lists

- Unnumbered entries in a numeric list (numbers printed apart from the entries) are split at each
  author opener, also after an entry with no closing full stop; an entry opening with a lowercase
  particle ("de Abreu MS") is not joined to the one before; "Hadfield2010" and "Hou K et al. 2022"
  read their author and year.
- Organisation entries ("Truven Health Analytics. 2016 ...") read one group author; a wrapped
  journal line ("N Engl J Med. 2010 Mar 4;362") is not one; "Smith Jr. 2001" is a person.
- A title that opens in lowercase ("2016 ggplot2: ...", "2016 mRNA levels ...") is read as the
  title; before, the authors ran on into it and the journal was read as the title.
  "Hadley Wickham. 2016 ggplot2: ..." starts its own entry in both the numeric and the author-year
  reference reader, when the line before ended an entry; before, it joined the entry above.
- "Vol. 3, No. 2, pp. 1-9" locators; a Harvard source after a quoted title.
- Every reference section of an author-year paper is read (software references before the list).

### Fixed: matching

- DOIs joined by "," or ";" are read one by one; when two references share a DOI both are kept,
  the second as an alternative, and the citation takes the first one's year.
- An author-year citation in a numeric paper is matched by author and year, not by number.

### Changed: citation spans

- A parenthesis holding one citation after a lead-in or with a name particle is the citation's
  span, as a plain "(Smith, 2001)" always was and as the Harvard reader already read it:
  "(see Muter, 1978)" and "(Van Bavel et al., 2020)", not "Muter, 1978". About 12,000 citations in
  the 8,806-paper comparison corpus moved; author, year and match are unchanged.
- A narrative citation followed by a ';' list inside its parenthesis spans itself only:
  "Oberauer (2001, 2002" of "Oberauer (2001, 2002; see also Cowan, 2005)"; the members after the
  ';' are their own citations.

### Found by comparing with 0.7.94

The JATS link test and an item-by-item comparison over 8,806 papers found values the first 0.7.95
build read worse than 0.7.94; each is fixed with a test that fails on that build: a far-tail glued
list read as a count (87 superscript links); a two-word ';'-list member with a line break kept only
its last word ("European⏎Union" → Union) or was typed 'single'; the surname See dropped from
"See, Petty, and Fabrigar (2008)"; a group or construct read as a first author ("Southern Italians,
Latrofa et al."); an organisation's article cutting its head ("The North American Society of ...").

The same comparison found a running head read as an author: the repeated-line mask counted each
half of a Windows line break as a line, so a head two lines from its page break counted as away
from it, and a short head ("Collabra: Psychology") was under its length floor; its last word became
the author of an "et al., 2021)" that opened the next page. Both are fixed. In that paper, "Rivers
et al. (2021, Experiment 1, between-partic-" whose parenthesis a footnote and a page break
interrupt is no longer read (0.7.94 read it across the footnote): a narrative parenthesis that does
not close before the paragraph ends gives no citation, in both readers.

A second comparison found four more, each fixed with a test that fails on the earlier build: a
narrative note longer than 80 characters (a quoted definition) or holding a short parenthesis
("volume 56 (3)") lost its citation, so notes now run up to 300 characters; a ';' list continued
after a page of body text, its "(" more than 600 characters back, had a "(" restored inside it that
cut off a member (the look-back is now the same 2,000 characters as the scans that read the list);
a space or a line break between "(" and its year ("Roese and Hur (⏎1997)") was read by neither
reader, nor by 0.7.94; a list member with a sentence of prose before its name (a footnote and a
page end inside the list) was lost, since 0.7.94 read it only while the running head ended the
prose. Reading that member brought out a gap 0.7.94 shared: a ';'-list member of two names with a
comma before "and" or "&" ("Friedman, and Pekrun, 2009") was dropped by the author-year reader,
which allowed that comma everywhere else; the Harvard reader read it. Two losses are by design: "Weiner's (1985," cut by a page break before its
")" (the paragraph rule above), and "Hertel, Hayes 1994", a running head that 0.7.94 read as the
authors of "(Wegner, ... 1994)".

The same comparison showed a defect 0.7.94 shared: a page footer that prints the paper's own DOI
("PLOS ONE | https://doi.org/... 3 / 15", a bare DOI under each page, "Please cite this article
as: ... http://dx.doi.org/...") was read as a citation given by DOI. Where a copy of the footer sat
inside the reference list, the reference it interrupted (in one paper a book) took the DOI, and
every footer in the body was linked to it: 11 to 14 false citations per paper in the three papers
read. The own DOI is now read from a footer repeated on three or more pages; it is never a DOI
citation and no reference takes it; the footer is masked before the reference list is read,
including a copy the extraction joined into the middle of an entry; and a line holding only a DOI
that repeats at page breaks counts as page furniture.

The look-behinds added in this release rescanned a run of spaces from each space in it, so time grew
with the square of the run (400 pages with a 5,000-space line took 27 s); each now sits behind a
look-ahead for its first character, with the same matches. Over 295 papers, two alternating timing
runs gave 25.6 s and 12.8 s for 0.7.94 and 22.2 s and 15.8 s for this release (slowest paper 0.53 s and 0.22 s;
0.29 s and 0.28 s).

### Found by review

A second model (one provider, two rounds) read the change by class. Confirmed and fixed: a
locator's ")" inside an outer parenthesis taken for an enumerator; a journal line read as an
organisation entry; a place or "To" dropped from the head of a name list; a prose word joined to a
surname; a DOI citation's year taken from the last reference sharing the DOI; "Smith Jr." read as
an organisation. Not reproduced: an author list wrapped after a comma splitting an entry; labels
read as inline full references; "(Smith 2001, Jones 2002)" losing a member.

A third round read the fixes the comparisons brought. Confirmed and fixed: an abbreviation between
two names ("Smith vs. Jones, 2001", "Smith resp. Jones") counted as a sentence end, so the first
name was cut off; a citation inside a narrative citation's note ("Lee (2001, see also Smith,
2005)") was read by the Harvard reader but dropped by the author-year reader as contained in the
narrative (also in 0.7.94); the own-DOI mask had no end boundary, so it could blank the head of a
longer DOI. A footer's DOI joined into an entry's title ("... adolescence: 10.3389/... a
meta-analytic review") is now blanked too, and a line holding only a DOI is no longer page
furniture, since the DOI reader never reads the own DOI and masking such a line could hide a real
DOI citation. Kept as a documented limit (README): an identical data DOI line under three or more
tables would be read as the paper's own DOI. Tested and left: an unclosed "(" earlier in the text
("Fig. 1(") stops the author-year reader from writing back a lost "(" later on, at 600 characters
as at 2,000, so that citation is missed rather than misread; a "Step 1)" enumerator before a list
did not split a member.

The release review probed organisation authors in every position. Fixed in both author-year
readers: a narrative organisation with no "and" ("World Health Organization (2020)") was keyed
on its last word or read as persons; an organisation with one word before "and" ("Food and
Agriculture Organization", "Food and Drug Administration") was keyed on "Organization" and dropped
from a ";" list; an organisation whose name holds a comma list ("Department of Health,
Education, and Welfare") was cut to its last word in every position. After a refused
organisation run the Harvard reader retried past a name the lead cut had moved over, and read
"Jones and Smith and Brown (2019)" twice, once as a single author named "jones and smith and
brown" (also in 0.7.94). Its drop of a person reading inside an organisation is now counted
(`duplicate:org-span`). A second-model round on this change (Sonnet, one provider) found seven
more, each reproduced: a page or second year after the year ("World Health Organization (2020,
p. 4)", also "Centers for Disease Control and Prevention (2020, p. 4)" in 0.7.94) still keyed the
name on its last words; two sentence ends before the name cut it at a wrong offset; "St." or
"Natl." inside a name was taken as a sentence end; a heading line holding an organisation name was
joined to the person cited below it ("Department of Psychology⏎Smith (2020)"); a prose lead-in
("Based on", "Recent") was kept in the name; "University", "Corporation", "Laboratory",
"Collaboration" and "Institution" were no organisation nouns. All fixed. Kept as documented limits
(README): a list before the noun loses its first item, a title before the name stays in it, and a
first name before a surname that is an organisation noun ("Maria Bureau") reads as one organisation.

The release comparison over 8,806 papers then read every citation this change touched (197 in 142
papers; references unchanged). Fixed from it: a name wrapped by a line break ("the Open⏎Science
Collaboration (2012)") was cut at the break as if the line before were a heading; "Name. (1998)",
a reference-list entry, was read as a narrative citation; and five citations stopped matching once
keyed on the whole name, because the organisation matcher compared words with their punctuation
("Psychiatric Association, A."). A second comparison then showed that accepting the organisation
name anywhere in an entry gave 572 citations a link, and the ones read were wrong ("Pew Research
Center (2015)" linked to another author's 2015 report published by Pew), so the name counts only in the entry's author slot; an
entry whose organisation author was misread as a title is not found (README "Known limits").

### Dependencies

- jest's glob, minimatch and test-exclude are pinned to fixed releases through `overrides`;
  `npm audit` reports 0 findings, and coverage still runs.

## 0.7.94

Citation reading in tables, after prose lead-ins, and in glued superscripts; citations given only
as a DOI; damaged DOIs; organisation and particle surnames read one way everywhere; initials
separate two first authors who share a surname. Every fix has a regression test that fails on
0.7.93, and every guard added against a false reading has a control that was watched failing on a
candidate build.

### Measured

- **JATS link gold (80 papers), against 0.7.93:** link recall 94.8% → 97.1% (12,327 → 12,629 of
  13,008 gold links), link precision 99.2% → 99.2% (12,629 of 12,728), exact position 99.9%,
  paradigm 80/80. By style: superscript recall 89.8% → 94.2% (4,620 → 4,847 of 5,147; precision
  98.4% → 98.6%); APA 96.7% → 98.7%; Harvard 95.2% → 97.4%; numeric round brackets 99.6% → 99.8%;
  numeric square brackets unchanged at 99.8%. Items better 402, items worse 1: one new link to
  reference 200 in a paper where the gold leaves that citation untagged (the text cites [200]
  right after [196] and [199]); it is accepted by name in the gate's accept file.
- Candidate builds the gate refused, and what changed because of it: reading every acronym with a
  glued number as a citation when it fitted the numbers nearby added 226 false links (gene names
  such as "ACE2"), so an acronym now must carry the next new number and may not sit in a list of
  genes or before the first citation; a rule that dropped a capitalised word before
  "Name et al. (year)" dropped the first of two authors ("Murray, Holmes et al. (2009)") about 35
  times in the release corpus diff, so it now drops only a word that reads as prose.

### Fixed: in-text citations

- **Tables.** A table row extracted line by line can put the next column's first word between an
  author run and its "(year)" ("Baccini and Sattler Western / (2021)"); the neighbouring word was
  read as the author and the real authors were lost. Both author-year readers now take the authors.
  Table citations whose names are missing from the extracted text cannot be recovered.
- **Lead-ins and trailers.** A citation after prose the fixed lead-in list did not name
  ("reviewed by", "package geomorph,", "as discussed above:") or before trailing text
  (", Appendix 2", ", see Table 1", ", for examples in insects") was dropped. Also read now: a
  label before a three-author member, "Wang C. et al.", "et al.." with a doubled period, an
  organisation with its abbreviation in a nested parenthesis ("(World Health Organization (WHO),
  2020)"), a citation or year in square brackets ("[Schelkunov et al. 2015]", "Roco et al.
  [2015]"), "Name et al., year" with no parenthesis, a term with a nested abbreviation before a
  list member, and the capitalised particles Vander, Vanden, Ver and Oude.
- **"Name, Name et al. (year)".** A prose word before "Name et al." is dropped ("Further,", "While
  in Spain,", "In their Introduction,"), while two authors stay two authors. A lowercase word before
  a place ("of Xenopus, Roco et al.") still reads the place as an author, as in 0.7.93.
- **Particle surnames have one reading** in both author-year readers and the reference list:
  two stacked particles ("Garcia de la Cruz"), a Portuguese "e" ("Costa e Silva"), a hyphen into a
  particle ("Kordes-de Vaal"). Before, one input could be keyed three ways.
- **Year ranges and year lists.** "Okonkwo (2019–2020)", "(Okonkwo 2019–2020)", a range inside a
  list or after "et al." are read in both readers; "Ross (1999, 2001)" keeps its second year in the
  Harvard reader. Lifespans ("Mozart (1756–1791)") stay unread.
- **A list member's `raw` is the text as written** at that member ("Kim 2003"), no longer a rebuilt
  parenthesis ("(Kim, 2003)"). Callers that displayed `raw` see the original text. Every member of
  a year list carries the whole list as written ("Ross (1999, 2001)", "(Lee, 2001, 2003)" for each
  year), never a bare "2001"; positions stay per member. A locator before the closing parenthesis
  stays in it ("Lee (2001, 2003, p. 5)"), and the Harvard reader's `normalized` is the whole list
  too, as the APA reader's already was. A year list ends at a paragraph break: a blank line (any
  line-terminator kind with only whitespace between, or a paragraph separator) closes it, so a year
  on the far side is not a member; a single wrapped line, or a comma alone on a line, does not.
- **"See" opening a lone parenthesis** follows the same surname rule as list members: "(See, Lee &
  Kim, 2001)" keeps See as an author, "(See, Valenti, et al., 2013)" drops it.
- **Organisations with "and"**: "Substance Abuse and Mental Health Services Administration, 2020"
  is one author (it was keyed by its last word); two organisations joined by "and" are two; a name
  ending in "Inc." is read in a narrative; the Harvard reader no longer reads "Centers for Disease
  Control and Prevention (2020)" as two people.
- **Initials** written with a first author ("Wang G. et al. (2020)", "S. Lee") are kept, the
  reference parser reads "Wang C." and "Ho C. S." as surname plus initials, and the matcher uses
  them to choose between two references whose first authors share a surname (APA 8.20). Before,
  the citation linked to the first one listed.
- **Citations given only as a DOI** ("as shown in https://doi.org/10.…") are linked to the listed
  reference with that DOI (new `detectDoiCitations`, citation type `doi`, match method `doi`). A DOI
  that is not in the list (a data set) is not a citation.
- **Mixed-style papers.** A numbered-list paper with at least 30 bracket citations and at least
  eight times as many as author-year forms is numeric. Two corpus papers whose prose named works in
  titles or taxonomic authorities ("(Péron & Lesueur, 1807)") were read as APA and lost 254 bracket
  citations.
- **Style detection** counts author-year citations member by member in every clause; citations
  inside ";"-lists counted zero in five of them. A month range ("(July-October 2017)") and the
  last word of an organisation name ("(World Bank 2011)", "(R Development Core Team, 2017)") are
  not counted: in the release corpus diff, three such forms made two bracket papers (79 and 35
  citations, reference numbers lost in extraction) read as APA.
- **Lowercase names inside an author list** ("Ridderinkhof, vanderMolen, Band, & Bashore, 1997",
  "Jones, de-Wit, …", "De keersmaecker, …", a name whose capital was lost in extraction) are names,
  not a prose lead-in: the APA reader keeps the whole member, and the Harvard reader no longer reads
  only its last two authors.
- **A bracketed citation wrapped over one line** ("[Evans, Hawkins, & Brown," with "2017]" on the next line) is read; a
  blank line inside the brackets still ends it.
- **A glued number earlier in the sentence** ("used 2AFC items taken from Koriat and Adiv (2011)")
  no longer drops the citation as a numbered catalogue entry; the catalogue guard now needs an
  author list between the number and the citation (this form was already lost in 0.7.93).
- **A bracketed citation inside a parenthesis** ("(for an example [SpAM; Koch et al., 2020], see
  Hout, 2013; Lee, 2016)", "(as Roco et al. [2015] showed; Hout, 2013)") is one more list member
  when another citation follows it in that parenthesis; the members after it are read too. A
  bracket with no citation after it still reads as its own parenthesis, so shapes only that form
  reads ("[Riegl, 1903/1996]", glued "[Schwartzetal.,1997]") are kept, and a comma right after
  the bracket does not open the next member ("(see [Koch, 2020], Lee, 2016)").
- **"Overall" and "Still" as surnames** right before "et al." or "and Name (year)" are read as the
  author ("Equally, Overall et al. (2003)" gave the first author "Equally" in 0.7.93).
- **Two-word surnames before "et al."** ("Levy Karin et al. 2020", "Novák Vanclová et al. 2020")
  are read by both readers, keyed by the last word.

### Fixed: numeric citations

- **Glued superscripts** after a Greek letter ("IL-1β22"), a percent sign ("1%22"), a year
  ("201622."), a number ending a sentence ("Olfr78.22 These"), ")." and an acronym ("DAVID22") are
  read when the number fits the citations around it, never on its own. A short word ("ants9") is
  decided the same way; a capitalised four-letter word is no longer rejected outright. Labels,
  decimals, units, integrin chains ("αvβ3"), gene lists and gene names repeating a cited number
  stay unread.
- **Glued counts and lists.** "kcal1,200" is a count, "screening276,277" is a list: decided by
  whether the numbers rise in step with the citations around them.
- **Round brackets** after a lone capital ("vitamin D (23)"), a year ("in 1998 (24)") or "group" /
  "trial" are read when they fit.
- **Unicode superscripts** after a digit, percent sign or space ("COVID-19¹²", "45%³¹") are read;
  "vitamin D²" is a citation when 2 is the next new number, but a maths symbol is not ("variable
  X²", "the Y² scale", "parameter K²", "matrix A²"); superscripts on author names above an
  affiliation list ("John Smith¹") are not citations.
- `numericIssues` is attached in every branch; the standalone branch no longer caps members at 300.

### Fixed: references

- **Reference headings** printed with a colon, in the singular, with a footnote mark, a count
  ("References (35)"), a two-level number ("3.5. References") or in other languages are found (corpus
  papers with no reference section found: 171 → 152). Before, the reference list was read as body text.
  When several headings are found, each is scored only on the text up to the next one, so a table
  column headed "Reference" above rows of studies does not take the place of the real list.
- **Quoted titles** close at the right quote: a plural possessive inside the quote, a source that
  starts lowercase ("eLife", "bioRxiv"), abbreviation periods in the source, and a quote with no
  comma after it. "In:" before a journal is dropped from the source. A number in the title after
  the quote ("…activism in the 1960s.", "…in 2016 debates.") is not taken for the volume.
- An entry whose authors were cut from their "(year)." by a blank line keeps its year, instead of
  a year range in its title.
- **Damaged DOIs** after a resolver or "doi:" label are repaired: a lost leading "1" and the letter
  O for zero in the prefix. All 23 repaired corpus DOIs resolve at doi.org; the unrepaired forms do
  not. A DOI missing its "." and "/" stays unreported.

### Speed, counters and package

- The "as cited in" pattern scanned from every "(" to the next comma: 400 pages without commas
  took about 50 s; now 0.2 s.
- The reject counters `lead-word-only` and `duplicate:multi-year-span` now have texts that trip
  them; `duplicate:identity` and three unreachable `lead-word-only` sites were removed.
- New reject names: `affiliation`, `glued:acronym-list`, `glued:year-context`,
  `glued:percent-context`, `glued:greek-symbol`.
- Development dependencies updated (`npm audit fix`, rimraf 6): no critical or high advisories
  remain; 19 moderate ones come from the Jest 29 test runner's dependency chain, with no fix
  published.

## 0.7.93

Release gate, test coverage, and a set of citation and reference reading fixes. Every fix has a
regression test that fails on the code before it (run with the fix switched off).

### Release gate

- **The JATS link test now compares item by item** (`scripts/jats-link-eval.mjs --compare`). The
  pooled rule (no outcome may drop by more than 1 point) could not see a regression confined to one
  paper or one citation form, or a loss offset by a gain elsewhere. The harness now lists every
  link, position, false link, field, reference and paradigm that got worse, and fails unless each
  is explained by name in an `--accept` file (one item per entry, a written reason, no wildcards).
  Amendment and the two-sided proof: `docs/accuracy/2026-11-18-jats-link-preregistration.md`.
- **Measured on the 80-paper JATS gold, against 0.7.92:** link precision 99.2%, link recall 94.8%,
  exact position 99.9%, paradigm 80/80 (unchanged); items worse 0, items better 1 (a reference's
  first page). The reference fixes below target forms that this XML-rendered gold rarely contains, so
  they are measured by their own tests, not by this run.
- The item-level comparison refuses an older run with no per-paper results (it printed "no
  regression" on nothing), and `--accept` refuses a file whose `accepted` is not a list.
- APA reject counts gain `lone-parenthesis:label-not-person`: a lone parenthesis whose text after a
  label is not a person citation was dropped without being counted.

### Fixed: in-text citations

- A list of surnames with particles ("(De La A, De La B, …, 2001)") took time exponential in the
  number of names; the surname pattern now reads each name once. A ';'-list member whose surname
  is also a particle word ("(Smith, 1995; Le et al., 2019)", "Van et al.", "Le and Ng") is still
  read; the first candidate of this release dropped it, and the item-level gate caught that.
- A sentence word joined to a surname through a particle ("We do Smith and Jones (2001)", "As de
  Groot (2001)") was keyed on the sentence word; both author-year readers now drop it.
- An enumeration in prose ("to (1) examine X, (2) test Y") was read as numeric citations.
- A ';'-list member whose authors are joined by commas only ("(Lee, Kim, 2001; Park, 2005)") was
  dropped by the APA reader (the Harvard reader read it).
- A tool label before a colon in a lone parenthesis ("(MAPLE: Lee, 2001)") keyed the citation on
  the label; the label is now dropped as it already was inside a ';'-list. "(KNAW: Royal …, 2018)"
  stays an organisation.
- A ';'-list member with no comma before a year list ("Kim 2003, 2005") was rebuilt as
  "(Kim , 2003)".

### Fixed: references

- Harvard quoted titles ("(2014) 'Title', Journal, 27(3), pp. 412-430.") lost the journal, volume,
  issue and pages: the title ran to the period of "pp.". Found by the new parity matrix. A title
  that only opens with a quoted phrase ("'Out of the loop': Ostracism through …", "\"Nudge\" units
  in …", "\"We the people!\" Bay area activism …") is still read whole; the first candidates of
  this release cut it at the quote ("\"Some,\" and possibly all, scalar inferences…", "\"I'm just
  being honest.\" When and why…"), and the release corpus diff caught that. The quote is now the
  whole title only when nothing but the journal or publisher comes before the numbers, or when "in"
  and a book follow it (a chapter title); otherwise the reading is the one of 0.7.92.
- Edited-book chapters and multi-volume books: "(Vol. 19, pp. 1-40)" gives volume and pages, and
  a book title is no longer cut at "(Vol.".
- An entry dated with a year range ("Smith, J., 2019–2020.", "(2019–2020).") was dropped; it now
  parses with the first year as its year.
- The author after "&" lost the period of its last initial ("C. D"); hyphenated initials ("J.-P.")
  are now initials in every position, not a first name.
- A Vancouver title ending in "?" or "!" ran on into the journal name.
- Locators "Journal, 14: 1-59." (APA with a colon) and "1971; 9 (1) 97-113" (Vancouver without a
  colon) were not read.
- A DOI broken twice ("10.1002/ ejsp. 2420010202") was lost.
- A Nature-style entry followed by a page footer took a year from its title instead of its closing
  "(2017).".

### Tests and package

- Parity matrices for numeric citations (104 cells) and reference fields (51 cells):
  `docs/accuracy/2026-12-04-extractor-parity-matrix.md`. The JATS gold's coverage table gained
  organisation authors, surname particles, glued superscripts, "in press" / "n.d." and reference
  fields.
- Test fixtures that quoted real reference entries were replaced with synthetic ones.
- Jest finds the tests when the repository sits under a path containing `.claude`.
- The published package includes this change log.

## 0.7.92

Reference parsing: the fields of each reference, the reference list's boundaries, and APA 7
reference checks. Measured with the JATS citation-link test (`scripts/jats-link-eval.mjs`; gold
kept outside this repository) against 0.7.91. Results:
`docs/accuracy/2026-12-03-jats-link-results-0792.md`.

| Reference field (80 PMC papers, all references) | 0.7.91 | 0.7.92 |
|---|---|---|
| Volume | 9.4% | 99.5% |
| First page / article number | 9.7% | 98.7% |
| Issue | 78.6% | 98.7% |
| DOI | 86.9% | 99.9% |
| First author's surname | 95.5% | 98.4% |
| Title | 92.7% | 93.1% |
| Year | 100.0% | 100.0% |

Citation links: no group fell on precision, recall or position; all-papers recall 94.6% → 94.8%.

Checked on the whole local corpus as well (395,745 references): volume filled for 96,091 → 314,140
references, pages 96,072 → 311,430, source 94,655 (APA: a title copy) → 309,930, DOI 132,273 →
148,219; DOI values that are not DOIs 28,379 → 0 (300 short DOIs such as `10/gftcnc` are kept as
printed). Changed values were read by eye in samples of 20 per kind; the defects found that way
were fixed before release.

### Added

- `parseReferences(text, style?, rejects?)`: an optional `rejects` object (type
  `ReferenceRejectCounts`) counts values not reported: `doi:not-doi-shaped` and
  `doi:labelled-not-doi`. The references returned are the same with or without it.
- `detectCitations` / `detectHarvardCitations` `rejects` gains `org-and:refused`: an
  organisation-with-"and" candidate that cannot be an organisation.

### Fixed
- **Volume, issue, pages and source are read in every reference style** (d-c7e597). Before, each
  style parser knew one locator shape, so volume and pages were empty for most references. Now
  read: Vancouver/AMA `2016;7:177`, IEEE `vol. 19, no. 6, pp. 716–723`, Nature/Science
  `521, 436–444 (2015)`, APA/Harvard `19, 716–723` with or without an issue, the colon form
  `47(D1):D330–D338`, Elsevier `J. Hum. Resour. 50, 317–372`, article numbers (`e0126468`,
  `Article 476279`), and a volume alone. Nothing is read inside a DOI or URL. The APA source is
  the journal, no longer a copy of the title.
- **A DOI printed without `doi:` or a URL** is read, including one glued to the journal name or
  a PubMed id, one broken by a space at a line wrap, and an Elsevier DOI broken after its
  `(20)`. A `10.xxxx/` inside an ordinary web address is a path, not a DOI, and the address is
  kept; a DOI behind a library proxy or a publisher's `/doi/` address is kept.
- **A year is not a volume** for a book (`Press, 2020.`) or proceedings (`Conf., 2019, pp. 1–9`),
  and an edition (`2nd ed.`) is not an issue. A journal that numbers its volumes by year keeps it
  (`2010;2010:476279`, `2010, Article 476279`).
- **Author lists**: economics and Elsevier lists (`Surname, Given,`) and mixed order are counted
  correctly; organisations containing "and" are one author; two-word Vancouver surnames and a
  surname hyphen at a line break are kept; `J. Smith, Jr.` is one author with a suffix; Nature's
  `A. Smith and B. Jones` is two authors (d-cba02b, d-d6d94d).
- **In-text organisations named with "and"** ("Centers for Disease Control and Prevention,
  2020", before: two authors "Control" and "Prevention") are one author; the name stops at a
  blank line, a sentence end, an identifier or a heading line, and needs a function word after
  its first noun, so a name without one ("Substance Abuse and Mental Health Services
  Administration") is still keyed by its last word, as in 0.7.91 (d-15992a).
- **Titles**: a roman part number after a dash (`.-- IV.`, `VII.`) no longer ends a title; a
  title ending in `?` no longer takes the journal's first word (d-d6d94d).
- **Science-format entries** (`J. P. A. Ioannidis, Title. J. 2, 1 (2005)`) in IEEE and Nature
  papers keep their authors and titles, and an entry glued after a DOI is split at the next list
  number (d-89278d).
- **List boundaries**: an entry on its own line after another is kept (`Surname MD et al.`,
  organisations named with a section word; d-836380); "Cite this article" ends the list
  (d-d40a62); an organisation's `(n.d.)` or `(in press)` line starts its own entry (d-cbaf3d); a
  printed list number before a continuation fragment is merged back (d-510120); a year inside a
  DOI or a page range no longer starts a new entry; Royal Society `Authors. YEAR Title.` is read.
- **Reference section**: a body "Literature" heading counts only when entries follow it
  (d-c10254).
- **Locator cut-off**: a title word "Available", "Retrieved" or "Accessed" ("Methods Available for
  Use", "Data Available on Request") or a DOI printed inside the title no longer ends the entry
  before the journal; a real access note ("Retrieved from https://…") still does. Each style reader
  checks for its own locator after the word.
- **DOI value is the DOI alone**: a `DOI: https://doi.org/` prefix is dropped; a DOI broken by a
  space (`10. 5555/…`, `10.5555 /…`, `https:// doi.org`), printed with `%2F`, or cut at a line break
  (after `10.xxxx/`, or after a `.` when the next piece is a suffix piece) is rejoined; the next word,
  a second DOI or an address is never joined; a labelled value that cannot be a DOI
  (`doi:.org/10.…`) gives way to the DOI inside it.
- **ASA/Chicago** `"Title." Journal 12 (3): 45–67` ends the title at the closing quote, so journal
  and locator are read; a **Nature** journal of several abbreviated words (`J. Things 12`,
  `Proc. Natl Acad. Sci. USA 117`) is no longer split between title and source, and a number inside
  a Nature title ("Group B 3 months") is not taken as the volume.
- **An organisation's reference-list line** ("Centers for Disease Control and Prevention. (2020).
  Title.") is not an in-text citation.
- **APA 7 checks** (d-f5339c): `PAGE_DASH` now flags a hyphen in a page or article-number range
  and accepts the en dash APA 7 requires (the rule was reversed). `MISSING_YEAR_PARENS` accepts
  `(2020a)`, `(n.d.)`, `(n.d.-b)`, `(in press)`, `(2020, March 3)`, `(2020, Spring)`,
  `(2020, March 3–5)`, `(2020, May–June)` and `(2020, December 30–January 2)`, and flags a word
  after the comma that is not a month or season. `YEAR_MISMATCH` reads the year from those forms.

### Changed values (for consumers)
More references now carry volume, issue, pages, source and DOI; APA `source` is the journal, not
the title; author counts change for the lists above; `PAGE_DASH` fires on hyphens instead of en
dashes; `MISSING_YEAR_PARENS` fires less often. `doi` is now always DOI-shaped: a value that was
not a DOI (`10`, `10.1016/`, `https://…`, `10.1037/Language`) is now undefined or replaced by the DOI
printed in the entry, a DOI cut at a line break is completed, and a publisher page word (`/full`,
`/abstract`) is no longer part of it. A short DOI (`10/gftcnc`) is reported as printed.

### Not fixed
Table-cell citations (d-d195a6), a DOI-only citation (d-933fde), a year range in a Harvard
reference (`Smith, J., 2019–2020.`, d-656198), and organisation names that take in a title word
(d-42425a) stay open, as do an organisation name ending "Inc." before the year (d-07cef4) and a
DOI split as `10.1002/ ejsp. 2420010202` (d-cfe795; v0.7.91 gave the wrong `10.1002/ejsp`).

## 0.7.91

Author-year detection and style detection, measured with the JATS citation-link test
(`scripts/jats-link-eval.mjs`; gold kept outside this repository). Results:
`docs/accuracy/2026-12-03-jats-link-results-0791.md`. Style detection was also run, old build
against new, on every text of an 8,824-paper corpus of PDF-extracted articles, and every
detection that changed was read on a corpus sample.

| Group (80 PMC papers) | Precision 0.7.90 → 0.7.91 | Recall 0.7.90 → 0.7.91 | Style 0.7.90 → 0.7.91 |
|---|---|---|---|
| APA | 99.8 → 99.8 | 94.8 → 96.6 | 16/16 → 16/16 |
| Harvard | 99.2 → 99.2 | 85.5 → 95.0 | 16/16 → 16/16 |
| Numeric, brackets | 100.0 → 100.0 | 96.5 → 99.6 | 20/22 → 22/22 |
| Numeric, superscript | 98.3 → 98.4 | 78.6 → 89.7 | 19/22 → 22/22 |
| Numeric, parentheses | 98.9 → 98.9 | 98.8 → 98.8 | 4/4 → 4/4 |
| All papers | 99.1 → 99.2 | 87.8 → 94.6 | 75/80 → 80/80 |

No group fell on any measure. Every recall group now passes its preregistered threshold.

### Added
- `detectCitations(rawText, rejects?)` and `detectHarvardCitations(text, rejects?)`: an optional
  `AuthorYearRejectCounts` object filled with a count per reason a candidate was dropped, as the
  numeric detector has done since 0.7.90. Keys include this release's three new filters
  (`header:masked-line`, `table-cell:narrative`, `see:lead-in` with its opposite `see:surname`)
  and the older word and duplicate rules; full list in `docs/API.md`. The citations returned are
  the same with or without it. `detectNumericCitations` now also counts `header:masked-line`.

### Fixed
- **A date or one stray author-year paren no longer turns a numeric paper author-year.** A month
  before a year ("(April 2020)") is not an author. One or two author-year citations in a paper
  with a numbered reference list and at least ten times as many numeric citations are strays
  ("(WHO, 2020)" naming a source). Three superscript papers in the gold had 0 links because of
  this.
- **A numbered reference list makes plain-digit citations count against the narrative veto**, so
  a few "Smith (2004)" mentions no longer outvote 40 numeric citations. Both rules apply only when
  the paper has at most 2 author-year citations, counted member by member inside `;`-bundles too
  (comma or no comma before the year, inner capitals such as "McCullough", page locators and
  year lists).
  The paren-level count used before misses bundled citations, and a real APA paper (2 counted,
  47 detected) was read as numeric in the pre-release corpus check.
- **One author key everywhere.** `normalizeAuthorName` (new export) keys surnames the same way in
  `detectCitations`, `detectHarvardCitations` and `parseReferences`: no hyphens, one apostrophe,
  no accents (`Lewin‐Koh` → `lewinkoh`). `foldNameTypography` (new export) turns typographic
  hyphens and apostrophes between letters into ASCII before detection, keeping every offset.
- **Harvard `;`- and `,`-lists read every member shape.** Lead-ins ("e.g.", "see", stacked "but
  see e.g."), a label colon ("MAPLE: Lee 2001"), same-author year lists ("Lee 2001, 2003": the
  first year spans the author, later years the year alone), a page locator (`pageNumbers`),
  "in press" and "n.d.", organisation and acronym authors, "as cited in" (type `secondary`, with
  `originalAuthor` free of lead-ins and labels, and every year of the cited work), up to two
  leading particles ("van Dijk", "de la Cruz"), O'/D' prefixes and an inner capital
  ("McCullough"). A page break inside a paren no longer hides a member. The APA bundle reader
  gained the same secondary member, label colon and year-list spans.
- **Year lists on either side of "as cited in".** "(Freud, 1923, 1925, as cited in Birch, 2020)"
  keeps `originalAuthor` "Freud" and `originalYear` 1923 in the APA and Harvard readers, alone or
  in a bundle (before, the year list leaked into the author or the citation was read as primary).
  A year list after "as cited in" gives one secondary citation per year.
- **The surname See is not the word "see".** "(e.g., See et al., 2011; ...)", "(see See et al.,
  2008)" and "See and Petty (2013)" keep See as the author in both readers (`leadInLength`, new
  export). Inside a `;`-list and in Harvard text, "See, Lee, 2001" and "See, Lee & Kim" stay the
  lead-in "see," before Lee; the surname reading needs a co-author list ("See, Warm, Dember, &
  Howe", "See, Valenti, et al."). "(See, 2003; Kim, 2005)" now keeps See, 2003 (v0.7.90 lost it).
  A lone "See" before a bare year ("(See 2011)") is still left out in Harvard text.
- **Running headers are not citations.** A line of at least 30 characters and 4 words that
  appears 3 or more times, with at least 2 copies next to a page break, has its copies next to a
  page break blanked before detection (a copy inside the body keeps its citation; the header's
  brackets stay, so a citation split by the page break cannot run on into the next page's) (`maskRepeatedPageLines`, new export), in all three detectors. One paper counted 23
  header copies of the same citation.
- **Table cells are not narrative citations.** An author that opens its line, followed by a
  blank line and a `(year)` alone on its line, is two table cells and is dropped
  (`isSplitTableCellCitation`, new export). Prose split by a blank line is kept, including a
  sentence that opens with a word before the author ("Following Peters et al.").
- **Same first author and year: the reference whose co-authors match wins.** An et-al citation
  that names co-authors prefers the reference with those co-authors in the same position (half
  credit for a co-author found elsewhere); a one-author citation prefers a one-author reference
  (a 1% tie-break).

### Changed (check if you compare these fields)
- `authors[].normalized` drops hyphens and folds accents and apostrophes, in citations and
  references alike (`collaborative open-science research` → `collaborative openscience
  research`). Code that compares these keys with keys it built itself must fold the same way.
- `authors[].raw` carries ASCII hyphens and apostrophes. A citation's `raw` keeps the
  caller's typography; outside APA `;`-bundles and APA year lists (see Not fixed) it is the
  caller's text at `position`.
- A Harvard list member's `raw` is its text ("Lee 2001"), no longer a rebuilt "(Lee 2001)". A
  Harvard paren holding one citation, with at most a lead-in, a label and a page locator, still
  spans the whole paren; with other prose in it, the span is the citation alone.
- New exports: `normalizeAuthorName`, `foldNameTypography`, `maskRepeatedPageLines`,
  `isSplitTableCellCitation`, `isMonthName`, `orgLeadAllowed`, `BUNDLE_LEAD_IN`, `leadInLength`.

### Not fixed
- Author-year citations outside parentheses ("proposed by Horvath, 2013"), prose before a member
  inside a paren ("reviewed by Katju 2012", "Figure 2, Anderson & Andrade, 2017"), square-bracket
  years ("Roco et al. [2015]"), initials ("Wang C. et al."), two-word surnames without a particle
  ("Levy Karin") and nested parentheses: 38 APA and 52 Harvard gold citations (were 62 and 216).
- A real citation that a table splits from its year is dropped with the false ones; recovering
  it needs table structure that plain text does not carry.
- Papers mixing numeric and author-year citations are routed to one paradigm; the gold has no
  such paper to measure a fix against.
- A label colon in a lone APA paren ("(MAPLE: Lee, 2001)") still keys the citation on the label;
  inside a `;`-list and in Harvard text the label is dropped. A lone APA paren opening
  "See," is still read by the older single-paren rules: "(See, Valenti, et al., 2013)" drops See,
  "(See, Lee & Kim, 2001)" keeps See as an author (inside a `;`-list both read as intended).
- APA bundle members and APA year lists still return a rebuilt `raw` ("(Lee, 2001)" from "(Lee,
  2001; Kim, 2003)"; "Lee et al. (2001, 2003)" for each year); `position` is exact.

## 0.7.90

Numeric citation detection, measured with the JATS citation-link test added in this release
(`scripts/jats-link-eval.mjs`, `tests/jatsLinkEval.test.ts`; gold kept outside this repository;
plan and results in `docs/accuracy/`). Results for this release:
`docs/accuracy/2026-11-30-jats-link-results-0790.md`. Every change below was also checked on a
944-paper corpus of PDF-extracted numeric papers, old build against new, reading every
citation gained or lost.

| Group (80 PMC papers) | Precision 0.7.89 → 0.7.90 | Recall 0.7.89 → 0.7.90 |
|---|---|---|
| Numeric, superscript | 75.3 → 98.3 | 45.9 → 78.6 |
| Numeric, parentheses | 74.5 → 98.9 | 73.2 → 98.8 |
| More than 100 references | 89.7 → 99.0 | 65.1 → 88.5 |
| All papers | 90.0 → 99.1 | 72.8 → 87.8 |

APA, Harvard and bracket papers are unchanged. On the corpus, real papers lost about 6 real
citations (short or capitalised words with a glued digit, see Not fixed) and gained about 140.

### Fixed
- **Superscripts that PDF extraction glued to the text are found after any sentence mark**
  (`cells.96`, `tumour,13`, `pathogens;26`, `enriched?1`, `(NETs).73`, `"pruning"16`) and as
  spaced lists (`programs10, 11`). The digits must end the word: a slash, hyphen, letter or
  decimal after them (`Tgfbr1/Tgfbr2`, `Bmp2-dependent`, `weight72.5`) makes them part of a name
  or a value. A quote counts only as a closing quote (`colspan="2"` in markup is not citation 2).
- **Gene, protein and tool names are no longer read as citations.** Digits glued straight onto a
  token are judged by its shape: a lowercase word (`cells12`), a plural acronym (`TLRs84`,
  `miRNAs12`), a short word with a list (`race44,45`) and the second of two named authors
  (`Ramirez & Beilock23`) are citations; an acronym with its own number (`BRCA1`, `MSigDB19`) or
  a short symbol (`Tgfb1`, `Gab2`) is not; a longer name (`Cytoscape29`) counts only when its
  number fits the citations around it (within 3 of one within 1,500 characters, or the next new
  number). Abbreviated labels (`Figs.2–4`, `Tab.2`, `Sec.3`) are labels.
- **Three bracket groups no longer switch glued superscripts off in a superscript paper.** The
  glued branch now stays off only when bracket groups (twice) or round-bracket groups outnumber
  the confidently glued citations; one paper with 3 bracketed citations had lost 505.
- **Round-bracket citations after ordinary words are found.** The guards before `(4, 5)` were
  anchored at the end of the preceding text, so `dysfunction (4, 5)` (ends in n), `response (12)`
  and `IL-6 (32)` were skipped: 275 citation groups in four round-bracket papers. They now look at
  the whole preceding token. Brackets touching a digit (`Resident24 (48)12`, `7(10):e2440969`),
  a backwards range (`(5-3)`) and enumeration markers that open a clause (not after `et al.`)
  are skipped. With fewer than three round-bracket groups in a text the older guards still apply,
  so an equation number (`the stable (2) solution`) is not a citation.
- **Numbers above 300 are read when the numbered reference list is longer**
  (`estimateNumberedReferenceCount`, new). The estimate never lowers the limit below 300: on PDF
  text it ran low in 33 of 312 corpus papers.
- **Ranges are no longer cut silently.** A range of more than 100 numbers was cut at 100. It is now
  expanded in full and flagged; a range of more than 500 numbers, a long range running past 500
  (`[400–700] nm`) and a backwards range with an implausible end (`[2019–20]`) are not citations.
  A backwards range elsewhere is skipped in glued text, compounds (`ISO-639-3`, `COSREC-2014-05`)
  and round brackets, and kept with a flag in square brackets. A survey-year compound
  (`NHANES-2015-16`) is not a citation list.
- **Unicode superscripts:** spaced lists (`¹², ¹³`) and superscripts after `)` are read; a lone
  `²` or `³` on a single letter or unit (`R²`, `kg/m²`) is an exponent.
- `refs. 16,17` and `ref. 8` are read as citations.
- Statistic and function names glued to a digit (`eta2`, `chi2`, `log2`, `df2`) are not citations.

### Added
- `DetectedCitation.numericIssues?: NumericCitationIssue[]` on bracket, narrative, superscript
  and round-bracket citations: `long-range`, `range-too-long`, `reversed-range`,
  `member-implausible`, `member-above-reference-count`. **Consumers should show these**: a flagged
  citation's numbers are what the text says, not what a reader should trust unchecked.
- `expandNumericRangeDetailed(rangeStr)` and `estimateNumberedReferenceCount(text, refStart)`.
- `detectNumericCitations(text, refStart, rejects)`: an optional `NumericRejectCounts` object
  filled with a count per reason a candidate was dropped (`glued:label-word`, `paren:enumeration`,
  ...), so a release that changes what is found shows which rule moved.

### Changed
- `expandNumericRange('1-200')` returns 200 numbers (was 100).

### Not fixed (tracked)
Superscripts after a digit, Greek letter or `%` (`CCR2.77`, `IL-1β65`, `1%6`), acronym tool names
(`DAVID6`), author affiliation superscripts, enumeration markers after a verb (`to (1) examine`),
round-bracket citations after a lone letter or label word (`vitamin D (23)`, `trial (12)`), and
a calorie or count glued to a word (`kcal1,200`) when it fits under 300, and a real citation glued
to a short or capitalised word whose number does not fit the citations near it (`ants9`,
`CFMT-Chinese24`).

## 0.7.89

Reported by SaneCite (2026-11-17), who ran 0.7.88 on 80 open-access papers with known
citation-reference links: 7,970 of 9,948 links found, 97% of links made correct. Two cases
were named; each was one member of a wider class, and the whole class is fixed here.

### Fixed
- **A comma inside a numeric citation marker is a list separator, with or without a space.**
  `expandNumericRange` collapsed any `d,ddd` as a thousands separator, in every branch. Measured
  on 0.7.88: `[110,111]` was dropped (read as 110111); `[3-5,110]` became citations 3 to 102 (98
  invented); `[7,110-112]` was dropped; `[12,345,678]` became `[12345, 678]`; the superscript
  `¹¹⁰,¹¹¹` became citation 110111. Only the round-bracket `(n)` branch still skips a formatted
  count such as `(1,234)`, via the new `isThousandsFormattedNumber`. Plain digits glued to a word
  now require every member, not only the first, to be 1–300. (`tests/numericListCommaIsSeparator.test.ts`)
- **A citation inside a `;` list is found exactly when it is found on its own.** The list-member
  matchers of `detectCitations` took only `&` between authors and only `, ` before the year, so
  `(Lee, 2001; Smith and Jones, 2008)` gave Lee 2001 alone. They now take `and` and a bare space
  before a numeric year. `detectHarvardCitations` found nothing written with a comma before the
  year (`(Lee, 2001)`) and its three-author form took only `and`; both fixed. New stand-alone
  pattern for `(Smith, Brown, & Jones 2008)` in `detectCitations`. Checked as a 168-cell matrix:
  7 author shapes × comma or not × 6 positions × both detectors. (`tests/bundleMemberConnectorParity.test.ts`)
- **Positions of `;`-list members point at their own text.** Each member's span was a running sum
  of the stripped member lengths, so a lead-in (`e.g., `), a page locator or extra spacing shifted
  every later member. On 400 corpus papers, 4,756 of 22,863 author-year spans (21%) did not cover
  their own author and year in 0.7.88; after the fix, none do. Any consumer that reads text at a
  citation's position (`findClaimSpan`, the citing sentence) was reading the wrong text for them.
- **A year written without a comma needs an author in front of it.** New exported
  `isNonAuthorBeforeBareYear`, used by every no-comma pattern in both detectors: `(Since 2008)`,
  `(In 2008)`, `(Image 1750; …)`, `(maximum 1350; …)` and implausible years are not citations.
  `(Since 2008)` and `(However 2008)` were emitted as citations by 0.7.88.
- **A bracket holding a numeric interval is not a citation.** Reading every bracket comma as a
  separator turned intervals into citation lists: `[1,100]`, `x ∈ [2,500]`, `U[1,100]`,
  `[10,200] ms`, `95% CI = [365, 379]`. 0.7.88 already emitted the spaced forms (`95% CI [13, 37]`,
  `the interval [1, 27]`) and some of them linked to references. New exported
  `isIntegerIntervalBracket`, used in the square-bracket, `Name [n]` and round-bracket branches: a
  two-number bracket is an interval when a math operator stands before it (`∈ = ≤ ≥ < > ~`,
  `~ U[1,100]`), when a glued lone capital has an operator after it (`F[1, 101] < 1`), when a
  singular named interval stands directly before it (`the interval`, `, range`, `range of`, `CI`,
  `IQR`, `HPD`, `confidence interval`, `uniformly from`), or when a unit follows a comma pair
  (`ms`, `%`, `years`, …). A dash pair (`95% CI [13–37]`) is an interval only after an operator,
  a statistical label or `the interval`; `[13–17]` after prose and `within their range [68-70]`
  (a corpus citation) stay citation ranges. A plural (`bootstrapped CIs [7, 8]`) or a
  bare glued capital (`vitamin D[12, 45]`, where extraction lost the space) is not enough. Nouns that sometimes name intervals but were
  measured in front of real citations stay citations: `conceptual domains [6, 7]`, `the Memory
  scale [5, 53]`, `coalition support [30, 31]`, `20 m intervals [36, 46]`, `social interaction
  range [29, 42]`, `low PI [31, 32]`. A skipped interval still counts as a bracket for the gates
  that keep the glued-digit recovery off; without that, one psychology paper lost its 15 CI
  brackets and the glued-digit branch invented 33 citations (`etap2`, `Mak1`).
  (`tests/integerIntervalNotCitation.test.ts`)
- **Further members of the same classes, found by the release review** (a cross-model code
  review and a full-corpus diff, each case reproduced before the fix;
  `tests/releaseReviewClasses0789.test.ts`):
  - A bracket member above 500 is not a reference number, in a list as on its own:
    `[1990–2000]` was eleven citations and `[2008, 2010]` two; `[12, 610]` keeps 12. Extraction
    glue such as `[124133,140-147]` now keeps 140–147 and drops 124133.
  - Round brackets skip a formatted count inside a list or range: `(1,234, 2,345)` and
    `(1,200–1,500)` (new exported `hasThousandsFormattedMember`). A standalone-line range written
    with spaces (`3 – 5`) keeps its dash.
  - Surnames that are also label words are authors: `(Block 2005; Hammond et al. 1987)` (a corpus
    citation the label list dropped), `(Page 2010)`, `(Min 2012)`, `(Case 2015)`. Seasons and
    prepositions before a year are not: `(Spring 2008)`, `(Fall 2015)`, `(Until 2010)`,
    `(During 2010)`, `(Around 2010)`.
  - `detectHarvardCitations` applies the no-comma check only to no-comma forms, as
    `detectCitations` does: `(Lee, 2001; Block, 2008)` keeps Block.
  - A superscript citation's span ends at its last digit: `findings¹²,` covers `¹²`.
  - Tried and reverted: skipping a formatted count among glued digits (`kcal1,200`). On the PMC
    link gold it cost 55 real citations in two papers (`screening276,277` is a superscript list),
    so glued digits keep reading every comma as a separator; logged as debt d-4b4c2e.

- **The README quickstart output is checked, not only run.** `npm run docs:check` ran the
  quickstart and passed while the README's "Output" block lacked the `unverifiable: 0` line that
  `getMatchStatistics` prints. The gate now compares what each block prints with the `text` block
  under it, line by line; the README block is updated.

### Measured
First candidate, on 1,491 corpus texts (one per DOI, `analyze()`, 0.7.88 against it): 316 citations gained,
0 lost, 294 more references linked (103,956 → 104,250), no style classification changed. The
gained citations were read by eye; the false positives found (13 picture-set item numbers and one
"maximum 1350") were removed by the guard above before this count.

Numeric styles, measured separately because that corpus is mostly APA: of 9,138 texts (one per
DOI) 944 are classified numeric (902 Vancouver, 25 Nature, 10 AMA, 7 IEEE; 18 with more than 100
references). 0.7.88 against the released build: 22 citations gained, all real (lists with a member
of 100 or more, such as `[57,60,85,108-110]`); 79 markers kept with a changed number list (0.7.88
read `[19,64,104-106]` as 19 alone; extraction glue such as `[124133,140-147]` now keeps 140–147);
52 brackets that 0.7.88 emitted as citations are gone, each read by eye (confidence intervals with
a comma or a dash, IQRs, `the interval [1, 27]`, table values above 500, a grant number); 0 real
citations lost; references linked 24,097 → 24,125 (the candidate before the interval guard linked
24,139, 14 of them intervals tied to a reference); no style classification changed.

All 9,138 texts, all styles, compared as a multiset of citations so two at one spot cannot merge:
citations 707,381 → 712,849, references linked 594,252 → 599,681. Author-year: 5,569 gained, 71
removed, each removal read (months and seasons before a year, specimen and item codes such as
`(OPU 0522)`, `(Patient 2367)`, `(Version 2007)`); 105,603 `;`-list members moved to their own
text. On 80 PMC papers with JATS citation links (outside truth), against 0.7.88: link precision
88.4% → 90.0%, link recall 67.6% → 72.7%, position accuracy 99.1% → 99.5%; no style group lower.

### Consumers
No API change. Citation positions of `;`-list members change (now correct); re-derive anything
stored from them.

## 0.7.88

### Fixed
- **A numbered reference list whose numbers were separated from their entries in text
  extraction** (a two-column layout read as a line `9. 10. 11. … 39.` followed by unnumbered
  entries) no longer links numeric citations by POSITION, which picked the wrong work with no
  signal, and no longer reports "Citation [45] found but only 35 references listed" for a
  complete list. New `reconcileListNumbering(refs, refSection, style)`, run by
  `parseReferences` for numeric styles only: drops number-only entries, recovers a number only
  when a run of unnumbered entries exactly fills a gap (`listNumberRecovered`), and otherwise
  marks the entry `listNumberLost`. A numeric citation to a lost number is
  `status: 'unverifiable'` (`matchMethod: 'numeric_numbering_lost'`; counted in
  `getMatchStatistics().unverifiable`), and `validateForStyle('vancouver' | 'ama')` reports
  `VANCOUVER_NUMBERING_UNREADABLE` (info) instead of `VANCOUVER_MISSING_REFS`, also for host rows
  that store only `list_number` (`tests/lostListNumbering.test.ts`). On a real Royal Society
  Open Science article: 30 citations linked to printed numbers, 55 unverifiable, none guessed.
  Author-year lists are never touched, whatever stray number lines they contain.

## 0.7.87

### Added
- **`findClaimSpan(text, citeStart, citeEnd)`** returns the sentence a citation is tied to,
  plus the sentence before it when the citing sentence opens with a continuation word
  ("This", "However", "For example", ...), says little besides the citation, or is a bare
  citation printed after the previous sentence's period. A detection's `context` is a fixed
  character window that starts and ends mid-claim; this gives readers and downstream checks
  what the author actually says about the cited work. Abbreviation-safe (`et al.`, `e.g.`,
  `p.`, `Fig.`, evidence-based initials, decimals), never reaches across a paragraph break or a
  heading, treats page breaks and running heads inside a sentence as part of it, handles citation
  markers glued to the period (AMA superscripts, `[12]`), and caps at 500 characters a side with
  `truncated: true`. Measured on 1,061 citations in 12 real articles across APA, AOM, AMA, Nature
  and Vancouver styles: the span contained its citation 1,061 times out of 1,061, 6 were capped,
  10 ended and 9 started mid-sentence (front-matter and column-order noise in the extracted text)
  (`tests/claimSpan.test.ts`).

## 0.7.86

### Fixed
- **A citation naming its co-authors** ("Klein, Hegarty, & Fischhoff, 2017") must find at least
  half of them among the reference's authors. Without that, two references with the same first
  author and year tied, and list order linked the citation, as `matched`, to a different paper.
  A reference lacking the named co-authors now scores in the suggested band. An "et al." in a
  reference's title does not count as a truncated author list
  (`tests/namedCoAuthorDisambiguation.test.ts`).
- **A title ending in "?" or "!" stops there** when what follows reads like a source locator
  ("…a matter of habit? Journal of Applied Social Psychology, 28, 1355-1374."). Previously the
  journal, volume and pages were read as title (`tests/titleQuestionMarkBeforeSource.test.ts`).
- **Periods inside a title.** A period in "vs.", "et al.", "e.g.", "i.e.", "cf." or a Roman part
  number after a colon (": II.") no longer ends the title, unless what follows is the source, so
  "A reply to Smith et al. Psychological Science, 30, 1-5." still ends after "et al."
  (`tests/titleAbbreviationPeriods.test.ts`).
- **IEEE titles quoted with `''`, `“”` or `‘‘’’`** are recognised as well as `"`. Before, an entry
  quoted with two straight single quotes lost a single author outright. Each opening quote is
  closed only by its own kind. The list comma IEEE prints inside the closing quote is no longer
  part of the title (`tests/ieeeDoubledQuoteTitle.test.ts`).
- **Author names:** a CamelCase second surname ("A. G. McKendrick"), a two-word particle mid-list
  ("Borsboom, D., van der Maas, H. L. J."), and an IEEE particle surname ("H. L. J. van der Maas",
  "J. de la Cruz") are each kept as one surname without the initials
  (`tests/twoWordParticleMidList.test.ts`).
- **A group author's trailing period** ("Open Science Collaboration.", "R Core Team.") is not part
  of the name. A period that belongs to an abbreviation ("Microsoft Corp.") is kept.

### Internal
- `npm run docs:check` found no quickstart code block in a README checked out with Windows line
  endings, and stopped with an error. It now normalises line endings first.

## 0.7.85

### Fixed
- `parseReferences` returned `[]` when the PDF extraction stacked the back-matter headings
  ("Notes", "6. References", "Funding", an author name) above the reference list. The section
  scan began right after "References", met "Funding" (an end-of-references pattern) on its first
  line and stopped with nothing collected. When that first scan yields no reference list, the
  scan now resumes at the first run of at least three author-date reference starts within 120
  lines of the header. A single reference-like line in prose does not trigger it. Found on a
  77-page replication paper that reported 0 of its 47 references
  (`tests/stackedBackMatterHeadings.test.ts`).
- The resume pattern admits a combining accent (U+0300-U+036F) in a surname, as pdftotext
  writes "Albarracín" with a combining acute; without it the list's first entry was skipped.
  Its initials group is flat and lines over 400 characters are not tested, so a line of many
  initials with no year cannot trigger exponential backtracking.

## 0.7.84

**Documentation only; no change to library behaviour.**

### Added
- README rewritten to cover the whole public surface: method, install, a runnable quickstart,
  output format, style checks, known limits and failure modes, how to cite. The full reference
  for all 56 exports, every result field and every violation code is in `docs/API.md`.
- `CITATION.cff` and `CONTRIBUTING.md`.
- Documentation-drift gate `scripts/check-docs-coverage.mjs` (`npm run docs:check`). It derives
  the public surface from `src/index.ts` with the TypeScript compiler and fails when an export,
  field, literal value, parameter or violation code is missing from the docs, when the
  changelog, README install pin and `CITATION.cff` disagree with `package.json`, or when the
  README quickstart does not run against a fresh build. Pinned two-sided by
  `tests/docsCoverageGate.test.ts`.

### Documented (previously undocumented behaviour)
- `validateForStyle` reads database-row shaped records (`citation_type`, `citation_text`,
  `citation_number`, `raw_text`, `authors`), not `DetectedCitation` / `ParsedReference`, and
  returns `[]` for `asa`, `chicago-ad` and `apa`.
- `validateReferenceCitationMatch` (`YEAR_MISMATCH`) is not run by `validateReference` or
  `validateCitation`.
- Numeric citations carry an undeclared `citationNumbers` array; `parseReferences` writes a
  `console.warn` when no reference section is found. The README's "no I/O" line and the
  `analyze` comment called the library pure without that exception.

## 0.7.83

**A paper that cites narratively was read as numeric.** `detectCitationStyle` counted only the
parenthetical author-year forms, "(Smith, 2004)" and "(Smith 2004)". A paper that cites
narratively — "Jovanovic (1982)", "Ericson and Pakes (1995)", the norm in economics and
finance — scored 0 author-year evidence, so a few regression-table headers "[1] [2] [3]",
equation numbers or footnote digits made it numeric. The numeric detector then emitted those
tokens as citations and the paper's real citations were never read:

```
AER article        vancouver -> apa   49 detections (equation numbers, table counts)
                                      -> 58 narrative citations; references 13 -> 18
SSRN working paper ama       -> aom   41 detections (footnote digits, equations)
                                      -> 43 narrative citations; references 11 -> 12
```

Measured on text from the production extractor for 355 papers (116 with prior extraction
views, 119 from numeric-citation journals (one PDF would not extract), 120 from author-year journals): 6 classifications
change, all economics papers moving from numeric to author-year. No other paper's output
changes. Every removed detection in the 6 was checked: equation numbers, footnote digits and
table values.

### Fixed
- `countNarrativeSignals` (exported) counts narrative author-year mentions in the body, the
  distinct works among them, and author mentions carrying a citation number instead
  ("Gelstein et al.2").
- The numeric paradigm is vetoed when there are at least 5 narrative mentions, they exceed
  the bracket + Unicode-superscript count, and distinct narrative works exceed name-then-number
  mentions. The last clause keeps a numeric replication report numeric: its tables name its 22
  target studies about 200 times, and its prose has 93 "X et al.N" mentions.
- Not counted: a mention followed directly by a numeric citation ("Treiman (1977)¹⁷"), a
  document label before a year ("Table (2019)", "Act (2010)"), a running header split from its
  year by a blank line. Accented surnames ("Özdemir (2010)") count.

Cross-model consult (1 seat, Sonnet; 1 provider): 7 findings. Three reproduced and are fixed
(label words, the accented-letter range, a spaced name-then-number match); one reproduced and
is pre-existing (see README "Known limits"); one measured and rejected (labelling narrative
economics papers `chicago-ad` rather than `apa`/`aom` helped 1 of 6 and hurt 4); a missing
boundary test for the 5-mention floor was added; same-surname-same-year collapsing is
documented. 112 suites / 763 tests.

**Known limit found at release review (constructed, not observed):** a superscript-numbered
paper with a plain numbered reference list and 5+ narrative mentions not followed by a marker
is read as author-year, because the reference list's own numbering is not counted as numeric
evidence. None of the 119 numeric-journal papers above changed. See README "Known limits".

## 0.7.82

**An et-al citation of a two-author work was reported as having no reference, and short
surnames fuzzy-matched unrelated names.**

```
"Vallacher et al. (2014)"  vs  Vallacher & Wegner (2014)   0.396 no reference (was) -> 0.459 suggested (now)
"Hom (2019)"               vs  Choi (2019)                 0.83 confident link (was) -> no match (now)
"Li (2020)"                vs  Malik (2020)                matched (was)              -> no match (now)
```

### Fixed
- `matchEtAl`: a reference with the same first author and exactly two authors now scores into
  the suggested band (0.459 with an exact year; below 0.40 when the year also differs). Two
  different two-author works sharing first author and year are treated as ambiguous on this
  path instead of being resolved by list order.
- `fuzzyNameMatch`: one edit is tolerated from 4 letters, two from 6; a name under 4 letters
  must appear as a whole word. The short-name trade-off is pinned by tests both ways
  (Kim/Lim, Ho/Hu, Li/Lee rejected; exact Li/Ng kept; Ng/Ong a named, accepted cost).

Measured on a 13-paper gold set: 1,970 -> 2,028 correct links, no paper worse. 765/765 tests.

## 0.7.81

**A bracket citation after "model" was thrown away as a label.** `detectNumericCitations`
skips a `[n]` whose preceding word is a document label ("Table [1]"). The label list was
end-anchored only and treated lowercase prose nouns as labels, so real citations were dropped:

```
"... for the SIR model\n[13]. Since ..."   -> []     (was)   -> [13]  (now)
"a strong relationship [5] between"        -> []     (was)   -> [5]   (now; "p" matched)
"its empirical counterpart [11]"           -> []     (was)   -> [11]  (now; "part" matched)
"As shown in Table [1]"                    -> []     (unchanged)
"Supplementary-Table [1]"                  -> []     (unchanged)
"the following differential equation [3]"  -> []     (unchanged)
```

Measured over 147 extracted article texts: +17 detections, 0 removed, and no change in style
classification. 11 of the 17 are real citations. The other 6 are in 3 texts that were already
misread as numeric-style, where the same marker was already emitted dozens of times.

### Fixed
- `endsInBracketLabel` (exported): the label must be a whole word. A hyphen, or a lowercase
  letter before a capitalised label (a space lost in extraction), still counts as a label
  boundary. Lowercase `model`, `sample`, `protocol` and `condition` directly before the bracket
  are prose, not labels. Only nouns with a measured citation example are listed.
- The style detector's bracket count now uses the same rule, so the two no longer read one
  bracket two ways.
- The parenthetical `(n)` and standalone-line branches keep their previous guard on purpose:
  anchoring it there turned equation references ("the stable (2) solution") into citations.

### Documented
- The bare author-year table cell (`Slovic & Fischhoff, 1977` alone on a line) is a deliberate,
  test-pinned limit; see README "Known limits".
- The year-elided back-reference pass emits an inferred year. A comment calling that source form
  "valid APA" was wrong: APA 7 requires the year in every parenthetical citation.

Cross-model consult (3 seats, 2 providers) found 5 issues in the first version; all reproduced
and are fixed or pinned above. 111 suites / 753 tests.

## 0.7.80

**No behavioural change.** A documentation and naming release, tagged so that
consumers pinning by tag can install the current tree: one commit had accumulated
past v0.7.79 and was therefore invisible to anyone installing by tag, which is what
the fleet identity gate flags.

The diff looks large — 105 files, 280 insertions against 281 deletions — but it is
a rename sweep. Measured before tagging: **0 non-comment lines changed in `src/`**
across `v0.7.79..HEAD`. Build clean, 108 suites / 715 tests passed.

### Changed
- The platform is referred to by its product name throughout, and local filesystem
  paths are no longer named in comments or docs.

## 0.7.79

**One library, two answers for one string.** A two-word surname led by a Title-cased nobiliary
particle parsed correctly in `detectHarvardCitations` and incorrectly in `detectCitations`:

```
"while Barros and Santos Silva (2019) show that malesp"
   harvard  ->  Barros + Santos Silva | 2019     (correct)
   APA/AOM  ->  Silva | 2019                     (wrong author, Barros lost entirely)
```

Which answer a caller got depended on which style the dispatcher had decided the paper was. That
is a defect independent of which answer is right, and the wrong one is the worse class: a
citation attributed to the wrong researcher resolves to the wrong reference, or to none, and the
manuscript is accused of an unmatched citation.

**The fix is a port, not an invention.** `harvardCitationDetector.ts` solved this in cycle 2
(bjps_1 H2) with a vetted `CAP_PARTICLE` whitelist, and its comment already carries the reason a
whitelist is REQUIRED rather than a bare cap+cap extension: without one, `"As Smith and Jones
(2019)"` captures a first author of `"As Smith"`, regressing every narrative citation that opens
a sentence. The same list now backs `COMPOUND_SURNAME`, and that control is asserted here.

The regex fragments were tested in isolation *before* the shared constant — which roughly 30
patterns depend on — was touched at all.

**A separate PRE-EXISTING defect this surfaced, recorded and pinned rather than folded in.**
`"As Van Fleet (2009)"` is keyed on **`"As Van Fleet"`**, and `"As De Vries (2015)"` on
`"As De Vries"`. The route is not the new prefix: it is the lowercase-particle INFIX branch
combined with the `i` flag on several patterns — `"As"` is itself a valid `SURNAME_LASTNAME`,
`"Van"` matches the lowercase particle `van` case-insensitively, and `"Fleet"` closes it.
**Verified against the prior committed code by checkout, rebuild and probe that v0.7.78 returns
exactly the same strings**, so this is not a regression from the port. Fixing it means either
dropping the `i` flag from the affected patterns or requiring the infix particle to be genuinely
lowercase in the source, and either needs its own corpus diff.

**Out of reach, and stated rather than implied.** An Iberian double surname whose first element
is an ordinary surname rather than a particle — `Delgado López-Cózar`, `McLean Parks` — still
truncates. Whitelisting those would mean listing surnames, which is keying on paper identity
instead of on a structural signature. amp_1 and annals_4 each hold one; both stay open and both
are pinned in the tests.

**Evidence.** Full-corpus diff: 1 paper moved, better, zero regressions — amp_1 in-text F1
0.9346 -> 0.9395, matching likewise, misses 10 -> 9. **715 tests / 108 suites pass.** The 9 new
assertions were watched failing first — 4 failed, and the 4 that passed were controls.

## 0.7.78

**An organisation or journal cited as an author, whose name contains a lowercase function word,
was truncated to its LAST WORD — a wrong author, not a missing one.**

annals_2 (10.5465/annals.2016.0011) cites an editorial policy statement as
`(Journal of Applied Psychology, 2017)`. citelink reported **`(Psychology, 2017)`**:
`ORG_AUTHOR` admitted only whitespace-joined capitalised tokens, so the run stopped dead at the
lowercase `of`, and `singleParenthetical` then matched the trailing `Psychology` as an ordinary
surname. The citation resolves to the wrong reference or to none, and the manuscript is accused
of an unmatched citation.

The corpus holds one instance; the class is wide and every member fails identically —
`National Institute of Mental Health`, `Ministry of Health`, `University of California`,
`Department of Education`.

**`and` stays out, and that is the binding constraint rather than an oversight.** Admitting it
would let `(Smith and Jones, 2020)` be swallowed whole as one organisation. The admitted set is
therefore a closed list of function words that are never author connectives — `of for the in on
at to` — and the name must still START and END on a capitalised token, so ordinary parenthetical
prose cannot begin a run.

**A pre-existing defect this work surfaced but did not fix, recorded so it is not lost.** An
organisation whose name genuinely contains `and` is read as TWO AUTHORS:
`(Centers for Disease Control and Prevention, 2019)` is reported as the citation
**`Control and Prevention`** — two researchers who do not exist. Verified against the prior
committed code (checkout, rebuild, probe) that this **predates this change and is not a
regression from it**. The only cheap fix is admitting `and` to `ORG_AUTHOR`, which breaks every
genuine two-author citation; a correct one has to teach `twoAuthorParenthetical` to decline when
a capitalised-token run precedes its first author inside the same parenthetical, and that
deserves its own change and its own corpus diff. It is asserted at its exact current value in
`tests/orgAuthorFunctionWords.test.ts` so the defect is pinned rather than forgotten.

**Evidence.** Full-corpus diff: 1 paper moved, better, zero regressions — annals_2 in-text F1
0.8949 -> 0.9003, matching 0.9027 -> 0.9051, misses 8 -> 7, spurious 31 -> 30 (the wrong-author
`Psychology|2017` is gone and the correct `Journal of Applied Psychology|2017` now matches).
**706 tests / 107 suites pass.** The 10 new assertions were watched failing first — 4 failed,
and the 6 that passed were controls.

## 0.7.77

**A capability-integrity defect: `citationDetector.ts` has advertised "Special dates (n.d., in
press)" in its own header since it was written, and delivered `in press` in exactly ONE of eight
citation shapes.**

Measured with an 8 shapes x 5 year-forms matrix
(a probe script, probe-nonnumeric-year, run in the consumer platform):

| year form | shapes detecting it, before |
|---|---|
| `2019` | 8 of 8 |
| `n.d.` | 8 of 8 |
| `in press` | **1 of 8** — only `singleParenthetical` listed it |
| `n.d.a` | **0 of 8** |
| `n.d.b` | **0 of 8** |

`n.d.a` / `n.d.b` is the standard APA and AOM form when one author has several undated works,
exactly as `2019a` / `2019b` is for dated ones. It was not in any pattern.

A citation the library claims to support and silently does not detect is a recall loss with a
documentation claim sitting on top of it — the header comment was not evidence, and it is not
evidence now either. `tests/nonNumericYearParity.test.ts` is.

One shared `YEAR_TOKEN` now serves the 22 patterns that already admitted a non-numeric year, and
`parseYear` splits the letter off `n.d.a` exactly as it does off `2019a`, so a consumer keying on
(author, year) sees one convention rather than two.

**Scope is deliberately partial and the trade is recorded rather than left to be rediscovered.**
The 19 patterns that accept only a numeric year are untouched: they are the bare-year forms that
carry no comma before the year (`(Smith 2020)`) and the multi-year lists, where a two-word
`in press` would let ordinary prose — `(as noted in press releases)` — pose as a citation. Two
controls assert exactly that prose stays unmatched.

**Evidence.** Full-corpus diff: **3 papers moved, all better, zero regressions** — annals_4
in-text F1 0.9494 -> 0.9640 (misses 15 -> 10), annals_3 0.9640 -> 0.9714 (9 -> 7), annals_2
0.8919 -> 0.8949 (9 -> 8). **696 tests / 106 suites pass.** The 14 new assertions were watched
failing first — 10 failed, and the 4 that passed were the controls plus the one shape that
already worked.

## 0.7.76

**A narrative citation carrying an AOM/Chicago colon page locator — "Teple (1949: 153)",
"Keltner et al. (2003: 268-269)" — was not detected by ANY of the five narrative patterns; and
two of those five silently attributed a multi-author citation to the WRONG author.**

Measured before the change with a 5 shapes x 5 qualifier-forms matrix
(a probe script, probe-qualifier-gap, run in the consumer platform):

| narrative shape | bare | APA `, p. 153` | AOM `: 153` |
|---|---|---|---|
| single | ok | ok | **none** |
| two-author | ok | ok | **none** |
| et al. | ok | ok | **none** |
| mixed-list et al. | ok | **none** | **none** |
| multi-author "and" | ok | **`Buckley|2009`** | **none** |

AOM and Chicago author-date write the page after the year as `: 153`, where APA writes
`, p. 153`. `singleNarrative`, `twoAuthorNarrative` and `etAlNarrative` already tolerated the
APA form; the colon form was never added, and every narrative pattern anchors on the closing
paren immediately after the year — so an untolerated qualifier does not degrade the match, it
destroys it. **11 of the 83 remaining in-text recall misses across the corpus are exactly this
shape** (amj_1, annals_2, annals_3) — 13% of all remaining recall loss from one gap.

**The second defect is a WRONG VALUE, not a miss, and it is the more serious one.**
`mixedListEtAlNarrative` and `multiAuthorAndNarrative` carried no tolerance at all — not even
the APA comma form the other three had. So
`"Ferris, Liden, Munyon, Summers, Basik, and Buckley (2009, p. 1397)"` fell through to
`singleNarrative` and was mis-keyed to the LAST author, reported as **Buckley (2009)**. A
citation attributed to the wrong first author resolves to the wrong reference, or to none, so an
honest manuscript is accused of an unmatched citation.

**One shared `NARRATIVE_QUALIFIER` now serves all five patterns.** The colon branch requires a
DIGIT after the colon, mirroring the rule the `;`-bundle splitter already used, so a real
`Author: Title` or an institutional `ACRONYM: Name` cannot be swallowed.

**A qualifier is a page or a note — never a YEAR LIST**, and getting that wrong cost a
regression that the suite caught immediately. The moment the qualifier reached
`multiAuthorAndNarrative`, `"Smith, Jones, & Lee (2018, 2019, 2020)"` matched as ONE citation
whose span strictly CONTAINS the per-year siblings `sameAuthorMultiYearNarrative` emits — and
the de-overlap pass then dropped every sibling, turning three citations into one. The comma
branch now refuses a qualifier opening with a bare year followed by `,` or `)`.

**And that refusal was itself wrong on the first attempt, in a way that reads correctly.**
Written as `,\s*(?!YEAR\s*[,)])[^)]+`, the engine simply backtracks `\s*` to consume nothing,
evaluates the lookahead against `" 2019"` instead of `"2019"`, finds a space where it needs a
digit, and succeeds — admitting the exact year list it was written to refuse. The assertion is
now anchored on the comma and consumes the whitespace itself, leaving the engine no shorter
alternative to retry. Watching the test fail first is what caught it.

**Evidence.** Full-corpus diff: **3 papers moved, all better, zero regressions** —
amj_1 in-text F1 0.9770 -> 0.9873 (misses 7 -> 3), annals_3 0.9373 -> 0.9640 (misses 16 -> 9),
annals_2 0.8889 -> 0.8919 (misses 10 -> 9). Corpus mean in-text F1 0.962 -> 0.964, matching F1
0.955 -> 0.957. **682 tests / 105 suites pass.** The 13 new assertions were watched failing
first — 9 failed, and the 4 that passed were the controls.

## 0.7.75

**Three ways the v0.7.74 running-head guard could report a WRONG year — found by a
three-provider cross-model round, in code that already had a clean full-corpus diff and 664
green tests.**

That is the point worth recording. v0.7.74 was not unreviewed: it shipped with one paper moved,
zero regressions on the other fifteen, and a full suite green. Three independent models
(anthropic / openai / xai) each found a hole anyway, and two of them found the same one from
different directions.

**1. The two-condition rule could not tell furniture from a second REAL year** (anthropic, and
independently xai from the inverted layout). A legitimate multi-year citation whose page break
lands between the author list and the first year has exactly the same shape:
`(Author,\n\n\f2016a\n\n2016b)` silently dropped the real `2016a`.

The discriminator is now **distributional, and it was measured rather than argued**. Across all
18 papers of the iterate corpus, every form-feed-glued bare year occurs **at least twice** — one
distinct value per document, counts 2/13/10/12/10/10 — and there are **zero singletons**. A
running head repeats once per page; a year caught in a genuine mid-citation page split does not.
The guard now fires only on a form-feed-glued year that RECURS in the same text.

The accepted cost, stated plainly: a document whose running head appears exactly once is no
longer protected. That is the safe direction — a miss, never a wrong year.

**2. The pattern had no right boundary after the real year** (openai, and independently xai).
Any token merely STARTING with four digits satisfied it, so
`\f2016\n\n2020 participants completed the study` blanked the real 2016 and reported **2020**.
The real year must now be followed only by same-line whitespace and then a line break, `)`, `]`,
`,`, `;` or `:`.

**3. `raw` and `context` were no longer the original text** (openai, and independently xai).
Both are documented as the source span, and Scimeto/Scimeto stores them verbatim as the
user-visible `citation_text` and `context_text`
(the consumer platform's processing step). Masking made them carry blank runs
where the document had characters — a field claiming to be the source while not being it, which
is precisely the class of defect this library exists to catch. Both are now sliced from the
UNMASKED string. `normalized` is deliberately left as computed from the masked text: it is the
cleaned form, not a claim about the source.

**Evidence.** Behaviourally **identical to v0.7.74 on the corpus** — 0 papers moved, 0 metric
changes — while retaining the whole v0.7.74 gain against the pre-fix baseline (annals_2: in-text
F1 0.8835 -> 0.8889, matching F1 0.8937 -> 0.8967, spurious 32 -> 31, missed 11 -> 10). So the
hardening closed three wrong-value holes at zero measured cost. 673 tests / 104 suites pass;
the five new assertions were each watched failing first.

**Scope limits, recorded because they are real and not fixed here.** The guard protects
`detectCitations` only: `detectHarvardCitations` and `detectNumericCitations` never see it, and
`parseReferences` runs on unmasked text — so a reference entry split by the same running head
still carries furniture (measured: annals_4 parses an author as **"Annals Binning"**). xai's
point that a one-sided repair can itself create a mismatch is correct and is filed, not waived.

## 0.7.74

**A bare-year PAGE RUNNING HEAD inside a parenthetical citation was taken as the citation's
year, FABRICATING a citation that does not exist and losing the real one.**

Found by regression testing cycle 9 (2026-09-01) on annals_2 = 10.5465/annals.2016.0011.
AOM Annals prints its volume year as a running head. When the page break falls between a
citation's author list and its year, docpluck 2.4.137's `normalize_text(academic)` yields,
verbatim:

    (Green, Tonidandel, & Cortina,\n\n\f2018\n\n2016).

Every parenthetical matcher takes the FIRST year token after the author list, so citelink
emitted **(Green, Tonidandel, & Cortina, 2018)** — a year that appears nowhere in the paper —
and lost the real 2016, which the reference list states plainly ("Green, J. P., Tonidandel, S.,
& Cortina, J. M. 2016. Getting through the gate…").

For an integrity tool this is the worst class available. The fabricated citation resolves to no
reference, so an **honest manuscript is reported as having an unmatched citation**. Nothing
crashes and no test goes red. Inside a `;`-bundle it is worse still: the member matchers are
`$`-anchored after the year, so the intervening running head made the whole member unmatchable
and it was dropped outright — a silent recall loss on top of the fabrication.

**Fix.** `maskPageRunningHeadYears` blanks the furniture year before detection. Both halves of
the rule are load-bearing and each has a control asserted in the tests:

* the year must be **adjacent to a form feed and alone on its line** — that is what makes it
  page furniture rather than content. Without this half a real multi-year citation
  `(de Melo, Marsella, & Gratch, 2016, 2017)` would be corrupted.
* another bare year must **follow it on a later line inside the same parenthetical** — that is
  what proves the citation's real year is still to come. Without this half a legitimate
  citation split across a page, `(Smith,\n\f\n2016)`, would be corrupted.

The furniture year is replaced by the same number of spaces, never deleted, so every `position`
this module reports still indexes the caller's own string. An offset-shifting fix would be
invisible to a diff and fatal to any consumer that slices by offset.

**Scope, measured.** 57 bare-year running-head lines survive docpluck 2.4.137's
`H0_header_banner_strip` across the 6 AOM papers in the iterate corpus, so the upstream gap is
systematic for that publisher; filed there as well. This guard is citelink's own defence,
because citelink is fed text by extractors it does not control.

**Evidence.** Full-corpus diff over the 16 scorable iterate papers: exactly one paper moved —
annals_2, in-text F1 0.8835 -> 0.8889, matching F1 0.8937 -> 0.8967, spurious detections 32 ->
31, missed gold 11 -> 10 — and **zero regressions elsewhere**. 664 tests / 104 suites pass. The
8 new assertions in `tests/pageRunningHeadYear.test.ts` were watched failing first (5 failed,
and the 3 that passed were the controls, which is the shape a correct guard has).

## 0.7.73

Two reference-list defects found by the **R-0177 second-model audit**, which returned FAIL on
two papers the F1 gate had scored as passing (regression testing 2026-08-04).

**1. A wrapped author list after a BLANK line dropped its first author** (annals_2 =
10.5465/annals.2016.0011). The paper prints, with the "*" marking a reviewed study:

    …Journal of Applied Psychology, 102: 274-290.
                                                    ← blank line
    *Casper, W. J., Eby, L. T., Bordeaux, C., Lockwood, A., &
    Lambert, D. A. 2007. Review of research methods in IO/OB work-family research.

This parsed as **"Lambert 2007"** instead of "Casper 2007", so the correctly-detected in-text
"Casper, Eby, Bordeaux, Lockwood, & Lambert (2007)" had no correctly-keyed reference to resolve to.

Root cause: the blank line makes the entry its own ~159-char block, and line-joining was skipped
for any block under 200 chars — but ONE reference whose author list wraps is legitimately shorter
than that. The continuation line cannot be identified by shape ("Lambert, D. A. 2007." is
indistinguishable from a real opener); the reliable signal is the line BEFORE the break being a
grammatically INCOMPLETE author list (ending in "&"/"and"/a comma/an initial), which a reference
never is. The same entry after a single newline joins fine, which is why a synthetic
single-newline test passes while the real document stays broken.

**2. An "n.d." (no date) reference lost its author and title entirely** (annals_3 =
10.5465/annals.2022.0049). "n.d." is the standard APA/AOM marker for an undated source, with a
letter suffix when one author has several. Only a 4-digit year was recognized, so an n.d. entry
matched no year, and the author/title extraction — which is gated on the year position — never
ran. Two fixes were needed: the AOM concatenation splitter now accepts "n.d." as a date token
(annals_3 prints all three references on ONE line, so both Merriam-Webster dictionary entries
were being swallowed into the preceding reference), and an n.d. marker occurring BEFORE any
matched year now wins — otherwise the trailing "Accessed November 2, 2022" access note was taken
as the publication year, which also dragged the whole entry into the author field.

**The n.d. match is case-SENSITIVE, and that matters.** The first attempt matched
case-insensitively and hit the *initials* of "Tomcik, **N. D.**," in chan_feldman_2025_cogemo,
re-dating a perfectly good 2009 reference to "n.d." and turning a 1.000-references paper into
0.989. Caught only by the full-corpus diff — no unit test would have. The marker is the lowercase
literal; author initials are always uppercase. Pinned by a regression test.

**annals_2 references 0.947 → 0.953, matching 0.893 → 0.894; annals_3 references 0.983 → 0.992;
chan_feldman restored to 1.000. No regression on any of the 16 corpus papers.** Both fixes
verified red-before-green (3 and 4 failing assertions respectively). Tests:
`referenceBlankLineWrappedAuthors.test.ts` (5), `referenceNoDateEntry.test.ts` (6).

## 0.7.72

A FULL PUBLICATION DATE is no longer parsed as the reference title
(regression testing 2026-08-04, surfaced on amd_1 = 10.5465/amd.2023.0106).

APA cites magazines, blog posts, working papers and news with a full date rather than
a bare year:

    Christodoulou, D. 2023, January 10. AI marking: Could ChatGPT mark your
    students' essays? Tes Magazine.

The year matcher consumes only "2023", leaving ", January 10. AI marking: …", so the
title terminator landed on the DATE and the parsed title became "January 10." — the
real title lost. 3 of amd_1's 24 references (all its dated web/working-paper sources)
were affected, holding references F1 at 0.833 against a **perfect 1.000 author+year key
match** — the signature of a pure field defect, invisible to a key-only metric.

A wrong title is not cosmetic: the title is what reference verification, retraction
lookup and DOI resolution match on, so such a reference silently cannot be verified
against any external source, and it is what the user reads in their reference list.

The date is now STRIPPED from the head of the title section. A first attempt merely
re-anchored the terminator past it, which a **codex cross-model review** showed was
wrong in two ways, both reproduced locally before the rewrite: the date stayed *inside*
the title ("January 10. AI marking: …"), and a "?"-terminated title additionally dragged
in the journal. The same review caught that the original tests — asserting only "not
exactly the date" plus "contains the real title" — passed against both defects, since a
title that merely STARTS with the date satisfies them; they now assert exact titles.

A DAY number is required, so a month-only head ("March.") is left to the single-word
branch, which has a prose guard — "Author. 2023. March. Journal of Applied Psychology."
is a legitimate one-word title, and stripping month-only heads promoted the journal into
the title. Ordinal days ("June 3rd.") and abbreviated months ("Jan. 10.") are handled;
"May 2023." (month + year) is correctly not stripped.

**amd_1 references F1 0.833 → 0.958 (+0.125); amj_1 0.988 → 1.000 (+0.012)** — the fix
generalized to a second paper, confirming a real class rather than an overfit. 0
regression across the other 14 corpus papers. Verified red-before-green. Test:
`referenceDateSuffixTitle.test.ts` (8).

Known adjacent issue, deliberately NOT changed: a title genuinely ending in "?" absorbs
the following source ("Does power corrupt? Tes Magazine."), because the terminator search
prefers "." so an interior question mark does not truncate a title. Verified PRE-EXISTING
and independent of this fix. Taking the earliest of [.?!] was measured across the 16-paper
corpus and moved references F1 by exactly 0.0000 — no demonstrated benefit — so the
existing trade-off stands rather than be churned on a hunch.

## 0.7.71

Numbered TABLE-NOTE SOURCE CATALOGUES are no longer harvested as in-text citations
(regression testing 2026-08-04, surfaced on annals_2 = 10.5465/annals.2016.0011).

Academy of Management Annals tables carry a footnote listing every source behind the
table's recommendations, each entry prefixed by the index number the table body refers
to, with no separator:

    Notes: Sources used to derive evidence-based recommendations: 3Aguinis and
    Vandenberg (2014), 7Aram and Salipante (2003), 32Castro (2002), 80Ployhart and
    Vandenberg (2010), ...

These are a bibliography-style catalogue, not prose citations, and the human-verified
gold excludes them.

**The damage was worse than spurious extras.** The glued index digit already breaks the
FIRST author, so citelink never detected "3Aguinis and Vandenberg (2014)" at "Aguinis" —
it anchored on the SECOND author and emitted a MIS-KEYED "Vandenberg (2014)", losing the
real first author. Every one of those reaches the user as a citation to reconcile, or as
a citation-matching ISSUE against their manuscript.

The guard walks LEFT from a detected citation over the entry's author-list run and
suppresses it when the ENTRY's opener is glued onto index digits. The walk stops at any
character that cannot occur inside one author list (`.` `;` `:` `(` `)` and digits),
which keeps it inside a single entry — that bound is load-bearing: a permissive walk
without the hard stops flagged 158 detections on annals_2 **including real prose
citations** ("(Karabag & Berggren, 2016)", "(Cortina et al., 2017a)") by eventually
reaching an unrelated year digit. A lowercase particle is accepted as an opener
("89van Aken (2004)"), which a capital-only test missed.

Author-year only by construction — numeric-paradigm papers go through
`detectNumericCitations`, a separate path, so a numeric citation (which legitimately
lives among digits) can never reach this guard.

**annals_2 intext F1 0.631 → 0.883 (+0.253), matching 0.697 → 0.893 (+0.196)**;
precision 0.475 → 0.836 with **recall unchanged at 0.937** and unmatched_gold unchanged
at 11 — a pure precision gain. 0 regression across the other 15 corpus papers, and
recall did not drop on any paper. None of the 147 suppressed detections appears in the
gold. Verified red-before-green (3 suppression assertions fail without the fix; the 4
recall-protection assertions stay green). Test: `tableNoteSourceIndex.test.ts` (7).

## 0.7.70

Unparenthesized bare-year multi-author narrative citation (2026-08-04). annals_1 prints
"…Fox, (Grace) Ahn, Janssen, Yeykelis, Segovia, & Bailenson, 2015 found that…" — the year
carries NO parentheses, so every narrative pattern (all anchored on `\(year\)`) missed it
and the citation was not detected at all. Pairs with the v0.7.66 `(Grace)` aside fix, the
other half of the same citation.

## 0.7.69

Hardening of the v0.7.65–0.7.68 changes after a **codex cross-model review** (2026-08-04).
Four claims were raised; each was treated as a hypothesis and reproduced locally before any
edit — three were real, one was correctly refuted. Chief among them: `fuzzyNameMatch`
despacing merged genuinely different surnames ("van Dam" vs "VanDam" are both real academic
surnames, and v0.7.67 scored them an exact 1.0, so a "VanDam (2020)" citation resolved to
the "van Dam" reference at full confidence). The despaced hit now scores 0.98 — strictly
below a true normalized-exact match — so a real exact match always wins and a despaced-only
hit stays visible as lower-confidence rather than silently claiming certainty.

## 0.7.68

Particle surname + "et al." as a `;`-bundle member (2026-08-04, annals_1). The bundle-member
et-al matcher was built on `SURNAME_LASTNAME` (a single surname word) while every sibling
matcher in the same loop uses the particle-aware `COMPOUND_SURNAME`, so "de Visser et al.,
2016" matched no bundle matcher and the member was silently dropped — while the identical
standalone citation elsewhere in the same document worked, which is why the audit logged it
as an occurrence-count discrepancy rather than a parse failure. annals_1 intext 0.9848 →
0.9876, matching 0.9819 → 0.9847; 0 regressions.

## 0.7.67

Particle-less compound surnames (2026-08-04, annals_1). "Strohkorb, S." and "Strohkorb Sebo,
S." are two genuinely different authors sharing a prefix. Three stacked defects, all needed
for the citation to resolve — the worst being entry SPLITTING: `newRefLinePattern` matches
`particlePrefix + Surname + ", I."`, and "Strohkorb" is not a known particle, so the line was
not recognized as a new reference and was JOINED onto the previous entry. The audit reported
this as a matching bug ("matched to the wrong same-surname reference 'Sebo'"); the root cause
was upstream — the reference really was keyed on "Sebo" because the entry boundary was wrong.

## 0.7.66

Parenthesized preferred-name aside in author lists (2026-08-04, annals_1: "Fox, (Grace) Ahn,
Janssen, … & Bailenson"). TWO independent defects, either of which alone breaks matching:
the citation-side author-list alternation could not cross "(Grace)" so the citation was not
detected at all; and — the more dangerous half — the reference-side `authorPattern` lookahead
saw "(" instead of `,\s*[A-ZÀ-Ÿ]`, resynced at the next parseable author, and SILENTLY DROPPED
the first author "Fox", keying the reference on "Ahn". Invisible in aggregate metrics: the
other five authors parse cleanly, so the reference still looks well-formed while pointing at
the wrong person.

## 0.7.65

Welsh patronymic "Ap"/"Ab" surname particle (2026-08-04, annals_1: "& Ap Cenydd, 2016"). The
detector's `SURNAME_PARTICLE` whitelist omitted it, so `COMPOUND_SURNAME` could not span "Ap
Cenydd"; the multi-author capture anchored on the bare trailing token "Cenydd" and dropped the
five preceding authors. The reference parser was always correct here (it reads the `Lastname,
Initials` shape positionally, not via the particle regex) — that producer/consumer asymmetry is
why a reference-side check alone would not have caught it. Corrects the 2026-07-04 audit notes's
hypothesis that this was a "6-author chained parenthetical" limit; a 6-author citation with no
particle parses fine, asserted as an explicit control.

## 0.7.64

Reference author with a HYPHENATED initial no longer dropped (regression testing
2026-07-04, R-0177 Sonnet audit on annals_1). "Camilleri, A. R., Cam, M.-A., &
Hoffmann, R. 2007." parsed only 2 authors — "Cam, M.-A." was lost because the initials
patterns did not admit a hyphen between initials, so "M.-A." wasn't recognized as
initials and "Cam" was mis-split away. The under-count then broke matching: the in-text
et-al citation "Camilleri, Cam, & Hoffmann (2007)" needs the reference to have ≥3
authors (`matchEtAl`), so with authorCount=2 it scored below threshold and went
unmatched. Both initials patterns in `parseAuthorsFromSection` (the `authorPattern`
group and the comma-split fallback test) now allow `[-\s]` between initials. annals_1
matching 0.975→0.978; 0 regression. Test: `referenceHyphenatedInitials.test.ts` (3).

## 0.7.63

Reference-parser particle-surname fix — a reference-list entry whose first author has
a name particle was dropped or mis-keyed, so it never matched its citations
(regression testing 2026-07-04, surfaced by the R-0177 second-model audit on
annals_1, which the summary-F1 gate scored as a passing 0.980 refs). annals_1 refs.f1
0.980→0.989, matching 0.953→0.975; 0 regression on the other 12 papers.

- **Single particle** "Ben Mimoun, M. S., Poncin, I., & Garnier, M. 2012." was keyed on
  "Ben" (or dropped entirely), because FOUR hand-copied particle lists in
  `referenceParser.ts` had drifted incomplete (all omitted "Ben"/"Bin"/"Ibn"/"Ter"):
  the APA/Harvard/AOM concatenation splitters, `parseAuthorsFromSection`'s `particleAlt`,
  and `parseBareYearReference`'s `capParticle`. Consolidated the splitter lists into one
  shared `REF_SPLIT_PARTICLE` constant and added the missing particles to all four,
  kept in sync with `COMPOUND_SURNAME`. Effect: the gold's two "Ben Mimoun" references
  now match AND the 6+ in-text "Ben Mimoun et al." citations resolve.
- **Double particle** "Von Der Pütten, A. M., Krämer, N. C., …" was keyed on "Von"
  because the AOM bare-year path's has-comma detector consumed only ONE optional
  particle; changed to `(?:capParticle\s+)*` so a stacked particle surname is seen as
  a comma-format first author and kept whole.
- Test: `referenceParticleSurnameSplit.test.ts` (5).

## 0.7.62

Multi-year multi-author citation support — an explicit multi-author citation with a
trailing YEAR LIST now emits one citation per year, all keyed on the FIRST author
(regression testing 2026-07-04, surfaced on annals_1). Two distinct code paths
(parenthetical and narrative), fixed as separate defect classes. Full-corpus baseline
diff: annals_1 intext.f1 0.975→0.978, matching 0.947→0.953; 0 regression on the other
12 papers, 0 new false positives.

- **Parenthetical `(A, B, & C, Y1, Y2)`** — "(de Melo, Marsella, & Gratch, 2016, 2017)"
  emitted only the first year (2016). The `sameAuthorMultiYear` splitter handled only
  the single-author "(de Melo, 2016, 2017)" and et-al "(Smith et al., 2016, 2017)"
  shapes; the explicit-author list fell to the generic in-paren scanner, which captures
  one year. **Two sub-forms:** (1) the standalone `INPAREN_AUTHOR_YEAR` scanner now
  detects a trailing "(,YYYY)+" continuation and emits per-year siblings; (2) inside a
  ';'-bundle ("(…; de Melo, Marsella, & Gratch, 2016, 2017; …)" — how annals_1 actually
  writes it), the $-anchored member matchers captured one year, so a multi-year member
  matched none and the WHOLE citation was dropped — the shared `emitAllBundleYears`
  helper now emits one narrow-window citation per year (the caller skips its full-span
  emit when the helper fires, so de-overlap keeps the siblings). Implemented
  NON-RECURSIVELY on purpose: a nested `detectCitations` call resets the module-level
  `g`-flag `multipleCitations.lastIndex` and hangs the outer loop. Test:
  `multiAuthorMultiYearParenthetical.test.ts` (13).

- **Narrative `A, B, & C (Y1, Y2)`** — "de Melo, Marsella, & Gratch (2016, 2017)" emitted
  the right count but keyed ALL year siblings on the LAST author ("gratch") instead of
  the first, because `sameAuthorMultiYearNarrative` captured a single leading surname in
  group 1, so it matched at the last author. group 1 now admits a comma-separated author
  list; the handler splits it and keys on the first author. A `stripLeadingNonNameWord`
  guard (as in `etAlNarrative`) prevents a preceding sentence word being swallowed
  ("As de Visser, …" → "de visser", not "as de visser"). Test:
  `multiAuthorMultiYearNarrative.test.ts` (8).

## 0.7.61

Two narrative-citation detection fixes surfaced by onboarding **annals_1** (Glikson &
Woolley, "Human Trust in Artificial Intelligence", Academy of Management Annals 2020) —
regression testing cycle 9 (2026-07-02). Both reproduce on CLEAN text (not docpluck
artifacts). Full-corpus detection-set baseline diff: only annals_1 + annals_2 moved (both
improved), 0 regression on the other 11 papers, 0 new false positives. annals_1 intext.f1
0.909→0.975, matching 0.891→0.947.

- **Two-author narrative with "&"** (`twoAuthorNarrative`, +siblings): "Wang & Benbasat
  (2007)", "Möhlmann & Zalmanson (2017)" were mis-keyed to the SECOND author ("benbasat",
  "zalmanson") because the narrative connector was hard-coded to the literal "and" — the
  "&" form fell through to `singleNarrative`, which caught the trailing last-author. The
  parenthetical patterns already accepted "&"; the narrative ones did not. The connector
  now accepts both "and" and "&" in `twoAuthorNarrative`, `multiAuthorAndNarrative`,
  `twoAuthorParentheticalHarvardNoComma`, `possessiveTwoAuthor`, and
  `sameAuthorMultiYearNarrative`. Test: `twoAuthorNarrativeAmpersand.test.ts`.

- **Et al. narrative with a particle surname** (`etAlNarrative`, `sameAuthorMultiYearNarrative`):
  "de Visser et al. (2017)", "Ben Mimoun et al. (2012)", "Von Der Pütten et al. (2010)"
  dropped the leading particle and keyed on the last name-part ("visser", "mimoun",
  "putten"), never matching their reference. The first author now uses `COMPOUND_SURNAME`
  (particle-aware) instead of the plain `SURNAME_LASTNAME`. A companion over-capture guard
  (`stripLeadingNonNameWord`) prevents a preceding sentence lead-in from being swallowed
  into the compound ("As de Visser et al." → "de visser", not "as de visser"). Test:
  `etAlNarrativeParticleSurname.test.ts`.

## 0.7.60

A same-paragraph page-only back-reference that ELIDES the year — '"…quote…" (Slovic &
Fischhoff, p. 549).' where the author was cited with a year moments earlier — was not
detected — regression testing cycle 8 (2026-07-02), chen_2021_jesp (TC-G), R-0177
deep audit.

citelink's detectors require a 4-digit year, so a year-less "(Author, p. N)" was missed.
Fix: a stateful post-pass (`YEAR_ELIDED_PAGE_REF`) that resolves the year from the
nearest already-detected same-first-author citation. FP is bounded hard: (1) a page
locator ("p. N"/"pp. N") AND no year are both required — a bare "(Name)" never matches;
(2) the year is taken ONLY from a citation citelink already detected for that exact
author, so it can never invent a citation for an author not otherwise cited with a year.
chen intext.f1 +0.002, matching +0.004 ("(Slovic & Fischhoff, p. 549)" now resolves to
1977). Full-corpus diff: only chen moved, 0 new FP anywhere (the post-pass added zero
spurious predictions across the corpus), 0 regression. +4 tests.

## 0.7.59

A narrative et-al citation whose FULL reference is spelled out inline in square brackets
— "McCullough et al. [McCullough, M. E., … (1997). … 321-336.] demonstrated…" — was not
detected — regression testing cycle 8 (2026-07-02), chan_feldman_2025_cogemo (TC-J),
R-0177 deep audit.

`etAlNarrative` requires "(" immediately after "et al.", so the "[" bracketed-reference
form (chan's abstract spells out its two McCullough references inline) was missed. Fix:
`etAlBracketedInlineRef` — an et-al lead-in followed by "[<Surname>, <Initial>. … (year)",
keyed to the first year inside the bracket. The bracket opener is tightly required to be
an author-list token (surname — including internal-capital surnames like "McCullough" —
comma, initial+dot) so it can never fire on an editorial bracket ("[Note: …]"), a numeric
citation ("[12]"), or a bracketed quote. chan matching 0.986->1.000 (both McCullough
bracketed refs now resolve; chan fully citelink-DRY). Full-corpus diff: only chan moved
(the one new prediction is the real abstract citation the gold's multiset keys differently
— a gold under-count, not an FP), 0 regression elsewhere. +5 tests.

## 0.7.58

A narrative citation whose parentheses hold a MULTI-YEAR LIST ("McCullough et al. (1997,
1998)", "Bishop (2019, 2020)", "Werth and Strack (2001, 2003)") emitted only the FIRST
year, dropping every year after it — regression testing cycle 8 (2026-07-01),
chan_feldman_2025_cogemo (TC-I), R-0177 deep audit.

The single/two/et-al narrative patterns each accept an optional trailing in-paren
qualifier `(?:,\s*[^)]+)?` (added in 0.7.55 for "(1977, Experiment 3)" / "(1977, p. 12)").
That tolerance SWALLOWED a genuine second year: "(1997, 1998)" matched with year=1997 and
absorbed ", 1998" as an ignored qualifier. The PARENTHETICAL form "(Author, Y1, Y2)" was
already handled by `sameAuthorMultiYear`. Fix: a new `sameAuthorMultiYearNarrative` pattern
fires FIRST on a PURE year-list (2+ comma-separated years, no page/note token) across the
et-al / single / two-author narrative shapes, emitting one citation per year at a distinct
position window (mirroring the parenthetical loop); the three narrative loops skip a span
that loop already consumed, so no full-span first-year duplicate appears. A non-year
qualifier does not match the year-list, so "(2020, p. 12)" stays a single citation. chan
intext.f1 0.987->0.990, matching 0.986->0.993 (McCullough 1998 recall recovered); xiao also
recovered a real "(1982, 2014)" dual-year narrative. Full-corpus diff: only chan + xiao
moved (both improved), 0 new FP, 0 regression, 0 same-span duplicates. +8 tests.

## 0.7.57

A narrative citation whose author is an ALL-CAPS organization acronym ("JASP (2023)",
"WHO (2020)") was not detected — regression testing cycle 7 (2026-06-30),
collabra_90203, R-0177 deep audit.

singleNarrative's COMPOUND_SURNAME requires a lowercase letter after the first capital,
so an all-caps acronym author in narrative position ("JASP (2023)") was missed even though
the "JASP Team" reference parsed. Broadening the bare all-caps narrative form was long
deferred (high FP risk: "(SDE)"/"(SIR)"/"(ODE)" + a year in technical papers). Fix: a
narrativeAbbrev pattern GATED on the ORGANIZATION_ABBREVIATIONS allowlist (so it can never
fire on an inline technical acronym), keyed on the expanded org name so it matches the
"JASP Team" reference. Added JASP to the allowlist. collabra intext.f1 0.987->0.990,
matching 0.993->1.000 (JASP now matched). Full detection-set corpus diff: 0 new FP, 0
regression (only collabra moved). +5 tests.

## 0.7.56

An APA reference whose author spells the GIVEN NAME in full ("Hoffman, Martin L. (1981)")
was swallowed when concatenated after a DOI/URL-terminated previous reference —
regression testing cycle 7 (2026-06-30), chan_feldman_2025_cogemo, R-0177 deep audit.

splitConcatenatedApaReferences' author opener required "Surname, Initials." A full first
name did not match, so when docpluck flowed "…309601282 Hoffman, Martin L. (1981). …" onto
the previous reference, the splitter never opened a new entry and Hoffman was lost (chan:
89 refs vs 90 gold). Fix: the given name may be initials OR a Capitalized full word +
optional middle initial; the trailing `(year).` closer prevents over-matching a mid-title
"Word, Word". chan refs.f1 0.994->1.000, matching 0.980->0.986. Full corpus diff: only chan
moved (improved), 0 regression. +3 tests.

## 0.7.55

A narrative citation with a trailing in-paren qualifier after the year was dropped —
regression testing cycle 7 (2026-06-30), chen_2021_jesp, R-0177 Sonnet deep audit.

`singleNarrative` and `twoAuthorNarrative` anchored on the closing paren IMMEDIATELY
after the year ("Smith (2020)"), so a legal trailing qualifier — "Slovic and Fischhoff
(1977, Experiment 3)", "Fischhoff (1977, p. 12)" — failed the closing-paren match and the
whole citation was missed. The et-al narrative already tolerated this; the single/two-author
narratives did not. Fix: add the same optional `(?:,\s*[^)]+)?` qualifier to both.
chen intext.f1 0.983->0.988, matching 0.950->0.959. Full detection-set corpus diff: 0 new
false positives, 0 regression (only chen moved). +4 tests.

## 0.7.54

A sentence-initial connector before a 3+-author narrative citation collapsed the
citation to its LAST author — regression testing cycle 7 (2026-06-30), amp_1,
surfaced by the R-0177 Sonnet audit.

The 2026-05-26 connector guard dropped a `multiAuthorAndNarrative` match whose first
captured token is a sentence connector ("Also,", "Similarly,") so a downstream pattern
could re-pick the real citation. That is correct for a TWO-author list ("Also, Werth and
Strack (2003)" → `twoAuthorNarrative` re-picks "Werth and Strack"), but for a 3+-author
list there is no downstream pattern that recovers the full citation: only
`singleNarrative` survives, catching the LAST author — "Similarly, Kickul, Griffiths,
Brannback, and Robb (2023)" produced a spurious "Robb (2023)" with the wrong first author.

Fix: when the leading captured author is a connector, strip the connector token(s) and
re-emit the citation starting at the first real surname (recomputing the span so the
adverb is not carried), recovering "Kickul, Griffiths, Brannback, and Robb (2023)" with
first author "Kickul". The two-author and single-author connector cases are unchanged.
Full 11-paper detection-set corpus diff: zero new false positives, zero regression (the
canary corpus has no CLEAN-text instance — amp_1's live occurrence is additionally
docpluck-glyph-corrupted "Brännback"→"Br€ annback", filed to docpluck, so it recovers
only once that glyph is fixed). +5 regression tests (507 total).

Surfaced by the R-0177 second-model audit (regression testing cycle 7).

## 0.7.53

A phantom reference was created from an ORPHANED EDITOR LIST — regression testing
cycle 7 (2026-06-30), amp_1, surfaced by the R-0177 Sonnet re-audit.

When docpluck injects a running-header page number mid reference-list, an edited-book
chapter can split into two entries: the real chapter ("Feldman, D. C. 2008. Building and
maintaining a strong editorial board. In Y. Baruch, … (Eds.), Opening the black box of
editorship: 68-74. London: Palgrave Macmillan.") and an orphaned tail that BEGINS with
the editor list and ends in the injected page-footer year ("Baruch, A. M. Konrad, …
(Eds.), Opening the black box of editorship: 68-74. London: Palgrave Macmillan. 2024").
citelink keyed the orphan as a phantom "Baruch (2024)" reference with an empty title.

Fix: `looksLikeOrphanedEditorList` rejects an entry with an empty title whose author
segment runs into "(Eds.)," with NO 4-digit publication year ahead of the editor list. A
real chapter always carries its year before the editors; a "." inside author initials
("A. M.") is not a sentence break, so the year — not a period scan — is the reliable
signal. Net on amp_1: references F1 (strict) 0.963 → 0.969 (the spurious Baruch reference
removed). Zero regression on the 10 other reference papers (byte-identical); no real
edited-book chapter was rejected.

## 0.7.52

A capitalized two-word particle surname ("Van Iddekinge") was truncated to its particle
("Van") in bare-year (AOM/ASA/Chicago) references — regression testing cycle 7
(2026-06-30), annals_2, surfaced by the R-0177 Sonnet audit.

`parseBareYearReference` chose its author sub-parser from `hasCommaInFirstAuthor` /
`hasNoCommaFullNames`, both of which tested `^[A-Z][a-z]+,` against the FIRST WORD. For
"Van Iddekinge, C. H., …" the first word "Van" is followed by a space (not a comma), so it
concluded "no comma in first author" and routed to the no-comma full-name parser — which
read "Van Iddekinge" as lastName="Van", firstName="Iddekinge", dropping the real surname.
The lowercase tussenvoegsel "van Aken" already parsed correctly (its first word starts
lowercase and never matched `^[A-Z]`); the capitalized "Van X" was the gap.

Fix: allow an optional capitalized-particle prefix (Van/Von/De/Della/Di/La/Mac/Mc/St/…) in
the comma-format detectors, so "[Particle] Surname, Initials" routes to the parser that
keeps the full surname. Net on annals_2: references F1 (strict) 0.936 → 0.947, matching
0.919 → 0.931 (the surname now keys correctly and its in-text mentions match). Zero
regression on the 9 other reference papers (byte-identical; only annals_2 carries a
capitalized particle surname).

## 0.7.51

AOM references concatenated on one line and separated by a literal `*` bullet marker
were not split — citelink lost every entry after the first (regression testing cycle 7,
2026-06-30, annals_2, surfaced by the R-0177 Sonnet audit).

docpluck's two-column AOM extraction preserves each entry's leading bullet as a literal
`*` BETWEEN concatenated references on the same line (`…13: 623-639. *Aguinis, H., &
Vandenberg, R. J. 2014. An ounce of prevention… *Aguinis, H., Werner, S., … 2010b. …`).
The `*` sits between the previous entry's terminal period and the next author, so
`splitConcatenatedAomReferences`' bare-year opener — whose lookahead expects an author
capital right after the whitespace — never fired, and the whole run stayed one block.

Fix: the `*` never occurs mid-word anywhere in the corpus (0 inline `\w\*\w` across every
fixture), so it is unambiguously a boundary artifact — drop a ` *` marker to a plain space
at the start of the splitter so the existing bare-year opener sees the real `Author Year.
Title` boundary. Net on annals_2: references F1 (strict) **0.684 → 0.936** (matched
160/172, was ~109), citation→reference matching **0.630 → 0.919** — ~50 references
recovered. Zero regression on the 9 other reference papers (byte-identical; only annals_2
carries `*` markers). The residual annals_2 field-mismatches are runner same-author-year
pairing artifacts (4 Aguinis 2014 siblings) + filed gold/docpluck issues, not citelink.

## 0.7.50

APA-path reference TITLE came out EMPTY when the year was resolved via a fallback
rather than the parenthesized `(YYYY)` — regression testing cycle 7 (2026-06-30),
amp_1 Diamond + annals_2 Grand, surfaced by the R-0177 Sonnet audit.

`parseAPAReference` gates BOTH author and title extraction on `yearMatch.index`, where
`yearMatch` is the parenthesized-year match. Two real reference shapes resolve the year
only through a fallback, leaving `yearMatch` null and the title empty:
- **comma-before-year (Jr. suffix):** `Diamond, A. M., Jr., 1986. What is a citation
  worth? …` — the bare-year fallback set `ref.year` but not `yearMatch`.
- **"in press":** `Grand, … in press. A systems-based approach to fostering robust
  science…` — the in-press fallback set `ref.year='in press'` but not `yearMatch`.

Fix: when the year is resolved through either fallback, synthesize a `yearMatch` anchored
at the END of the year / "in press" token so `afterYear` (the title section) and the
author section resolve. Net: amp_1 references F1 (strict) 0.951 → 0.963 (field_mismatches
3 → 2), annals_2 0.676 → 0.684 (6), zero corpus regression, in-text + matching
byte-identical. (A title that genuinely ends in `?` followed by a journal still runs into
the journal — the documented `.`-first terminator trade-off in
`apaTitleQuestionMarkBoundary`, which protects interior-`?` titles like "Science or
protoscience? Ten years later." — so Diamond's title is asserted by prefix.)

## 0.7.49

AOM bare-year reference TITLE truncation on amp_1 + annals_2, surfaced by the R-0177
second-model audit (regression testing cycle 7, 2026-06-30). The bare-year parser
(`parseBareYearReference`, used for AOM / ASA / Chicago author-date) had a primitive
title extractor that the APA path had already outgrown, truncating real titles in two
shapes:

**Quoted-phrase + subtitle drop.** `"An A is an A": The new bottom line for valuing
academic research.` — AOM/ASA titles are not fully quoted; only a phrase may be quoted.
The old `^"(.+?)"` rule grabbed only the quoted span `An A is an A` and discarded the
post-colon subtitle. (amp_1: Aguinis 2020, Rasheed 2020.)

**Single-word / Retraction-prefix truncation.** `Retraction. Externally commercializing
technology assets: An examination of different process stages.` — the old `indexOf('.')`
stopped at the first period, truncating the title to the lone word `Retraction`. (annals_2:
Hunton, Lichtenthaler, Min, Stapel, Walumbwa retraction notices.)

Fix: `extractTitleFromAfterYear` ports the APA-path title logic (first sentence-ending
period anchor + single-word / roman-numeral / volume-prefix re-anchors, with the
≥3-lowercase-word continuation guard) to the bare-year path, and only treats a leading
quote as the whole title when the closing quote is immediately followed by a sentence
boundary. Net: amp_1 references F1 (strict) 0.926 → 0.951 (field_mismatches 5 → 3),
annals_2 0.633 → 0.676 (field_mismatches 13 → 7), zero corpus regression on the 9 other
reference papers (byte-identical), in-text detection + matching byte-identical. The APA path
is untouched (the fix is a scoped addition to the bare-year parser only).

## 0.7.48

Two IEEE reference-parsing defects on ieee_access_2, surfaced by the R-0177 Sonnet
spot-check audit run against the CURRENT docpluck v2.4.98 fixture (regression testing
cycle 6, 2026-06-29). Both were hidden until the fixture was regenerated to the
installed docpluck — the older fixture carried a pymupdf-order author string that
masked them; production feeds docpluck/pdftotext, which exposes them.

**Single-initial IEEE authors mis-detected the style as Vancouver.** `hasIEEEAuthors`
required at least TWO initials (`J. A. Smith`), so a bracketed single-initial author
`[1] W. Yang` produced zero IEEE signal and the numeric-paradigm branch fell through to
`vancouver`. The surname-first Vancouver parser then kept the initials-first author whole
(`firstAuthorLastName = "W. Yang"` instead of `"Yang"`), so every reference keyed on
`w yang` and failed to pair with the gold's `Yang`. Fix: make the additional initials
optional (`[A-Z]\.\s*(?:[A-Z]\.\s*)*[A-Z][a-z]`), so a `[N] Initial. Surname` opener with
one OR more initials reads as IEEE — which routes `parseIEEEReference`, extracting `Yang`.
Net: references F1 (strict) 0.000 → 0.706, style false → true (ieee), matching 0.000 →
0.453, zero corpus regression.

**A bracket-numbered reference was truncated at an internal journal-name period,
dropping its year.** The Kermack & McKendrick reference [22], whose journal is
"Proceedings of the royal society of london. Series A, …", carries a period inside the
journal name. Step 1c's inline concatenation-splitter read "london. Series" as a sentence
end and "Series A, …" as a "Surname A," reference start (with a year within 300 chars),
so it FALSE-split the single entry at its journal name — orphaning "…Series A, … pp.
700-721, 1927." and leaving `ref.year` empty. Fix: for a block that carries a `[N]`
bracket marker, only split where a real `[N]` marker begins — an internal sentence period
is never a numeric-reference boundary. (Bare-numbered Vancouver run-ons with no brackets
still split on the author pattern, unchanged.) Net: Kermack [22] year `""` → `1927`.

+5 regression tests against real ieee_access_2 extraction text. Full suite 484 green.
Sonnet re-audit of ieee_access_2 returned PASS (0 citelink defects remain); the residual
sub-1.0 scores are filed gold defects (book-ref `title_start` = publisher; 4 wrong years)
and upstream docpluck losses (3 refs absent from the extracted text), not citelink.

## 0.7.47

Harvard reference orphan-split at a title phrase, surfaced by the R-0177 Sonnet
spot-check audit of bjps_1 (regression testing 2026-06-26).

**A Harvard title whose leading words read as "Surname, Firstname" was mistaken
for a new reference start (bjps_1 Baccini/Sattler + Foster/Frieden).** The
APA-oriented step-1c inline splitter validated "Austerity, Economic Vulnerability,
and Populism;" / "Compensation, Austerity, and Populism;" (the entries' TITLES) as
"Surname, Firstname" openers — a year sat later in the entry (the SSRN URL) and
satisfied the "year within 300 chars" guard — so it FALSE-split each single
reference at its title, orphaning "Baccini (2021)" / "Foster (2019)" with an empty
title plus a phantom author-less "Austerity ()" / "Compensation (2019)". Fix: for
Harvard-family styles, require a parenthetical "(year)" near the candidate start
(the Harvard author→year shape) — a title phrase lacks it, every real Harvard
opener has it.

Net (bjps_1): refs F1 0.927 → 0.945 (2 phantom orphan refs removed, N 111→109).
+5 regression tests (real docpluck-v2.4.98 text). Zero corpus regression (479
tests green). Remaining bjps title-drift is two gold transcription errors (SSRN
abstract number, GLO publisher word order — filed to article-finder, not citelink).

## 0.7.46

URL-as-title on an organizational website reference, surfaced by the R-0177 Sonnet
spot-check audit of nat_comms_2 (regression testing 2026-06-26).

**A website reference's URL was parsed into the `title` field (nat_comms_2 #47).**
"ISARIC4C Comprehensive Clinical Characterisation Collaboration Website.
https://isaric4c.net." has no separate work title, so the title extractor latched
the URL ("https://isaric4c") into `title` — title-drift against the gold (whose
title is the org-name "…Website." text before the URL). Fix: a `repairUrlOnlyTitle`
post-parse pass detects a URL/DOI-only title and reconstructs it from the raw
reference text up to the URL (dropping a leading list number), leaving the URL in
`ref.url`. No-op unless the title is URL-only.

Net (nat_comms_2): refs F1 0.966 → 0.983 (1 title-drift cleared). +5 regression
tests (real docpluck-v2.4.98 text). Zero corpus regression (474 tests green).

## 0.7.45

Organizational-author reference defects surfaced by the R-0177 second-model audit
of xiao_2021_crsp (regression testing 2026-06-26) — hidden behind a 0.980 refs
F1 the gate read as clean. Two org entries were concatenated mid-line onto the
PREVIOUS reference (docpluck academic flows them after the prior entry's
publisher/DOI with only a space):

**Org name with a non-whitelisted head word dropped its head ("Open Science
Collaboration" → "Science Collaboration").** The `organizationAuthor` extractor only
recognized orgs STARTING with a fixed institutional word (World/American/Royal/…),
so "Open Science Collaboration. (2015)." keyed the author on the tail and dropped
"Open" (and the concat splitter produced a spurious "Science Collaboration" entry
because the multi-word org yields a nested opener at every internal suffix word —
both pointing at the same "(year)"). Fix: (a) a suffix-keyword branch in
`organizationAuthor` captures an arbitrary capitalized leading run ending in an
org-suffix word (Collaboration/Research/Consortium/…); (b) the concat splitter
rejects a nested opener that opens the SAME "(year)" as the previous boundary, so
only the leftmost full-name opener splits.

**Org name ending in a parenthetical acronym was swallowed whole ("Collaborative
Open-science REsearch (CORE). (2020)").** The name ends in "(CORE)." rather than a
suffix word, so the splitter's suffix-anchored opener missed it and the entry was
lost into the previous Cohen (1988) reference — 73 refs vs 74 gold. Fix: a
parenthetical-acronym org opener ("<Capitalized run> (ACRONYM). (year)"), whose
leading run does not cross a ". " sentence boundary so it starts at the org head
word, not the previous reference's publisher.

Net (xiao_2021_crsp): refs F1 0.980 → 1.000 (CORE recovered, "Open" kept), matching
accuracy 0.969 → 0.988 (openscie|2015 wrong-target cleared). +5 regression tests
(real docpluck-v2.4.98 extraction text). Zero corpus regression (469 tests green).

## 0.7.44

Two more reference-parsing defects surfaced by the R-0177 second-model audits of
ieee_access_2 and chan_feldman (regression testing 2026-06-25) — both hidden
behind high F1 (0.986 / 0.983) the gate read as clean.

**PMC running-header parsed as a fabricated reference (ieee_access_2).** PMC-hosted
PDFs stamp "<Journal>. Author manuscript; available in PMC <date>." on every page;
docpluck preserves it. The parser took "<Journal>" as an org author and the PMC
year as the year, emitting a reference that does not exist — ieee_access_2 parsed
37 references vs the gold's 36 (the extra: "IEEE Access. Author manuscript;
available in PMC 2026 February 25."). Fix: reject any candidate matching the PMC
boilerplate signature ("author manuscript … available in PMC"), alongside the
existing author-bio rejection.

**Concatenated ORG reference with no period after the year was mis-split
(chan_feldman).** "…Improving experimental design and statistical analysis. Open
Science Collaboration. (2015) Estimating the reproducibility…" — the OSC entry,
glued onto an Olkin book chapter with no period after "(2015)" (docpluck dropped
it), did not fire the concat opener (which required the year-paren to be followed
by "." / ","), so the splitter split at the Olkin chapter's editor and keyed the
second entry's author as "In J. C. Stanley (Ed.)" — Open Science Collaboration was
lost. Fix: the narrow ORG / acronym-org concat openers may also open when the
year-paren is followed by a space + capital; the high-frequency personal opener
keeps the strict "." / "," closer.

- **ieee_access_2: references F1 0.986 → 1.000** (PMC phantom removed).
  **chan_feldman: references F1 0.983 → 0.995, matching 0.973 → 0.980** (OSC
  recovered and its citation now matches). Zero regression across the full 13-paper
  corpus. +5 regression tests (`tests/pmcManuscriptHeaderRejection.test.ts`,
  `tests/apaOrgConcatNoPeriodAfterYear.test.ts`).

## 0.7.43

Concatenated acronym-colon ORG reference not split, surfaced by the R-0177 Sonnet
RE-audit of chen (regression testing 2026-06-25) after the v0.7.41/42 fixes.
chen: "Sowden, W. (2018). … 1(4), 443-490. KNAW: Royal Dutch Academy of Arts and
Sciences. (2018). Replication studies: …" parsed as ONE reference (Sowden) —
the KNAW 2018 entry was swallowed. `splitConcatenatedApaReferences` recognized
personal-author openers and "…Team/Society/Collaboration" org openers, but not an
acronym-colon org author ("KNAW: <Org Name>."), whose spelled-out name does not
end in an org-suffix word.

Fix: add an `acronymOrgAuthor` opener alternative ("[A-Z]{2,}: <CapName>.") to the
splitter, mirroring how `parseAPAReference`'s acronymOrg branch already keys such
an author on the acronym. The boundary's existing endsClean / URL guards decide
whether to split, so clean references are unaffected.

- **chen: references F1 → 1.000** (KNAW 2018 recovered as its own entry). Zero
  regression across the full 13-paper corpus (every other paper byte-identical).
  +2 regression tests (`tests/apaAcronymOrgConcatSplit.test.ts`).

## 0.7.42

In-text detection miss surfaced by the R-0177 second-model audit of chen
(regression testing 2026-06-25). A "(also) see <prose> in <Citation>" lead-in
on a member of a ";"-bundle defeated detection: chen
"(Fischhoff, 2007, p. 11; also see interview in Klein, Hegarty, & Fischhoff,
2017)" detected only Fischhoff 2007. The bundle splitter splits on ";" and the
2nd fragment began "also see interview in Klein…"; the existing signal-prefix
strip handled "see (also)" but not the "interview in" tail, so the $-anchored
fragment matchers never reached "Klein" and the 3-author citation was an
INTEXT-DETECTION-MISS (and a downstream matching miss).

Fix: add a "(also )?see <short prose ≤30ch> in" alternative to BOTH the
module-level `SIGNAL_PREFIX` and the independent bundle-fragment strip inside the
`multipleCitations` loop (the two copies must stay in sync). Bounded to keep the
false-positive surface small.

- **chen: in-text F1 0.981 → 0.983** (Klein, Hegarty, & Fischhoff 2017 recovered).
  Zero regression across the full 13-paper corpus (every other paper
  byte-identical). +3 regression tests (`tests/bundleSeeProseInLeadIn.test.ts`).

## 0.7.41

Two APA reference-parsing defects surfaced by the R-0177 second-model audit of
chen (regression testing 2026-06-25) — the F1 gate scored chen PASS (refs.f1
0.966) while these sat in the `field_mismatches` / `wrong_target` diagnostic
arrays unread. Both are general, structural fixes; neither is keyed on a paper.

**Title truncated to a lone first word.** The title terminator anchors on the
first "period + space", so a title that legitimately begins with a one-word
fragment ending in a period — a product/site name with an internal period
("TurkPrime. Com: …", "Prolific. Ac--…"), an editorial prefix ("Retraction.
Effects of…"), or an odd leading clause ("Psychology. Estimating the
reproducibility…") — was cut to just "TurkPrime." / "Psychology." / "Retraction.".
Fix: when the first sentence is a single word ending in a period, re-anchor to the
NEXT sentence period, but ONLY when the continuation is genuine title prose (≥3
lowercase words) — so a real one-word title followed by a journal or a
Place: Publisher ("Leadership. New York: Harper & Row.", "Forgiveness. Annual
Review…") is left intact and the source/publisher is never absorbed into the
title. Mirrors the existing roman-numeral / "Pt./Vol." prefix guard.

**Dutch contracted particle "van't" dropped from the surname.** "van't Veer, A. E.,
& Giner-Sorolla, R. (2016)." keyed first_author = "Veer" — the surname-extraction
particle alternation matched only "[Vv]an" then required whitespace, which the
apostrophe broke. Both in-text "(van't Veer & Giner-Sorolla, 2016)" citations then
matched the WRONG reference. Fix: admit `[Vv]an(?:'[ts])?` and a bare "'t"/"'s" in
the particle alternation + NAME_PARTICLES, so "van't" / "van's" / "'t Hart" are
kept with the surname. Plain particles ("van Raan", "von …") are unaffected.

- **chen: references F1 0.966 → 0.995, matching 0.942 → 0.950** (both van't Veer
  citations now resolve correctly). Zero regression across the full 13-paper
  corpus (every other paper byte-identical). +7 regression tests
  (`tests/apaSingleWordTitleSentenceExtend.test.ts`,
  `tests/dutchContractedParticleVant.test.ts`).

## 0.7.40

APA-7 ellipsis author list defeated the concatenated-reference splitter
(regression testing 2026-06-25, chen — TC-6). APA 7 truncates a 21+ author
reference as "first 19, …, final author": "Munafò, M. R., Nosek, B. A., …,
Ioannidis, J. P. (2017).". The concatenation splitter's `personalList` was a
comma-joined run of "Surname, Initials" with no ellipsis connector, so it stopped
at the "…", the opener never reached "(2017)", and the entry was swallowed into
the previous reference (chen: Munafò 2017 lost into Müller 2007, so a
"(Munafò et al., 2017)" citation had no reference to match).

Fix: allow the "…" glyph (optionally comma-flanked) as an author-list connector
before the final author. Matched as the U+2026 glyph only — docpluck emits the
real glyph for APA-7 truncation (verified across the corpus); a literal "..."
three-dot form is ambiguous with sentence punctuation and would over-split.

- **chen: references F1 0.961 → 0.966.** Zero regression on all 11 other corpus
  papers (every APA-heavy paper that relies on the splitter is byte-identical).
  +3 regression tests (`tests/apaEllipsisAuthorListSplit.test.ts`).

## 0.7.39

et-al in-text citations failed to match an et-al REFERENCE (regression testing
2026-06-25, bjps_1 — TC-5). Harvard / Vancouver / AOM reference lists frequently
abbreviate a 3+ author entry as "Sides J et al. (2019)", so `parseReferences`
reports authorCount=1 for it. The et-al matcher required
`reference.authorCount >= 3` and otherwise returned a 0.2 author score; combined
with an exact year that landed at confidence 0.396 — BELOW the 0.4 suggested-match
threshold — so a CORRECT match ("Sides et al. 2019" → "Sides J et al. (2019)")
was dropped as no_match. On bjps_1, 49 of 102 citations were rejected this way.

Fix: a reference whose raw text contains "et al." is itself a truncated 3+ author
list (never abbreviated for 1-2 authors), so the <3 penalty must not apply to it.
Keyed on "et al." in the reference raw — a genuine solo-author reference (no "et
al.") still correctly rejects an et-al citation, so no false matches are added.

- **bjps_1: matching 0.622 → 0.945.** Zero regression on all 11 other corpus
  papers (no false matches introduced anywhere). +2 regression tests
  (`tests/etAlReferenceMatching.test.ts`), incl. a solo-author no-over-match guard.

## 0.7.38

AOM / Chicago **colon page-locator** dropped the first citation of a
multi-citation parenthetical (regression testing 2026-06-25, amp_1 — TC-4).
AOM and Chicago note-style write a page locator after the year as ": page"
("Bedeian, Van Fleet & Hyman, 2009a: 211"), not the APA ", p. page". The
multi-citation bundle handler splits on ";" then runs $-anchored fragment
matchers that expect the year at the END of the fragment; the existing strip
removed only the APA ", p. 211" form, so the colon-form "2009a: 211" suffix
survived and the FIRST citation was dropped:

- "(Bedeian, Van Fleet & Hyman, 2009a: 211; Honig et al. 2014)" detected only
  Honig 2014, losing Bedeian 2009a.

Fix: strip a trailing colon page locator ("year: page" / "year: 88-90") from a
bundle fragment, guarded to fire only when a 4-digit year (optional letter
suffix) immediately precedes the colon — so "ACRONYM: Name" / "Author: Title"
openers are untouched.

- **amp_1: matching 0.900 → 0.909, in-text F1 0.921 → 0.926.** Zero regression on
  all 11 other corpus papers. +5 regression tests
  (`tests/aomColonPageLocatorBundle.test.ts`), incl. an institutional
  "KNAW: …, 2018" no-false-collapse guard.

## 0.7.37

AOM (Academy of Management) bare-year run-on references swallowed concatenated
entries (regression testing 2026-06-25, amp_1 — TC-1 / TC-2). AOM writes the
author list with a comma + period-initials exactly like APA ("Egghe, L. 2006.")
but the year is a **bare** "2006." — never the parenthesized "(2006)." that BOTH
the APA and Harvard concatenation splitters require. So when docpluck flows two
AOM entries onto one line ("Egghe, L. 2006. … 131-152. Elsevier. 2016. CiteScore
… Elsevier. 2021. …"), neither splitter fired and the 2nd+ entries were swallowed
into the first:

- amp_1 → the two `Elsevier. 2016/2021.` org-authored references (TC-1) and the
  `van Raan, A. F. 2006.` particle-surname reference (TC-2) were lost.

Fix: `splitConcatenatedAomReferences`, an **AOM-only** bare-year sibling of the
APA/Harvard splitters, with the identical boundary guards (only split where the
previous reference ends clean `.`/`)`/digit or in a trailing URL, never inside an
author list) plus a particle-orphan guard so a split after a URL-terminated entry
keeps `van Raan` intact (it was being mis-keyed to `Raan`). Blast radius is zero
on every other style — the multi-entry-per-line pattern occurs only in AOM
fixtures (measured across the full Scimeto corpus).

- **amp_1: references F1 0.906 → 0.926, matching 0.873 → 0.900.** Zero regression
  on all 12 other corpus papers (non-AOM byte-identical). +5 regression tests on
  real amp_1 text (`tests/aomConcatenatedReferences.test.ts`).

## 0.7.36

Author-bio lines parsed as fabricated references (regression testing cycle 6, AOM
journals, 2026-06-21). Journals print an "About the authors" block after the reference
list; when a bio line carries a year, `parseReferences` harvested the author name + the
stray year and emitted a reference that does not exist — an academic-integrity defect.
citelink already stripped bios in `extractReferenceSection` end-patterns, but only in the
INITIALS form (`"Herman A. (email) is…"`); the FULL-surname form slipped through:

- annals_2 → `"Herman Aguinis (haguinis@gwu.edu) is the Avram Tucker Distinguished
  Scholar…"` (parsed as ref #102); amp_1 → `"Jose R. Beltran (https://…) is an assistant
  professor…"` (ref #79).
- `referenceParser.ts`: new `looksLikeAuthorBio()` rejects any parsed reference whose raw
  reads as a bio — keyed on the structural signature (a contact paren `(@/URL)` + a
  biographical verb, or `"<Name> is a/an/the <role>"` with no comma after the surname),
  never on paper identity. Wired into the primary AND fallback validation filters.
- Effect: annals_2 102→101 refs, amp_1 79→78 (exactly the 2 bios removed); a whole-corpus
  before/after diff over 14 fixtures shows all 12 other papers byte-identical (zero
  false-positive surface).
- Regression test `tests/authorBioReferenceRejection.test.ts` (real annals_2/amp_1 bio
  text, email + URL forms; fail-before/pass-after; a "role word in a title" negative
  control asserts no over-rejection).

## 0.7.35

Numeric parenthetical-`(N)` enumeration false-positives (regression testing cycle 5,
sci_rep_3 `10.1038/s41598-023-50401-z`, 2026-06-20). The parenthetical-numeric branch
(active when a paper has <3 bracket citations) treated body **list enumerations** as
in-text citations — a Nature/superscript paper's inclusion/exclusion-criteria items
`"…as follows: (1) survival … ; (2) unknown race … ; (4) unknown site …"` were emitted
as 7 spurious citations (in-text F1 0.885).

- `detectNumericCitations`: skip a parenthetical `(N)` whose immediately-preceding
  non-space char is a list-introducer (`:` or `;`) AND which is followed by a lowercase
  clause. A real numeric citation is never introduced by `:`/`;` + a lowercase word.
  Keyed on the structural enumeration signature, not on any paper.
- Effect: sci_rep_3 in-text F1 0.885 → 0.948 (7 spurious → 0); no change on the other
  numeric corpus papers (nat_comms_2, plos_med_1, ieee_access_2 byte-identical).
- Regression test `tests/numericEnumerationFpGuard.test.ts` (real sci_rep_3 enumeration
  text; positive controls assert no over-skip of genuine parenthetical citations).

## 0.7.34

APA bundle member with a multi-word `for <prose> see` lead-in (regression testing
APA-ORG-AUTHOR cycle 6, xiao_2021, 2026-06-17). The signal-prefix strip handled only
the narrow `for [a] review(s) see` form, so a bundle whose first member was prefixed
by arbitrary review/criticism prose — `(for criticisms of the challenge, see Huber et
al., 2014; …)`, `(for recent reviews, see Gaudeul & Crosetto, 2019; …)` — dropped the
first cited work (Huber / Gaudeul).

- Generalized the `for <prose> see` lead-in in both `SIGNAL_PREFIX` (standalone
  patterns) and the `;`-bundle fragment strip to `for [^,;()]{0,40}? ,? see` — bounded
  to 40 non-comma/semicolon/paren chars so the false-positive surface stays small. A
  trailing `for <prose>` after an already-detected citation is untouched.
- Verified against a freshly-regenerated xiao_2021 gold (article-finder, intext 110→163,
  reference-list and year errors corrected): xiao intext.f1 0.958→0.964, Huber/Gaudeul
  lead-in cites recovered. Zero regression on the 8 other reference papers; tay_2020 stays
  at a perfect 1.000. New real-text tests in `apaBundleTrailingProse.test.ts`.

## 0.7.33

APA `;`-bundle member with a trailing prose note (regression testing
APA-ORG-AUTHOR cycle 5, xiao_2021, 2026-06-17). The semicolon-bundle splitter owns
`;`-delimited parentheticals and its per-fragment matchers are `$`-anchored right after
the year, so a bundle whose LAST member trails into prose —
`(...; Król & Król, 2019 for attempts to explain the replication failures)` — failed
every fragment matcher and the citation was dropped (the prose-bundled fallback pass
skips `;`-bundles, so it could not recover it either).

- Strip a trailing prose note that follows the year on a bundle fragment, but ONLY when
  the year is followed by whitespace + a LOWERCASE word — a real following citation starts
  with an uppercase surname (same heuristic as the existing leading `and`/`in` strip), and
  a year suffix (`2020a`) has no space so it is untouched.
- xiao_2021 `krol|2019` recovered (intext.f1 0.9496 → 0.9527). Zero regression on all 8
  other reference papers (clean-rebuild detection-set baseline diff byte-identical). New
  real-text tests in `apaBundleTrailingProse.test.ts`.

## 0.7.32

APA organizational / multi-word in-text author detection (regression testing
APA-ORG-AUTHOR cycle 4, tay_2020 + xiao_2021, 2026-06-17). The APA citation detector
captured authors via `COMPOUND_SURNAME` (a single surname optionally extended by a
WHITELISTED particle), so a run of 2+ plain capitalized tokens fell through: standalone
`(R Core Team, 2019)` mis-keyed to `team`, `(Open Science Collaboration, 2015)` to
`collaboration`, and inside a `;`-bundle the org member was dropped entirely. A hyphenated
group-with-abbrev `(Collaborative Open-science REsearch [CORE], 2020)` was missed because
`groupWithAbbrev`'s name class excluded the hyphen.

- Added an `ORG_AUTHOR` fragment (2-6 whitespace-joined capitalized tokens, NO lowercase
  connective) consumed by a new standalone `orgMultiWordParenthetical` pattern and a
  bundle-fragment fallback, keyed on the FULL organization name. An `orgLeadAllowed`
  leading-token prose guard keeps `(See Smith, 2020)` and a lowercase-`and` two-author
  form from being swallowed.
- Widened `groupWithAbbrev`'s name class to admit hyphen / apostrophe / period, and added
  a `bracketAbbrevFrag` handler so a `Name [ABBR], year` org parses as a `;`-bundle member.
- tay_2020 intext.f1 0.957 → 0.989, matching 0.957 → 1.000 (`team` mis-key removed,
  `r core team` + `open science collaboration` recovered). The fix generalized: chan +1,
  xiao +4 real org detections, both f1 gains. Zero over-capture, zero regression on the 6
  other reference papers (clean-rebuild detection-set baseline diff byte-identical). New
  real-text tests in `apaOrgMultiWordAuthor.test.ts`.

## 0.7.31

Harvard in-text possessive narrative + capitalized lead-in (regression testing H2-D
cycle 3, bjps_1, 2026-06-15) — `According to Barr's (2009, 44)` was detected as NOTHING:
the surname infix matched ANY lowercase word, so `According to Barr's` was captured as one
span starting at the capitalized lead-in `According`, which `COMMON_WORDS` then dropped —
losing the real citation. (The same absorption mis-keyed `According to Smith and Jones
(2020)` onto `According to Smith` in `narrativeTwo`, which has no such guard.) And even in
isolation `Barr's (2009)` keyed on `barr's` (possessive kept), matching neither the gold
key `barr` nor the reference.

- Restricted the lowercase surname infix from `[a-z]+` to a nobiliary-particle WHITELIST
  (`LC_PARTICLE` = van/von/de/del/…), so a lead-in connector (`to`/`of`) is no longer a
  valid infix and the matcher re-anchors on the real surname.
- `createAuthor` strips a trailing possessive (`Barr's` / `Jones'`, straight or curly
  apostrophe) so the in-text surname keys on the bare name.
- bjps_1 intext.f1 0.870 → 0.874, matching.accuracy 0.703 → 0.711; `barr|2009` recovered,
  **unmatched_gold 1 → 0** (every in-text citation the gold contains is now detected and
  matched). Zero new extra_pred. Zero regression on the 6 APA/numeric reference papers
  (clean-rebuild detection-set baseline diff byte-identical). 4 new real-text tests in
  `tests/harvardPossessiveNarrative.test.ts`; full suite 411 passed. npm republish +
  monorepo repin are a separate user-gated Tier-3 step.

## 0.7.30

Harvard in-text surname left-boundary under-capture (regression testing H2 cycle 2,
bjps_1, 2026-06-15) — the shared surname sub-pattern only spanned a multi-token surname
joined by a *lowercase* particle (`Smith van Berg`), so three real surname shapes fell
through to the LAST token and keyed the citation on the wrong author (matching neither the
gold nor its reference): a capitalized particle (`El Soufi`, `Van Staalduinen`), a bare
double surname (`Santos Silva`), and a hyphen-cap compound (`Rhodes-Purdy`).

- Factored the matchers onto shared, composed regex fragments (`CORE` / `CAP_PARTICLE` /
  `SURNAME` / `NAME_RUN` / `SEP` / `YEAR` / `PAGE`) built with `new RegExp` (DRY — the
  surname fragment previously repeated ~11×). `CORE` adds a hyphen-cap compound group
  (`Rhodes-Purdy`); `SURNAME` admits an optional *whitelisted* capitalized particle
  (`El`/`Van`/`Santos`/`De`…) so a leading capitalized sentence word is NOT absorbed
  (`As Smith and Jones` keeps first author `Smith`, not `As Smith`).
- `SEP` restricts inter-token whitespace to a single line break, so a multi-token surname
  no longer crosses a blank line. This anchors the span at the flattened-table boundary and
  resolves the H2-C **table-heading over-capture** as a coupled side-effect: column
  headings (`Import exposure` / `Regression discontinuity` / `Survey experiment`) stacked a
  blank line above a citation no longer glue onto it.
- `NAME_RUN` joins author runs on `and`/`&` only, so the single-author matcher swallows a
  two-/three-author span and position-dedupes the contained second surname (no spurious
  `Silva` single beside `Barros and Santos Silva`).
- bjps_1 intext.f1 0.838 → 0.870, matching.accuracy 0.672 → 0.703; 4 recovered
  (`El Soufi`/`Barros`/`Rhodes-Purdy`/`Kurer`), unmatched_gold 5 → 1 (only the H2-D
  possessive `Barr's` remains), all table-heading glues gone, extra_pred 38 → 36. Zero
  regression on the 6 APA/numeric reference papers (full clean-rebuild detection-set baseline
  diff byte-identical). 6 new real-text tests in `tests/harvardSurnameLeftBoundary.test.ts`;
  full suite 407 passed / 0 failed. The npm republish + monorepo repin are a separate
  user-gated Tier-3 step.

## 0.7.29

Harvard in-text page-locator detection (regression testing H2 cycle 1, bjps_1,
2026-06-15) — every Harvard parenthetical + narrative pattern anchored the year as
`(\d{4})\)` (closing paren immediately after the year), and the one page-aware pattern
(`singleWithPage`) required a `p.`/`pp.` prefix AND was single-author only. So any Harvard
citation carrying a *bare* page locator was missed entirely (DETECTION): `(Hacker et al.
2014, S5)`, `(Western et al. 2012, 342)`, `(Stanley and Doucouliagos 2012, 43-5)`,
`Mughan and Lacy (2002, 513)`, `Berman (2021, 75-6)`.

- Added an optional, non-capturing trailing-page-locator fragment
  (`, [p.|pp.] [S]NNN[-NN]`) to the parenthetical, narrative, and `;`-bundle matchers in
  `harvardCitationDetector.ts` (one structural signature, applied consistently).
- Added `according` to `COMMON_WORDS` to guard the narrative prefix-leak the page
  tolerance exposes (`According to Barr's (2009, 44)` mis-keying to `according`).
- bjps_1 intext.f1 0.774 → 0.838, matching.accuracy 0.594 → 0.672 (16 of 22 detection
  misses recovered; wrong_target 0). Zero regression on the 6 APA/numeric reference papers
  (full clean-rebuild detection-set baseline diff identical). 7 new real-text tests in
  `tests/harvardPageLocatorCitations.test.ts`; full suite 401 passed / 0 failed. The npm
  republish + monorepo repin are a separate user-gated Tier-3 step.

## 0.7.28

Cross-project lesson transfer **R-0001** (docpluck => citelink, 2026-06-15) — fold the full
Latin typographic ligature block U+FB00–U+FB06 (ﬀﬁﬂﬃﬄﬅﬆ) in the citation-matching gates
(NORMALIZATION). pdftotext preserves these presentation-form glyphs verbatim, so a reference
printed "conﬁdent" / "inﬂuence" failed to match its citation. `normalizeText`
(citationDetector.ts) and `normalizeName` (referenceParser.ts) used NFD, which does NOT
decompose these compatibility ligatures; an NFKC pass would yield "ſt" (non-ASCII LONG S) for
U+FB05, so an explicit ASCII map is used instead.

- New shared `decomposeLigatures()` helper (exported from `citationDetector.ts`) with an
  explicit ASCII map ported from docpluck's `normalize.py::decompose_ligatures`; used by BOTH
  matching gates (single-shared-helper design). Full suite 394 passed / 0 failed; 5 new tests
  in `tests/ligatureNormalization.test.ts`. Version bump + npm republish are a separate
  release step (not done in this change).

## 0.7.27

Regression testing **2026-06-12** — Harvard run-on reference-list support (REFERENCE-PARSING).
Onboarding the Harvard canary `bjps_1` (DOI 10.1017/S0007123424000024, "The Populist Backlash
Against Globalization") surfaced a complete failure to parse Harvard reference lists from the
production substrate: refs.f1 **0.051 → 0.972**, references parsed **9 → 109 of 109**, matching
0.023 → 0.594; **zero regression** on all six APA/numeric reference papers (the changes are gated to
Harvard-family author-year styles).

- **Concatenated-Harvard reference splitter (`splitConcatenatedHarvardReferences`).** docpluck's
  academic normalization flows the reference section of Harvard papers into ONE paragraph (it
  keeps per-entry newlines for APA but joins Harvard's tighter line spacing), so citelink received
  all 109 entries on one line. The APA splitter and the comma-anchored step-1c opener both require
  `Surname, A.` (comma + period initials), which Harvard's `Adler D and Ansell B (2020)` /
  `Algan Y et al. (2017)` never have — so the list collapsed into ~9 mega-references. The new
  splitter opens on a Harvard author list (`Surname Initials`, no comma/period, "and"/"&"-joined or
  "et al."-terminated) immediately followed by `(year)`, with the APA splitter's exact boundary
  guards (split only at a clean reference end or a trailing URL; never inside an author list, so a
  two-author `Amengay A and Stockemer D (2019)` is not split at its second author). Applied for
  `harvard`/`asa`/`chicago-ad`/`aom` styles only.
- **`et al.` author strip in `parseAuthorsFromSection`.** A truncated Harvard author form is written
  without a comma (`Algan Y et al.`), so the whole string collapsed into one bogus surname
  ("Algan Y et al.") that never matched the reference's real first author (25 of bjps_1's refs).
  A trailing `et al.` is now stripped before parsing, recovering the leading author. Also covers
  Vancouver `Smith JA, et al.` and APA `Smith, J., et al.`.
- **Run-on Harvard short-circuit (`splitIntoReferences`).** The generic author-year / inline
  splitters built for newline-separated lists FRAGMENT a run-on Harvard list at the `(year)`
  between author and title ("Caprettini B et al. (2021)" | "Redistribution, …Caselli M et al.
  (2020)…"), which then defeats the per-block splitter. When the section is Harvard-family AND
  clearly run-on (few newlines per `(year)` marker), the whole section is now split with the
  purpose-built Harvard splitter up front, bypassing the fragmenting pipeline. This recovered the
  last globbed pairs (refs.f1 0.912 → 0.972, 109/109 parsed).
- **Hyphenated initials (`parseAuthor`).** `Betz H-G`, `Jin Z-C` collapsed into the surname
  ("Betz H-G"); the no-comma initials matcher now admits an internal hyphen so the surname and
  initials separate correctly.
- **Multi-word second surname + non-letter title start (opener).** The splitter opener now admits
  a multi-word surname in a co-author (`Barros L and Santos Silva M (2019)`) and a title that
  begins with a digit/quote/hashtag (`#EleNão: …`), both of which previously aborted the boundary
  match and globbed the entry.

Residual (filed to the regression-testing TRIAGE, refs.f1 0.972 floor): a single idiosyncratic
glob (Whelan/Maître), a dataset self-citation year-format ("Replication Data for: …"), and two
grey-literature title-bleeds past `;` ("…Populism; Unpublished Manuscript"). In-text Harvard
detection/matching (intext.f1 0.774, match 0.594) is a separate subsystem for a future cycle.

Test: `tests/harvardRunOnReferences.test.ts` (9 cases on the real bjps_1 run-on extraction).
citelink 389 tests pass.

## 0.7.26

Regression testing **2026-06-10 (cycle 1)** — REFERENCE-PARSING over-split class on
numbered (IEEE/Vancouver) reference lists. Two distinct triggers false-split a single
numbered reference into two, spawning a phantom author-less reference and shifting every
later numeric index (so numeric citations resolved to the wrong reference). Surfaced on
`ieee_access_2`: refs.f1 0.907→0.986, matching 0.906→0.981, matching.wrong_target 4→0;
zero regression on the other five reference papers.

- **Month+date inside a venue must not trigger an inline split.** Step 1c's inline
  splitter read the conference name "…Int. Conf. Netw., Sens. Control, Apr. 2015…"
  (ref [5]) as a new "Surname=Control, Firstname=Apr … year=2015" reference start,
  splitting Wang's reference in two and losing its year. Pass-2 validation now rejects a
  candidate whose word after the comma is a month (full or abbreviated) followed by a
  digit — a publication date, never a real "Surname, Firstname" start. "Maybury, June A."
  (a first name that is a month, followed by an initial not a digit) still splits.
- **Bare volume number in a bracket-numbered list must not split an entry.** Step 1's
  numberedSplitPattern split book ref [17] "…The Petri Net Approach, vol.\n16. Cham,
  Switzerland: Springer, 2010." at the line-wrapped volume "16. Cham", spawning a phantom
  "Cham…Springer" reference with a DUPLICATE listNumber=16. When bracket markers clearly
  dominate the section (≥3 and ≥ bare markers), the list now splits ONLY on "[N]" markers.
  Bare-numbered lists (plos_med_1: 4 brackets vs 33 bare markers) keep the full splitter.

Tests: `numberedRefMonthDateSplit.test.ts`, `numberedRefBracketVolumeSplit.test.ts`.
citelink 375 tests pass.

## 0.7.25

Regression testing **focused sub-cycle 2026-06-08d (cycle 1)** — in-text DETECTION
miss class "D3/D6": a single parenthetical that bundles 2+ citations separated by
**prose** rather than a semicolon, or carries a trailing prose note.

- **Prose-bundled parenthetical detection.** `(Hong & Reed, 2021, reanalysis with RoBMA
  in Bartoš, Maier, Wagenmakers, et al., 2022)` detected NEITHER citation: the
  semicolon-bundle splitter never fires (no `;`), and the `(...)`-anchored
  single/two-author/et-al/mixed-list patterns all fail because non-citation prose sits
  between the year and the closing `)`. A new pass scans the interior of each
  `;`-free parenthetical for `<Surname-list>[ et al.], YYYY` groups and emits each at its
  true position. It is **overlap-aware** — a candidate overlapping a citation an earlier
  pattern already detected is dropped, so cleanly-handled parens (`(Smith, 2020)`,
  `(Thaler, 1985, 1999)`) are never re-emitted (no occurrence-count inflation). No `i`
  flag — the `[A-ZÀ-Ÿ]` surname anchor must hold so lowercase prose
  ("reanalysis with robma in") can't masquerade as an author; the sentence-connector /
  month / common-word guards drop the residual false positives.
- **Oxford-comma + ampersand author lists key on the FIRST author.** The interior author
  list handles the `, & Surname` / `, and Surname` form, so `(…, see Fritz, Morris, &
  Richler, 2012)` and `(e.g., Harley, Carlsen, & Loftus, 2004)` key on Fritz / Harley —
  not the trailing Richler / Loftus (a wrong-first-author mis-keying).

Impact (full canary sweep): collabra_90203 matching 0.979→**0.993**, in-text F1
0.976→**0.983** (Hong 2021 + Bartoš 2022 recovered); chen_2021_jesp matching
0.961→**0.980** (Fritz 2012, Harley 2004, Ofir 1997, Fay 2018, Cohen 1988 recovered);
chan_feldman_2025_cogemo matching 0.957→**0.978** (Batson 1982, McCullough 1998
recovered). 9 real gold citations recovered across 3 papers; 4 newly-surfaced detections
(Fischhoff 1975, Slovic & Fischhoff 1977, Dietvorst & Simonsohn 2019, Wade 1989) are real
in-text citations the AI gold undercounts (filed). Zero regressions on plos_med_1 /
ieee_access_2 / nat_comms_2; zero hallucinations. Tests in
`proseBundledParenthetical.test.ts` (9: the L94 case, no-inflation, 5 FP guards, 2
Oxford-comma first-author cases).

## 0.7.24

Regression testing **focused cycle 2026-06-08c (cycle 2)** — complex-parenthetical
in-text DETECTION misses (the "O2" class) on collabra_90203. Two bundle-fragment
robustness fixes:

- **Review / recency lead-in phrases inside parentheticals are now stripped.**
  `(most recently, in Mayiwar et al., 2023)` detected nothing and
  `(for reviews see Carter et al., 2019; …)` dropped its first item — the lead-ins
  "most recently, in" and "for reviews see" were not in the signal-prefix set (used by
  both the single-parenthetical patterns and the multi-citation bundle splitter). Added
  both (multi-word, anchored immediately before an "Author, year" inside parens → small
  FP surface). collabra in-text F1 0.966→0.973, matching 0.959→0.973.

- **A bundle fragment carrying a trailing page locator is no longer dropped.**
  The middle item of `(e.g., Jeffreys, 1939; M. D. Lee & Wagenmakers, 2013, p. 105;
  Wasserman, 2000)` was missed: the multi-citation fragment matchers are `$`-anchored
  right after the year, so a trailing ", p. 105" / ", pp. 12-15" failed them (the
  standalone single-paren patterns already tolerated a page suffix). Strip a trailing
  page locator from each bundle fragment before matching. collabra matching 0.973→0.979.
  Side effect (citelink becoming MORE correct): chen_2021_jesp now also detects a 2nd,
  real "(Fischhoff, 2007, p. 11; …)" citation that the AI gold counts only once — a gold
  undercount (filed), surfacing as a −0.002 in-text F1 against the undercounting gold.

Tests in `multiCitationSignalPrefix.test.ts` (5 new: Mayiwar lead-in, Carter "for
reviews see", Lee page-locator, pp.-range, + an FP guard that the lead-ins don't invent
citations from ordinary prose). No corpus paper's spurious-detection count rose except
the chen gold-undercount above; no metric regressed > ε.

## 0.7.23 (unreleased)

Regression testing **focused cycle 2026-06-08c** — URL-terminated reference
swallowed the next reference (REFERENCE-SEGMENTATION). Surfaced on collabra_90203 as
the root of "O1" (3 "Bartoš, F., Maier, M., … (2022)" refs + McKenzie 2018 missing).

- **A reference whose trailing field is a URL / DOI no longer swallows the following
  reference when they are concatenated without a clean separator.**
  `splitConcatenatedApaReferences` previously only split a concatenation when the
  PREVIOUS reference ended in `)` `.` or a digit (`(?<=[).\d])`). Modern APA entries
  end in a URL/DOI that docpluck extracts verbatim WITHOUT a trailing period (often
  with injected spaces: "package=RoBMA", ".../osf.io/75bqn", ".../osf.io/tkm pc",
  ".../OSF.IO/A2TGB"), so the character before the next reference is a LETTER and the
  boundary was missed — the next entry merged into the URL-ending one and only its
  first author/year/title survived. Now a split is also accepted when the reference
  being closed ENDS with a URL/DOI (anchored at the boundary, allowing docpluck's
  space-broken URL tokens), provided the whitespace is not inside an author list
  (`,` `&` / `and` / initial connector — which would orphan the real first author).
  The `endsClean` path is byte-for-byte the prior behavior, so clean references are
  unaffected. collabra_90203 references.key_only.f1 0.972→1.000 (every gold reference
  now detected), matching.accuracy 0.904→0.959; no other corpus paper changed
  (splitter isolated under a fixed gate). Test `urlTerminatedReferenceSplit.test.ts`
  (5 cases; fails-before/passes-after verified, incl. a guard that a long multi-author
  entry whose start can't be split off is not FRAGMENTED at an interior particle
  surname when an earlier reference carried a URL).

## 0.7.22 (unreleased)

Regression testing **session 2026-06-08** — APA reference title with a leading
part-number prefix truncated to the prefix (REFERENCE-PARSING). Surfaced on
chan_feldman_2025_cogemo (Pearson & Filon 1898).

- **A reference title beginning with a part-number / volume prefix that ends in a
  period — a roman numeral ("VII."), or "Pt. 1.", "No. 3.", "Vol. 2.", "Ch. 4." —
  is no longer truncated to just that prefix.** The title is extracted as "the
  first sentence after the year", anchored on the first period-then-space; a
  leading "VII." ends in exactly that, so the whole title collapsed to "VII."
  (Pearson 1898: "VII. Mathematical contributions to the theory of evolution…").
  When the candidate first sentence is only such a prefix, it is skipped and the
  terminator re-anchors on the next sentence period; slicing still starts at 0, so
  the prefix stays in the title and a rare false match only extends the title,
  never truncates it. chan_feldman_2025_cogemo refs.f1 0.916→0.927; no other
  corpus paper changed. Test `titlePartNumberPrefix.test.ts`
  (fails-before/passes-after + ordinary-title no-regression guard).

## 0.7.21 (unreleased)

Regression testing **session 2026-06-08** — plain-digit superscript recovery
fabricated citations from math variables in bracket-paradigm papers
(INTEXT-DETECTION false positive). Surfaced on ieee_access_2 + plos_med_1.

- **The plain-digit "superscript" recovery in `detectNumericCitations` no longer
  fires in bracket-paradigm papers (IEEE / Vancouver).** That branch un-flattens
  Nature/AMA superscript citations that PDF extraction glued onto the preceding
  word ("integrity1" = integrity¹); it ran unconditionally, so in a bracket paper
  (citations written "[n]") it read a digit glued to a word as a citation — the
  IEEE Access ODE-modelling paper's math variables "beta1"/"beta2" became
  citations "a1"/"a2" (10 fabricated in-text citations), and plos_med_1 produced
  "s1"/"i2". An academic-integrity tool must never invent a citation from a
  variable. The branch is now gated on bracket scarcity (suppressed when ≥3 "[n]"
  citations are present), mirroring the parenthetical-numeric and standalone-number
  branches that already self-suppress the same way. Superscript-paradigm papers
  (nat_comms_2: 0 brackets, 581 glued superscripts) are untouched. ieee_access_2
  in-text F1 0.904→0.990, plos_med_1 0.841→**1.000**; no other corpus paper
  changed. Test `plainDigitSuppressedInBracketParadigm.test.ts`
  (fails-before/passes-after + superscript-paradigm no-regression guard).

## 0.7.20 (unreleased)

Regression testing **session 2026-06-07e** — two-word compound surname
(REFERENCE-PARSING). Surfaced on nat_comms_2 (O3).

- **A two-word compound surname in "Surname, Initials" form ("Ross Russell, A. L.")
  no longer parses as just the last word ("Russell").** The `parseAuthorsFromSection`
  surname-continuation group only accepted a lowercase particle ("van der Berg"),
  so the capitalized 2nd word was dropped and the regex re-anchored at "Russell".
  Added an alternative for one capitalized 2nd surname word, kept safe by the
  required trailing ", Initials" and by the 2nd word needing lowercase letters
  (so an initial like "A" in "Smith A," is never eaten). nat_comms_2 refs.f1
  0.872→0.889, matching 0.851→0.865; no other corpus paper changed. Test
  `compoundSurnameTwoWord.test.ts` (fails-before/passes-after + over-merge guards).

## 0.7.19 (unreleased)

Regression testing **session 2026-06-07e** — Vancouver journal-abbreviation
false split (REFERENCE-PARSING). Surfaced on plos_med_1 (O1-residual).

- **A Vancouver reference whose title is followed by a multi-word journal
  abbreviation beginning "<Word> J <Word>…" ("Eur J Obstet Gynecol Reprod Biol",
  "Int J Gynaecol Obstet" — J = "Journal") is no longer false-split at the
  title→journal period.** Step-1c inline splitting validated the journal fragment
  as a new reference because its `refStartPattern` Vancouver alternative accepted
  "Surname Initials" followed by a BARE SPACE, so "Eur J Obstet…" matched
  "Surname=Eur, initial=J". The yearless author+title half was then dropped,
  leaving the journal as an author-less reference (Cornelissen #9, Munro #25 had
  empty authors). The initials must now be followed by a comma (next author) or
  period (end of authors), not a space. plos_med_1 refs.f1 0.848→0.909, matching
  0.919→**1.000**; no other corpus paper changed. Test
  `vancouverJournalAbbrevFalseSplit.test.ts` (fails-before/passes-after proven).

## 0.7.18 (unreleased)

Regression testing **session 2026-06-07e** — organizational-author reference
run-on split (REFERENCE-PARSING). Surfaced on collabra_90203 (O4).

- **An org author ending in an org-suffix word ("JASP Team. (2023).") concatenated
  onto the previous reference (after its DOI, no line break) is now split out.**
  `splitConcatenatedApaReferences` only recognised a "Surname, Initials. (year)"
  opener, so the JASP Team entry was swallowed into the Isager reference and the
  work had no entry. Added an org-author boundary alternative (a capitalized name
  ending in Team|Group|Collaboration|Consortium|Network|Initiative|Project|
  Foundation|Association|Society immediately before "(year)"), guarded by the
  existing `(?<=[).\d])` reference-end lookbehind. `isOrganizationName` also now
  recognises these suffixes (long ones by substring; "team"/"group" word-bounded
  so a surname containing them isn't misclassified). collabra refs.f1
  0.922→0.930; no other corpus paper changed. Test `orgSuffixAuthorRunOnSplit.test.ts`
  (fails-before/passes-after proven).

## 0.7.17 (unreleased)

Regression testing **session 2026-06-07e** — numeric-citation precision
(INTEXT-DETECTION false-positive). For an academic-integrity tool, fabricating a
citation is worse than missing one; this closes a fabrication path.

- **No longer fabricates a numeric citation from a digit inside a bare URL/domain
  token.** The plain-digit superscript detector matched "c4" inside
  "isaric4c.net" (nat_comms_2 methods) and emitted a bogus `[4]`. The pre-existing
  guard only caught `http://`-prefixed URLs; bare domains (`isaric4c.net`,
  `osf.io/dbn92`) now also suppress detection. Verified no over-skip: genuine
  glued superscripts on normal words (`severity43`, `(CSF)13`) still detected.
  nat_comms_2 intext.f1 0.919→0.925; no other corpus paper changed.
  Test `numericUrlDomainFpGuard.test.ts` (fails-before/passes-after proven).

NOTE: the remaining nat_comms_2 numeric misses (markers 28/30/41/46) are an
irreducible **extraction floor** — pdftotext flattens those superscripts to
baseline and relocates them away from their word (they survive only as
author-affiliation numbers). Per the triage boundary and the anti-hallucination
policy they are NOT recoverable in citelink without fabricating a marker; docpluck
confirmed won't-fix (no pdftotext flag; splitting would regress detection).

## 0.7.16 (unreleased)

Regression testing **session 2026-06-07c** — run-on reference splitting
(REFERENCE-PARSING class). Surfaced only against the docpluck-academic (pdftotext)
extraction substrate — the production input — after the iterate fixtures were
regenerated from raw-pymupdf to docpluck `--level academic`.

- **Multiple complete APA references concatenated on one line are now each parsed.**
  pdftotext joins reference entries (sometimes across a DOI with no trailing
  period, e.g. "…75.6.1586 McCullough, M. E., & Rachal, K. C. (1997)…"), so one
  line held Maio (2008) + McCullough (2013) + McCullough (1998) + McCullough (1997).
  splitIntoReferences' step-1c inline splitter skips blocks that are mostly
  newline-separated, so only the first entry parsed and the rest were swallowed.
  New `splitConcatenatedApaReferences` post-pass splits on the unambiguous APA
  opener (author list ending in a parenthetical year + '.'/',' preceded by a
  reference-end signal), guarded against mid-title false splits; the existing
  continuation-merge repairs any over-split.
- Impact (chan_feldman_2025_cogemo, the replication target McCullough et al. cited
  64× in-text): **matching accuracy 0.645 → 0.957**, references.f1 0.849 → 0.883.
  chen 0.484 → 0.536, collabra +0.014. No change on numeric-style papers (no-op).
- Test: `tests/runOnReferenceSplit.test.ts` (real chan extracted text, plus
  guard assertions for clean refs + mid-title author mentions).

## 0.7.15 (unreleased)

Regression testing **session 2026-06-07b, N1** — hyphenated compound split
across a line break with a numeric tail truncated a reference (HALLUCINATION /
CITATION-PARSING class).

- **"COVID-\n19", "SARS-CoV-\n2", "IL-\n6" fabricated a fragment + truncated the
  real entry.** "Xu … Long-term neurologic outcomes of COVID-\n19. Nat. Med. …
  (2022)." left the orphaned "19." on its own line; the numbered-reference
  splitter read it as reference #19, cut the Xu entry at "COVID-" (its year +
  journal lost), and fabricated a fragment. The fix rejoins the compound KEEPING
  the semantic hyphen ("COVID-19") — same family as the v0.7.10 digit-range split,
  but for letter-hyphen-digit. nat_comms_2 references F1 0.889 → 0.914; matching
  0.865 → 0.878; no corpus regression. Regression test:
  `tests/compoundHyphenLineSplit.test.ts`.

## 0.7.14 (unreleased)

Regression testing **session 2026-06-07b, cycle 5** — acronym-colon
organisation reference lost / mis-keyed (CITATION-PARSING class).

- **"KNAW: Royal Dutch Academy of Arts and Sciences. (2018). …" was merged into
  the previous reference** (the year is not adjacent to the acronym — it follows
  the spelled-out name — so the WHO-style "ACRONYM. (year)" new-ref opener missed
  it). splitIntoReferences now also opens a reference at "ACRONYM: Capitalized".
- **Once split, the author carried the whole spelled-out name** as its surname, so
  the reference key matched nothing. parseAPAReference now parses the author as the
  ACRONYM ("KNAW") — how the work is cited in-text ("(KNAW, 2018)") and how the key
  must read.

chen_2021_jesp references F1 0.955 → 0.960; matching 0.928 → 0.935 (the KNAW
citation now resolves); no corpus regression. Regression test:
`tests/acronymColonOrgReference.test.ts`.

## 0.7.13 (unreleased)

Regression testing **session 2026-06-07b, cycle 4** — superscript citation
list glued to a disease-name compound was never detected (INTEXT-DETECTION class).

- **"COVID-1914,27" (i.e. "COVID-19" + superscript "14,27") detected nothing.**
  The compound's own 2-digit number and the citation digits fuse into one run, so
  the plain-digit pattern (which needs a `[a-z.)"]` separator before the digits)
  never matched, and the preceding-digit guard would have rejected it anyway. New
  pattern: a 2+-member comma/range list glued to a `[A-Za-z]{3,}-\d\d` token is a
  citation (a real number is never written "1914,27"). Restricted to a 2-digit
  compound suffix so a 1-digit compound (IL-6) can't mis-split, and the mandatory
  list keeps a lone year-like suffix out.

nat_comms_2 in-text detection misses 12 → 6 (markers 14/21/22/27/40/41/52
recovered); intext F1 0.886 → 0.932; matching 0.784 → 0.865; zero precision
change on every numeric paper. The remaining 6 nat_comms misses are docpluck
text-extraction losses (superscripts 28/30/41/46 dropped during PDF extraction)
— filed, not a citelink defect. Regression test:
`tests/compoundSuperscriptCitation.test.ts`.

## 0.7.12 (unreleased)

Regression testing **session 2026-06-07b, cycle 3** — plain-digit
(PDF-superscript) citation detection discarded real citations (INTEXT-DETECTION
class).

- **PLAIN_DIGIT_FP_WORD was end-anchored only**, so it matched any word ENDING in
  a false-positive token: "follow-up26" → "up" matched "pp?" (page) and "online47"
  → matched "Line", dropping the superscripts. Now anchored at BOTH ends (^…$):
  the FP word must be the WHOLE preceding word. "page"/"pp"/"Table"/"Fig" still
  match exactly and are still skipped.
- **The consecutive-uppercase acronym guard ("BRCA1", "IMpower150") also killed a
  superscript that follows a parenthetical acronym** — "(CSF)13" — because "CSF"
  precedes the digit. Exempted when the digit immediately follows a closing paren
  (a citation signal, not a name-with-embedded-number).

nat_comms_2 in-text detection misses 15 → 12 (markers 13, 26, +1 recovered);
intext F1 0.861 → 0.886; **zero precision change on every numeric paper** (plos,
ieee, nat_comms extra_pred counts unchanged — the loosening added no false
positives). Regression test: `tests/plainDigitFpGuardAnchoring.test.ts`.

## 0.7.11 (unreleased)

Regression testing **session 2026-06-07b, cycle 2** — Nature numbered
reference parsed the JOURNAL name as the title (CITATION-PARSING class).

- **A Nature reference whose title begins with an acronym / hyphenated-caps token
  (COVID-19, SARS-CoV-2, IL-12, N-methyl-…, GM-CSF) or a ligature word
  (inﬂammatory) emitted the journal name as the title.** `parseNatureReference`
  located the author/title boundary by scanning for ". " followed by a
  `[A-Z][a-z]{2,}` word; an acronym title-start is not such a word, so the scan
  skipped the real boundary and latched onto a later ". Journal" period —
  producing "Brain 144, 2696–2708 (2021)", "Brain Pathol", "Sci", "Proc", "Exp"
  as the parsed title for nat_comms_2 refs #11/16/22/33/34/45/57. The fix anchors
  the author list on the unambiguous "et al." marker (≈80% of Nature refs) and
  broadens the title-word class to accept acronym / hyphen-caps / ligature-leading
  titles. nat_comms_2 references F1 0.786 → 0.889 (against regenerated gold); no
  corpus regression. Surfaced only after the nat_comms_2 AI gold was regenerated
  — the prior gold's title_start had bled into the journal, so citelink's wrong
  parse and the wrong gold cancelled out (a blind-gate masking, the reason
  gold-first matters). Regression test: `tests/natureAcronymTitleStart.test.ts`.
- Residual (filed, not fixed here): 2 nat_comms refs differ only by a semantic
  hyphen lost to line-break dehyphenation ("cardio-respiratory" →
  "cardiorespiratory", "neutrophil-associated" → "neutrophilassociated"). The
  same document also splits "inde-pendent" → "independent" (hyphen correctly
  removed), so the two cannot be told apart without a dictionary. Filed as a
  text-normalization item; not a regression-prone heuristic.

## 0.7.10 (unreleased)

Regression testing **cycle 6** (this run) — numbered reference fabricated from
a line-split page range (HALLUCINATION class).

- **A page/year range split across a line break fabricated a reference.** On
  plos_med_1 (Vancouver) a reference ended "... 111:243–" with "248. https://..."
  on the next line; the numbered-reference splitter read "248." as a new
  reference number, fabricating reference #248 and mis-numbering the real next
  entry. `extractReferenceSection` now joins a digit range split across a line
  ("243–\n248" → "243–248"), mirroring the word-hyphenation join. Fabricated
  high-numbered references are gone (plos max listNumber 248 → 33); plos
  references F1 0.853 → 0.866; no corpus regression. For an academic-integrity
  tool a fabricated reference is the worst failure mode, so this matters beyond
  the metric. Regression test: `tests/numberedRefPageRangeSplit.test.ts`.

## 0.7.9 (unreleased)

Regression testing **cycle 4** (this run) — reference-section bleed.

- **Author-year citations were detected inside the reference list itself.** A
  replication/meta-analysis paper's reference entries cite their originals in the
  entry title (collabra_90203: "... extension of Kogut and Ritov (2005a) Study
  2 ..."), and `detectCitations` / `detectHarvardCitations` scanned the whole
  document, emitting those as spurious in-text citations. The numeric detector
  already filtered on `findReferenceSectionStart`; `analyze()` now applies the
  same boundary to the author-year paths (a no-op for numeric). collabra
  extra_pred 6 → 4 (intext F1 0.952 → 0.959), chan 9 → 5 (0.932 → 0.946); no
  recall loss; chen unaffected (its extra_pred are gold under-counts, not bleed).
  Regression test: `tests/referenceSectionBleed.test.ts`.

## 0.7.8 (unreleased)

Regression testing **cycle 3** (this run) — Latin Extended-A surnames.

- **A surname with a Latin Extended-A character (U+0100–U+017F) was truncated,
  promoting the second author to first.** The multi-author reference
  `authorPattern` LastName body class was `[A-Za-zÀ-ÿ'-]+`, stopping at U+00FF,
  so "Bartoš, F., Maier, M., …" parsed first author = "Maier" (the "š" U+0161
  truncated "Bartoš", the broken entry was skipped). 3 mis-parsed references +
  cascading matching misses on collabra_90203. The numericCitationDetector
  narrative pattern had the same gap. Both now use `ā-ž`, matching the convention
  the rest of the codebase already followed. collabra references F1 0.869 →
  0.938, matching accuracy 0.897 → 0.945; ASCII unaffected; no corpus regression.
  Regression test: `tests/latinExtendedSurname.test.ts`.

## 0.7.7 (unreleased)

Regression testing **cycle 2** (this run) — reference section truncated by a
mid-entry running header.

- **An all-caps running page header that lands INSIDE a reference truncated the
  whole rest of the list.** On chan_feldman_2025_cogemo the header
  "COGNITION AND EMOTION" + page number "1247" was injected by extraction between
  "...forgiveness. Motivation" and the continuation "and Emotion, 30(3),
  189–197." `extractReferenceSection` matched the all-caps line, looked ahead a
  single content line (Hareli's orphaned lowercase continuation, which has no
  reference-start signature) and stopped — dropping all 50 references after
  Hareli (McCullough, Hendrickson, Strelan, Worthington, … Zwaan). citelink
  parsed 40/90 refs; matching accuracy was 0.33 because the in-text cites had no
  reference to resolve to. The header look-ahead now skips continuation
  fragments (lowercase / digit / DOI-suffix / bracket) and keeps scanning the
  window for the next genuine reference start, stopping only on capitalized
  post-references prose. chan refs parsed 40 → 90; references F1 0.446 → 0.711,
  matching accuracy 0.326 → 0.949. No regression on other corpus papers.
  Regression test: `tests/referenceSectionRunningHeaderSplit.test.ts`.

## 0.7.6 (unreleased)

Regression testing **cycle 26** — institutional acronym-colon author.

- **An institutional author written "ACRONYM: Full Name" was missed.** The group
  patterns covered "(WHO, 2020)", "(World Health Organization, 2020)", and
  "(Name [WHO], 2020)", but not the acronym-colon-name form
  ("KNAW: Royal Dutch Academy of Arts and Sciences, 2018"), which also appears as
  a semicolon-bundle entry and may wrap across a line break inside the name. New
  `groupAcronymColon` pattern + a bundle-fragment handler, keyed on the acronym,
  tolerant of internal whitespace; guarded against non-acronym lead-ins
  ("Note: Smith, 2020"). Regression test: `tests/institutionalAcronymColon.test.ts`.
  Recovered the chen_2021_jesp KNAW citation (intext F1 0.923 → 0.925).

## 0.7.5 (unreleased)

Regression testing **cycle 25** — Dutch contracted-article particle ("van't").

- **A "van't Veer" / "van 't Hooft" surname was missed.** The particle whitelist
  matched "van" only when followed by whitespace, so the contracted "van't"
  (apostrophe, no space) defeated the surname pattern and
  "(van't Veer & Giner-Sorolla, 2016)" was dropped. The whitelist now includes
  the contracted forms "van't" / "van's" / bare "'t" / "'s" (straight or curly
  apostrophe). Regression test: `tests/dutchContractedParticle.test.ts` (3 cases).
  chen_2021_jesp intext F1 0.918 → 0.923.

## 0.7.4 (unreleased)

Regression testing **cycle 24 (R1)** — "see for example" signal prefix.

- **The multi-word signal prefix "see for example" (and "see, e.g.") was not
  stripped.** The fragment-prefix strip and `SIGNAL_PREFIX` recognised "see" /
  "see also" but not "see for example" / "see, e.g.", so
  "(see for example Arkes et al., 1981; Harley et al., 2004)" lost its first
  entry. Both strip sites now accept "see for example" / "see e.g." / "see, e.g."
  (comma- or space-separated). Regression test:
  `tests/signalPrefixSeeForExample.test.ts` (4 cases). Cumulative cycles 21–24:
  chen_2021_jesp intext F1 0.911 → 0.918, matching 0.915 → 0.928.

## 0.7.3 (unreleased)

Regression testing **cycle 23** — eszett (ß) in surnames.

- **A surname containing "ß" (U+00DF) was truncated.** The lowercase surname
  character class ran `à-ÿ` (U+00E0–U+00FF), which begins one code point above
  ß, so "Groß" matched only "Gro" and "(Groß & Bayen, 2015)" was missed. "ß" is
  now in the class. Regression test: `tests/eszettSurname.test.ts` (3 cases).

## 0.7.2 (unreleased)

Regression testing **cycle 22** — compound surname in two-author bundle entries.

- **A particle surname ("Van Nuland", "De Bruin", "van der Berg") as a
  two-author entry inside a semicolon bundle was missed.** The standalone
  two-author parenthetical pattern already used `COMPOUND_SURNAME`, but the
  anchored bundle-fragment two-author pattern (which scores each ';'-split
  fragment) used the particle-less `SURNAME_LASTNAME`, so
  "(…; Hom Jr & Van Nuland, 2019; …)" lost its middle entry. The bundle pattern
  now uses `COMPOUND_SURNAME` for both authors. Combined with cycle 21, recovers
  the chen_2021_jesp "Hom Jr & Van Nuland" citations (intext F1 0.911 → 0.916).
  Regression test: `tests/compoundBundleTwoAuthor.test.ts` (4 cases).

## 0.7.1 (unreleased)

Regression testing **cycle 21 (R2)** — generational suffix on surnames.

- **Generational suffix (Jr / Sr / II / III / IV) on a surname broke detection.**
  A trailing "Hom Jr" defeated every author-capture pattern that expected a
  "&", ",", or year immediately after the surname, so "(Hom Jr & Van Nuland,
  2019)" and "Hom Jr (2019)" were missed entirely. `SURNAME_LASTNAME` now
  consumes an optional generational suffix (so every pattern — anchored bundle
  fragments included — tolerates it), and `createParsedAuthor` strips the suffix
  from the normalized author so the citation key stays "hom", not "hom jr".
  Regression test: `tests/generationalSuffix.test.ts` (5 cases). (Surfaced by
  the cycle-20 gold-group-expansion gate fix on chen_2021_jesp.)

## 0.7.0 (unreleased)

Regression testing **cycle 18** — fixes driven by the 2026-05-26
Sonnet-watches-Opus spot-check audit (chen_2021_jesp, chan_feldman_2025_cogemo,
collabra_90203). Aggregate Sonnet findings 60 → 39 across two re-audit rounds.
Test suite 267 → 275.

- **Sentence-connector author hallucinations** — sentence-initial adverbs
  ("Also,", "Furthermore,", "Therefore,", "Recently,") were parsed as the
  first author of the narrative citation that followed (e.g. "Also, Werth and
  Strack (2003)" → author "Also"). New `SENTENCE_CONNECTORS` set +
  `isSentenceConnector()` guard applied to `multiAuthorAndNarrative`,
  `mixedListEtAlNarrative`, `mixedListEtAlParenthetical`,
  `multiAuthorParenthetical`, `etAlNarrative`, `twoAuthorNarrative`,
  `singleNarrative`. Eliminated 4 cross-paper HALLUCINATIONs.

- **Running page-footer absorbed as a reference** — "Journal of Experimental
  Social Psychology 96 (2021) — 104154" repeated on every page slipped between
  references and was parsed as a reference entry. New `RUNNING_PAGE_FOOTER`
  filter in `extractReferenceSection`. (SECTION-BOUNDARY.)

- **Download-watermark absorbed as a reference** — "Downloaded from <URL> by
  <institution> on <date>" parsed as 3 references in collabra. New
  `DOWNLOAD_WATERMARK` filter. (HALLUCINATION ×3.)

- **Same-(author,year) reference duplicates rejected as ambiguous** — two
  "Fischhoff (1975)" entries (no a/b suffix) made the matcher mark all 21
  in-text Fischhoff 1975 citations 'ambiguous' → scored as no-match. The
  matcher now treats same-`(author, year, yearSuffix)` alternatives as
  'matched' to the highest-confidence ref (alternatives preserved); genuinely
  different suffixes (2020a vs 2020b) stay 'ambiguous'. Recovered 22
  INTEXT-MATCHING instances. Regression test in `citationMatching.test.ts`.

- **Same-author multi-year parentheticals not split** — "(Bishop, 2019, 2020a,
  2020b)", "(Thaler, 1985, 1999)", "(Dickert et al., 2012, 2015)" emitted only
  the first year. The previous `sameAuthorMultipleYears` / `sameAuthorSameYear`
  patterns were defined but NEVER consumed by any loop. Replaced with
  `sameAuthorMultiYear` (2+ years, optional "et al.", optional signal prefix)
  with a real consumer loop, PLUS a fragment-level multi-year handler inside
  the `multipleCitations` semicolon-split loop (for bundle items like
  "(...; Dickert et al., 2012, 2015; ...)"). Each year gets a distinct source
  position so `addCitation`'s position-dedup keeps all siblings; the
  end-of-detection de-overlap pass is now identity-aware (keys on
  author+year+suffix) so equal-span siblings aren't collapsed. Regression
  suite `sameAuthorMultiYear.test.ts` (7 tests).

- **Bundle-connector prefixes** — semicolon-bundle items joined by prose
  connectors ("...; and Renkewitz & Keiner, 2019", "..., in Mayiwar et al.,
  2023") had the leading "and "/"in " defeat the `^`-anchored fragment
  matchers. The fragment connector-strip now also removes a leading "and "/
  "in " when followed by an uppercase surname.

Known limits documented in the audit ledger: multi-citation parenthetical SECONDARY-entry
detection (Mazursky/Hom/Guilbault/KNAW inside long bundles), Maier/Bartoš
multi-same-year title-swap disambiguation, and citations embedded inside
reference-list titles remain open. Soft-hyphen / Unicode-mangling artifacts and
dropped references in chan_feldman/collabra are docpluck text-extraction
defects (filed and fixed in docpluck, which owns text extraction).

## 0.6.0

Additional citation patterns surfaced by the cycle-6 gate diagnostics
(regression testing cycles 15-19):

- **Cycle 15 — multi-author narrative with "and"** ("Hart, Lane, and Chinn
  (2018)", "Arkes, Wortmann, Saville, and Harkness (1981)") — new
  `multiAuthorAndNarrative` pattern. Same shape as `multiAuthorParenthetical`
  but for the narrative form. Regression test:
  `multiAuthorAndNarrative.test.ts`.

- **Cycle 16 — initial-prefixed surnames** ("S. Lee & Feeley, 2018",
  "M. D. Lee & Wagenmakers, 2013, p. 105") — co-author surname
  disambiguator with leading initial(s). New `INITIAL_PREFIX` constant
  (`(?:[A-Z]\.\s*){0,3}`) inlined into `singleParenthetical`,
  `twoAuthorParenthetical`, `singleWithPage`, `twoAuthorWithPage`, and the
  multi-citation split-handler's `twoAuthorMatch` / `singleMatch`. The
  initial is consumed but the captured first author stays the surname.
  Regression test: `initialPrefixedSurname.test.ts`.

- **Cycle 17 — capitalized surname particles** ("Van Knippenberg",
  "Von Restorff", "De Bruin"). `SURNAME_PARTICLE` is now case-insensitive
  on the first letter (`[Vv]an`, `[Dd]e`, `[Vv]on`, etc.) so narrative
  reference-list style with capital-initial particles works alongside the
  lowercase canonical form. Regression test:
  `capParticleAndEtAlPage.test.ts`.

- **Cycle 18 — etAlNarrative with trailing page/note.** "Brandt et al.
  (2014, p. 218)", "Smith et al. (2020, Experiment 3)" — etAlNarrative
  now allows an optional `(?:,\s*[^)]+)?` after the year inside the same
  paren group. Same regression file.

- **Cycle 19 — multi-particle stacking.** "Wagenmakers, Wetzels, Borsboom,
  van der Maas, & Kievit, 2012" — the COMPOUND_SURNAME's leading particle
  group now allows {0,2} particles instead of {0,1}, covering "van der"
  / "de la" / "von der" as the surname's leading section.

Cumulative impact vs v0.5.0:

| Paper | intext F1 | matching acc |
|---|---|---|
| chen_2021_jesp | 0.740 → 0.760 (+0.020) | 0.719 → 0.752 (+0.033) |
| chan_feldman_2025_cogemo | 0.924 (no relevant patterns) | 0.312 (no change) |
| collabra_90203 | 0.915 → 0.927 (+0.012) | 0.788 → 0.815 (+0.027) |

Cumulative impact vs v0.3.1 (pre-iterate baseline, 14-cycle total):

| Paper | intext F1 | matching acc |
|---|---|---|
| chen | 0.673 → **0.760** (+0.087) | 0.549 → **0.752** (+0.203) |
| chan_feldman | 0.716 → **0.924** (+0.208) | 0.254 → 0.312 (+0.058) |
| collabra | 0.830 → **0.927** (+0.097) | 0.726 → **0.815** (+0.089) |

Tests: 22 suites / 267 tests pass (was 19 / 254). 3 new regression test files.

## 0.5.0

Multi-author detection extensions (regression testing cycles 12-14):

- **Cycle 12 — multi-author parenthetical with trailing et al.** APA 7
  "Author1, Author2, ..., et al., YEAR" disambiguator for same-year same-first-
  author refs. "(Bartoš, Maier, Wagenmakers, et al., 2022)" / "(Maier, Bartoš,
  et al., 2022)" now detected; added at top level + in multi-citation bundle
  split-handler. Regression test: `mixedListEtAlTrailing.test.ts`.

- **Cycle 13 — same as cycle 12, narrative form.** "Bartoš, Maier,
  Wagenmakers, et al. (2022)" — same shape, year in trailing parens. The
  `i` flag was deliberately omitted on these new patterns so the `[A-Z]`
  first-letter requirement isn't collapsed (the `\b` lookahead would otherwise
  start matches at lowercase words preceding the real author list).

- **Cycle 14 — signal-phrase prefix in single-citation parens.** Cycle 9
  stripped "e.g."/"i.e."/"cf."/"see"/"see also"/"as in"/"c.f." prefixes
  inside multi-citation `;`-bundles. Cycle 14 extends the same strip to
  single-citation parens — "(see Hoffrage & Pohl, 2003)", "(e.g., Lakens
  et al., 2018)", "(cf. Smith, 2020)" — by inlining an optional
  `SIGNAL_PREFIX` group after `\(` in `singleParenthetical`,
  `twoAuthorParenthetical`, and `etAlParenthetical`. Regression test:
  `signalPrefixSingleParen.test.ts`.

Cumulative impact vs v0.4.0 (cycles 7-11) baseline:

| Paper | intext F1 | matching acc |
|---|---|---|
| chen_2021_jesp | 0.730 → 0.740 (+0.010) | 0.693 → 0.719 (+0.026) |
| chan_feldman_2025_cogemo | 0.931 → 0.924 (-0.007 within ε) | 0.312 → 0.312 (0) |
| collabra_90203 | 0.862 → 0.915 (+0.053) | 0.767 → 0.788 (+0.021) |
| plos_med_1 / ieee_access_2 / nat_comms_2 | unchanged (no relevant patterns) | unchanged |

vs v0.3.1 (pre-iterate-cycle-7) baseline:

| Paper | intext F1 | matching acc |
|---|---|---|
| chen | 0.673 → 0.740 (+0.067) | 0.549 → 0.719 (+0.170) |
| chan_feldman | 0.716 → 0.924 (+0.208) | 0.254 → 0.312 (+0.058) |
| collabra | 0.830 → 0.915 (+0.085) | 0.726 → 0.788 (+0.062) |

Tests: 19 suites / 254 tests (was 18/250); 4 new regression test files.

## 0.4.0

This release is a cumulative hardening of `citationDetector`'s author-capture
patterns, shipped as one atomic version because the sub-fixes share constants
(`COMPOUND_SURNAME` / `SURNAME_LASTNAME` / `SURNAME_PARTICLE` /
`MONTH_NAMES`) and are not safely revertable in isolation.

Cycles shipped (regression testing cycles 7-11):

- **Cycle 7 — middle-particle prefix-leak.** Narrative + parenthetical
  patterns no longer accept arbitrary lowercase words between two capitalized
  words. Phrases like "Replication of Fischhoff (1975)", "Since the Fischhoff
  (1975)", "We chose Slovic (1977)", "We employed Diedenhofen and Musch
  (2015)" no longer mis-parse as authors. Middle is now restricted to a
  known surname-particle whitelist (van/von/de/der/del/della/di/du/la/le/da/
  dal/dei/dos/ten/ter/zu/zur/y/etc.). Regression test:
  `narrativeCitationPrefixLeak.test.ts`.

- **Cycle 8 — CamelCase surnames.** Every surname-capture in
  `citationDetector.ts` now admits one embedded uppercase letter, matching
  "McCullough" / "DeScioli" / "MacDonald" / "McKendrick" / "O'Connor". The
  reference parser got this fix in cycle 3
  (`vancouverMultiAuthorAndConnector`); cycle 8 ports it to every citation
  pattern (narrative, parenthetical, et al., Harvard no-comma, with-page,
  possessive, and/with colleagues). 25+ missed "McCullough et al. (1997)" /
  "(1998)" recovered in chan_feldman_2025_cogemo. Regression test:
  `camelCaseSurnameCitations.test.ts`.

- **Cycle 9 — multi-citation signal-prefix + CamelCase inside `()`.** The
  inline `^…$` anchored regexes in the `multipleCitations` split-handler
  also use the new SURNAME_LASTNAME / COMPOUND_SURNAME shapes (cycles 7-8
  ports), and the split now strips a leading signal phrase ("e.g.", "i.e.",
  "cf.", "see", "see also", "as in") from each citeText before matching, so
  "(e.g. Enright & Coyle, 1998; Strelan & Covic, 2006)" detects both. The
  single-citation paren with signal prefix (no `;`) is filed as a follow-up.
  Regression test: `multiCitationSignalPrefix.test.ts`.

- **Cycle 10 — multi-author parenthetical (3-6 authors).** APA 6 style
  "(Hoffrage, Hertwig, & Gigerenzer, 2000)" / "(Bosco, Aguinis, Field,
  Pierce, & Dalton, 2016)" / "(Wagenmakers, Wetzels, Borsboom, van der Maas,
  & Kievit, 2012)" now detected and classified as type='et_al'. Pattern
  added at top level AND inside the multi-citation bundle split handler.
  chen_2021_jesp matching accuracy 0.634 → 0.693 (+0.059). Regression test:
  `multiAuthorParenthetical.test.ts`.

- **Cycle 11 — month-name false positives.** "(January 2023)" / "(April
  2023)" date references (e.g. "At the time of writing (January 2023), ...")
  no longer mis-detected as `january|2023` / `april|2023` author citations.
  Filter via `isMonthName(captured-author)` on `singleParenthetical` and
  `singleParentheticalHarvardNoComma`. Regression test:
  `monthNameFalsePositive.test.ts`.

Cumulative impact (cycles 7-11 vs v0.3.1 baseline):

| Paper | intext F1 | matching acc |
|---|---|---|
| chen_2021_jesp | 0.673 → 0.730 (+0.057) | 0.549 → 0.693 (+0.144) |
| chan_feldman_2025_cogemo | 0.716 → 0.931 (+0.215) | 0.254 → 0.312 (+0.058) |
| collabra_90203 | 0.830 → 0.862 (+0.032) | 0.726 → 0.767 (+0.041) |
| plos_med_1 / ieee_access_2 / nat_comms_2 | unchanged (no relevant patterns) | unchanged |

No regression on any paper × capability (ε ≤ 0.005).

Detailed history below — kept for audit. The atomic citation-detector commit
that produced all five cycles' behavior is itself one git diff against
v0.3.1.

- citationDetector: harden author-capture across every narrative,
  parenthetical, Harvard-no-comma, with-page, possessive, and
  with/and-colleagues pattern. Two regex defects, both in the same
  `[A-Z][a-z]+(?:\s+[a-z]+\s+[A-Z]...)?` shape used for the surname:

  (i) **Middle-particle prefix-leak.** The bare `[a-z]+` middle (meant to
  support "Van der Berg" / "De la Cruz" compound surnames) accidentally
  accepted any lowercase word, so phrases like "Replication of Fischhoff
  (1975)", "Since the Fischhoff (1975) article", "We chose Slovic (1977)",
  and "We employed Diedenhofen and Musch (2015)" mis-parsed as inventive
  author names — simultaneously inventing spurious citations AND failing
  to detect the real ones. The middle is now restricted to a whitelist of
  known surname particles (van/von/de/der/del/della/di/du/la/le/da/dal/
  dei/dos/etc.). Regression test:
  `narrativeCitationPrefixLeak.test.ts`.

  (ii) **CamelCase surnames rejected.** The bare `[A-Z][a-z]+` lastname
  rejected the embedded "C" in "McCullough" / "DeScioli" / "MacDonald" /
  "McKendrick" / "O'Connor" / "von Hippel" — silently dropping 25+
  "McCullough et al. (1997)" / "(1998)" citations in
  chan_feldman_2025_cogemo, and similarly affecting any paper that cites
  a CamelCase author. The reference parser got this fix in cycle 3
  (`vancouverMultiAuthorAndConnector`); v0.4.0 ports the same
  `[A-Z][a-z]+(?:[A-Z][a-z]+)?` lastname shape to every citation-
  detector pattern. Two embedded caps still rejected so "FooBarBaz" /
  "SmithJonesBrown" cannot pass as a single surname. Regression test:
  `camelCaseSurnameCitations.test.ts`.

  Combined impact (regression testing cycles 7 & 8):
  - chan_feldman intext F1 0.716 → 0.908 (+0.192), unmatched_gold 57 → 15
  - chen intext F1 0.673 → 0.704 (+0.031); matching 0.549 → 0.595 (+0.046)
  - collabra intext F1 0.830 → 0.846 (+0.016); matching 0.726 → 0.747 (+0.021)
  - No regression elsewhere (ε ≤ 0.005 on every paper × capability).

## 0.3.1

- parseAPAReference title extraction: prefer `.` as the title terminator, falling
  back to `?`/`!` only when no period exists in the title section. Mid-title
  question marks (e.g. "Incident reporting: Science or protoscience? Ten years
  later.") no longer prematurely end the title. chen_2021_jesp references F1
  (strict) 0.921 → 0.931; collabra_90203 0.595 → 0.622; chan_feldman 0.342 →
  0.359; no regression elsewhere. regression testing cycle 5.

## 0.3.0

- citationStyleDetector: Vancouver vs AMA / Nature discriminator now requires
  Unicode-superscript dominance (the hard signal) rather than the combined
  `superscriptCount + plainDigitCount` proxy when `bracketCount >= 5`. The
  plain-digit "superscript" proxy is noisy on statistics-heavy papers, where
  decimal values, page numbers, and table-cell digits inflated past the real
  bracketed-citation count and pushed PLOS-style Vancouver papers into AMA.
  plos_med_1 now detects as vancouver (was ama); no regression on the existing
  ama/nature style-detector tests.
  regression testing cycle 4.

## 0.2.0

- Vancouver / IEEE reference parser: two-author connector ("Pommereau F and
  Gaucherel C") now splits into two authors instead of one combined lastName;
  year extraction is bounded to the plausible 1800–2099 range so IEEE
  article numbers (`no. 2233`), page numbers (`p. 8400`), and arXiv suffix
  digits (`arXiv:1209.3632`) cannot masquerade as the publication year.
  CamelCase surnames (McKendrick, MacDonald, DeScioli) are also recognised by
  `parseVancouverAuthor`. ieee_access_2 references F1 (strict) rose from
  0.676 → 0.919; no regression on covered APA / Harvard corpus papers.
  regression testing cycle 3.

## 0.1.1

- Fix APA / Harvard reference title extraction. A journal reference without an
  issue number (`Journal Name, 54, 569–579`) did not match the volume/issue
  pattern, so the title fell back to a search that returned the orphan period
  left by `(year).` — leaving the parsed title empty. A with-issue reference
  had the mirror bug: the title ran into the journal name. The title is now
  anchored on the first sentence-ending period after the year. Reference F1 on
  the regression-testing seed corpus rose from 0.109 → 0.921
  (`chen_2021_jesp`) and 0.308 → 0.431 (`chan_feldman_2025_cogemo`).

## 0.1.0

- Initial extraction from the Scimeto worker monolith.
