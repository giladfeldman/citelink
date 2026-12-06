/**
 * Author-year citations after a prose lead-in, before trailing prose, and in the name and
 * bracket shapes found next to them in the JATS link gold, 0.7.94 (debt d-dd6437).
 *
 * Mechanism: a member's author list is read only when the member text is nothing but the
 * citation, after a fixed list of lead-ins ("e.g.", "see", "reviewed in") and a fixed list of
 * trailers (a page, lowercase prose). Any other text before or after the citation, or a name
 * shape outside the surname grammar, dropped the citation, and the two detectors differed on
 * which shapes they read. Class members (each from a missed gold citation):
 *   lead-in prose ending in a lowercase word, a comma or a colon ("reviewed by", "package
 *   geomorph,", "as discussed above:"), as the only member or as one of a ';'-list;
 *   trailing text after the year (", Appendix 2", ", see Table 1", ", for examples in insects");
 *   a label before a three-author member ("Vikodak: Nagpal, Haque, & Mande, 2016");
 *   capitalised particles "Vander", "Ver" in an author list; an initial after the surname
 *   before "et al." ("Wang C. et al."); "et al.." with a doubled period;
 *   an organisation with its abbreviation in a nested parenthesis;
 *   a year in square brackets standing in for an inner parenthesis ("[Schelkunov et al. 2015]",
 *   "Roco et al. [2015]");
 *   "Name et al., year" with no parenthesis at all; a term with a nested abbreviation before a
 *   ;-member ("(Akaike Information Criterion (AIC); Akaike, 1974)").
 * Controls: prose with a capitalised word and a number but no citation shape stays unread.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const DETECTORS = { apa: detectCitations, harvard: detectHarvardCitations } as const;
const read = (detect: (t: string) => any[], t: string) =>
  detect(t).map((c) => `${c.authors[0]?.normalized}/${c.year}`);

const CASES: Array<[string, string, string[]]> = [
  ['lead-in "reviewed by", no comma', 'x (reviewed by Katju 2012) y', ['katju/2012']],
  ['lead-in "reviewed by" in a list', 'x (Kraytsberg et al. 2004; reviewed by Barr et al. 2005) y', ['kraytsberg/2004', 'barr/2005']],
  ['lead-in "data from", comma', 'x (data from Lee, 2001) y', ['lee/2001']],
  ['lead-in ending in a comma', 'x (package geomorph, Adams and Otarola-Castillo 2013) y', ['adams/2013']],
  ['lead-in ending in a colon', 'x (as discussed above: Shine 1989) y', ['shine/1989']],
  ['lead-in with a figure pointer', 'x (see previous section and Figure 2, Anderson & Andrade, 2017; Preest & Pough, 1989) y', ['anderson/2017', 'preest/1989']],
  ['lead-in and a trailer', 'x (respiration, see Chown, 2002, for examples in insects) y', ['chown/2002']],
  ['trailer: Appendix', 'x (a gamma; see Avgar et al., 2016, Appendix 2) y', ['avgar/2016']],
  ['trailer: see Table', 'x (Lee, 2007; Terblanche, Clusella-Trullas, & Chown, 2010, see Table 1) y', ['lee/2007', 'terblanche/2010']],
  ['trailer: lowercase prose', 'x (Schall et al., 2017; Verbruggen and Logan, 2017, for comprehensive overviews) y', ['schall/2017', 'verbruggen/2017']],
  ['label before three authors', 'x (Fierer et al., 2015; Vikodak: Nagpal, Haque, & Mande, 2016) y', ['fierer/2015', 'nagpal/2016']],
  ['capitalised particle Vander', 'x (Cooper & Hsing, 2017; Lewis, Vander Wal, & Fifield, 2018) y', ['cooper/2017', 'lewis/2018']],
  ['capitalised particle Ver', 'x (Johnson, Thomas, Ver Hoef, & Christ, 2008) y', ['johnson/2008']],
  ['initial before et al., paren', 'x (Wang C. et al., 2020) y', ['wang/2020']],
  ['initial before et al., narrative', 'x Wang G. et al. (2020) y', ['wang/2020']],
  ['doubled period after al', 'x (Smith et al., 2015; Meyer et al.., 2008) y', ['smith/2015', 'meyer/2008']],
  ['organisation with nested abbreviation', 'x (World Health Organization (WHO), 2020) y', ['world health organization/2020']],
  ['bracketed citation inside a paren', 'x (e.g., mycoheterotrophic orchids [Schelkunov et al. 2015] and others) y', ['schelkunov/2015']],
  ['bracketed year, narrative', 'x (the YWZ in Xenopus, as Roco et al. [2015] or others) y', ['roco/2015']],
  ['no parenthesis at all', 'For example, Pirtle et al., 2019 reported y', ['pirtle/2019']],
  ['term with nested abbreviation, then a citation', 'x (Akaike Information Criterion (AIC); Akaike, 1974) y', ['akaike/1974']],
  ['capitalised particle Vanden', 'x (Vanden Berghe et al., 2010) y', ['vanden berghe/2010']],
  ['capitalised particle Oude', 'x (Oude Elferink, 2011) y', ['oude elferink/2011']],
  ['bracketed citation wrapped over one line', 'x [Evans, Hawkins, & Brown,\n2017] y', ['evans/2017']],
  // A bracketed citation inside a parenthesis is one more list member, never a nested parenthesis
  // that loses the members after it (0.7.94 corpus diff).
  ['bracket in a paren, members after it', 'x (for an example [SpAM; Koch, 2020] to rate, see Hout, 2013; Lee, 2016) y', ['koch/2020', 'hout/2013', 'lee/2016']],
  ['wrapped bracket in a paren, members after it', 'x (for an example [SpAM; Koch, Speckmann, &\nUnkelbach, 2020], see Hout, 2013; Lee, 2016) y', ['koch/2020', 'hout/2013', 'lee/2016']],
  ['bracket in a paren, a member after it', 'x (e.g., orchids [Schelkunov et al. 2015] and others; Hout, 2013) y', ['schelkunov/2015', 'hout/2013']],
  ['bracketed year in a paren, a member after it', 'x (as Roco et al. [2015] showed; Hout, 2013) y', ['roco/2015', 'hout/2013']],
  // A bracket with no citation after it inside the paren still reads as its own parenthesis
  // (0.7.94 final corpus diff: these were lost when every bracket in a paren became a member).
  ['two brackets in a paren, nothing after them', 'x (e.g., Numeracy Assessment [Schwartz et al., 1997] and Numeracy Scale [Lipkus et al., 2001]). y', ['schwartz/1997', 'lipkus/2001']],
  ['a bracket closing a paren', 'x (as in prior work [Lee, 2001]) y', ['lee/2001']],
  // Release review (Sonnet, 2026-12-05): a comma after the bracket must not open the next member.
  ['bracket then a comma and a member', 'x (see [Koch, 2020], Lee, 2016) y', ['koch/2020', 'lee/2016']],
  ['bracketed year then a comma and a member', 'x (see Roco et al. [2015], Lee, 2016) y', ['roco/2015', 'lee/2016']],
  ['bracket then "and" a member', 'x (see [Koch, 2020] and Lee, 2016) y', ['koch/2020', 'lee/2016']],
  ['bracket opening a paren', 'x ([Koch, 2020]; Lee, 2016) y', ['koch/2020', 'lee/2016']],
  ['two bracketed members', 'x ([Adams, 2020]; [Brown, 2019]) y', ['adams/2020', 'brown/2019']],
  ['a number after a lone bracket', 'x (see [Koch et al., 2020] for n = 1990 participants) y', ['koch/2020']],
];

// A reprint year and glued "etal."; the bracket must keep them. Both readers take them since
// 0.7.95, and a reprint is keyed on its republished year, the year its reference is listed under.
const APA_ONLY: Array<[string, string, string[]]> = [
  ['reprint year in a bracket closing a paren', 'x (industrial (unintentional [Riegl, 1903/1996]) heritage) y', ['riegl/1996']],
  ['glued et al. in brackets, nothing after them', 'x (e.g.,NumeracyAssessment[Schwartzetal.,1997]andNumeracyScale[Lipkusetal.,2001]). y', ['schwartz/1997', 'lipkus/2001']],
];

const CONTROLS: Array<[string, string]> = [
  ['capitalised word and a number', 'x (see Table 2, 2019 data) y'],
  ['bracketed number', 'x as in Study [2] and Model [2015] y'],
  ['no parenthesis, no et al.', 'In Boston, 2013 was a cold year.'],
  ['season before a bare year', 'x (reviewed in Spring 2008) y'],
  ['bare et al. without a year', 'Pirtle et al., who reported y'],
  ['bracket split by a blank line', 'x [Evans, Hawkins, & Brown,\n\n2017] y'],
];

describe('citations after a lead-in, before a trailer, and in nearby name shapes', () => {
  for (const [d, detect] of Object.entries(DETECTORS)) {
    for (const [name, text, want] of CASES) {
      it(`${d}: ${name}`, () => {
        expect(read(detect, text)).toEqual(want);
      });
    }
    for (const [name, text] of CONTROLS) {
      it(`${d}: control, ${name}`, () => {
        expect(read(detect, text)).toEqual([]);
      });
    }
    for (const [name, text, want] of APA_ONLY) {
      it(`${d}: ${name}`, () => {
        expect(read(detect, text)).toEqual(want);
      });
    }
  }
});
