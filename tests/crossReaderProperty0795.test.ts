/**
 * Cross-reader property: a known citation, wrapped in any lead-in and any trail, gives the same
 * authors, year, raw text and position in detectCitations and detectHarvardCitations, and the
 * authors and year it should (0.7.95, d-2fdcd2).
 *
 * Every combination of GOLD x LEADS x TRAILS is run (3,366 texts per reader). The lead-ins cover
 * sentence connectors that are also surnames, function words, a footnote digit glued after a
 * full stop or a semicolon, an opening quote, a colon, "e.g.,", a line break, a table label, a
 * dash and a year phrase; the trails cover a full stop, a comma, prose, a semicolon, a line
 * break and a closing parenthesis.
 * Found by it and fixed in 0.7.95: the Harvard reader read "Kim & Lee (2010)" as one author
 * "kim & lee"; the APA reader lost "However, Lee et al. (2020, 2021)" (a year list after a
 * connector and a comma).
 * A narrative two-word surname ("Levy Karin et al. (2020)") is keyed on its last word in both
 * readers, on purpose: with no parenthesis to anchor it, two capitalised words before a name are
 * most often a first name ("Gordon Allport (1954)"), and the matcher still links "Karin" to the
 * reference "Levy Karin" (checked below). The parenthetical form keeps both words.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';
import { analyze } from '../src/analyze.js';

const GOLD: Array<[string, string]> = [
  ['(Lee, 2020)', 'lee|2020'], ['(Lee & Kim, 2010)', 'lee,kim|2010'], ['(Smith et al., 2019)', 'smith,et al|2019'],
  ['Lee (2020)', 'lee|2020'], ['Lee and Kim (2010)', 'lee,kim|2010'], ['Smith et al. (2019)', 'smith,et al|2019'],
  ["(O'Connor, 2015)", "o'connor|2015"], ['(Lewin-Koh, 2011)', 'lewinkoh|2011'], ['(van Dijk, 2004)', 'van dijk|2004'],
  ['(Lee, 2020a)', 'lee|2020'], ['Smith et al. (2019, p. 4)', 'smith,et al|2019'],
  ['(Lee, 2020; Kim, 2011)', 'lee|2020 ; kim|2011'], ['(Lee, 2020, 2021)', 'lee|2020 ; lee|2021'],
  ['(Lee, Kim, & Park, 2010)', 'lee,kim,park|2010'], ['Lee, Kim, and Park (2010)', 'lee,kim,park|2010'],
  ['(World Health Organization, 2020)', 'world health organization|2020'],
  ['(Levy Karin et al., 2020)', 'levy karin,et al|2020'], ['Levy Karin et al. (2020)', 'karin,et al|2020'],
  ['Kim & Lee (2010)', 'kim,lee|2010'],
  ['(see Lee, 2020)', 'lee|2020'], ['(Lee, 2020, p. 5)', 'lee|2020'], ['Lee (2020, pp. 3-4)', 'lee|2020'],
  ['(Lee et al., 2020b)', 'lee,et al|2020'], ['(Lee, 2020; see also Kim, 2011)', 'lee|2020 ; kim|2011'],
  ['Lee et al. (2020, 2021)', 'lee,et al|2020 ; lee,et al|2021'],
  ['(Lee & Kim, 2010; Park et al., 2012)', 'lee,kim|2010 ; park,et al|2012'],
  ['(e.g., Lee, 2020; Kim et al., 2011)', 'lee|2020 ; kim,et al|2011'],
];
const LEADS = ['', 'Then ', 'However, ', 'In ', 'As ', 'See ', 'previously.12', 'shown;3 ', 'the effect "', 'Note: ',
  'e.g., ', 'line\n', 'Yet ', 'Here ', 'Later ', 'Recent ', 'According to ', 'as reported by ', 'cells.96 ', 'In 2019, ',
  'Table 2. ', '—'];
const TRAILS = ['.', ',', ' and more.', ';', '\nNext line.', ')'];

type Cite = { raw: string; year: string; position: { start: number }; authors: Array<{ normalized: string }> };
const who = (cs: Cite[]) => cs.map((c) => `${c.authors.map((a) => a.normalized).join(',')}|${c.year}`).join(' ; ');
const where = (cs: Cite[]) => cs.map((c) => `${c.raw}@${c.position.start}|${c.year}`).join(' ; ');

describe('both readers read a gold citation the same, whatever wraps it', () => {
  for (const [gold, want] of GOLD) {
    it(gold, () => {
      const wrong: string[] = [];
      for (const lead of LEADS) {
        for (const trail of TRAILS) {
          if (trail === ')' && !gold.startsWith('(')) continue;
          const text = `Intro text here. ${lead}${gold}${trail} Rest of text.`;
          const apa = detectCitations(text) as Cite[];
          const harvard = detectHarvardCitations(text) as Cite[];
          if (who(apa) !== want || who(harvard) !== want || where(apa) !== where(harvard)) {
            wrong.push(`${JSON.stringify(lead + gold + trail)} apa=${where(apa)} {${who(apa)}} harvard=${where(harvard)} {${who(harvard)}}`);
          }
        }
      }
      expect(wrong).toEqual([]);
    });
  }
});

describe('a narrative two-word surname read on its last word still links to its reference', () => {
  it('Levy Karin et al. (2020) and Schmid Mast et al. (2009)', () => {
    const text = 'Intro. As Levy Karin et al. (2020) showed, and Schmid Mast et al. (2009) too.\n\nReferences\n\n' +
      'Levy Karin, E., Mirdita, M., & Soding, J. (2020). MetaEuk. Microbiome, 8, 1-15.\n\n' +
      'Schmid Mast, M., Jonas, K., & Hall, J. A. (2009). Give a person power. Journal of Personality and Social Psychology, 97, 835-850.\n';
    expect(analyze(text).matches.map((m) => [m.status, m.reference?.firstAuthorLastName]))
      .toEqual([['matched', 'Levy Karin'], ['matched', 'Schmid Mast']]);
  });
});
