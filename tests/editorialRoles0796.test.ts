/**
 * A role after the contributors' names is no author (0.7.96 review).
 *
 * Mechanism: three readers kept their own lists of the roles printed in parentheses after a
 * contributor's name, and the lists disagreed. The reference reader stripped "(Ed.)" and
 * "(Coord.)" at the end of the author list but not "(Illus.)", "(Narr.)", "(Prod.)" or
 * "(Chair)", and not two roles joined ("(Ed. & Trans.)"), so the role was read as a second
 * author ("J. (Illus.)."). And "et al. (Eds.)" lost every author but the first, because the
 * "et al." strip ran before the role strip. The roles now come from one module
 * (src/editorialRoles.ts); this grid asks for each role, singly and joined, after one author,
 * after two, and after "et al.".
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const ROLES = [
  'Ed.', 'Eds.', 'Editor', 'Editors', 'Trans.', 'Translator', 'Comp.', 'Compiler', 'Illus.', 'Illustrator',
  'Narr.', 'Narrator', 'Dir.', 'Director', 'Prod.', 'Producer', 'Chair', 'Coord.', 'Coordinator',
  'Ed. & Trans.', 'Eds. and Trans.', 'Ed., Trans.',
];
const FILLER = 'Brown, A. (2001). A filler entry. Journal of Things, 1, 1-2.';
const read = (entry: string) =>
  parseReferences(`References\n${FILLER}\n${entry}\n`, 'apa').map((r) => `${r.authors.map((a) => a.lastName).join(';')}|${r.year}`);

describe('a role after the author list is no author', () => {
  it.each(ROLES)('one author (%s)', (role) => {
    expect(read(`Smith, J. (${role}). (2015). A collected book. Academic Press.`)).toEqual(['Brown|2001', 'Smith|2015']);
  });
  it.each(ROLES)('two authors (%s)', (role) => {
    expect(read(`Smith, J., & Lee, K. (${role}). (2015). A collected book. Academic Press.`)).toEqual(['Brown|2001', 'Smith;Lee|2015']);
  });
  it.each(ROLES)('et al. (%s)', (role) => {
    expect(read(`Smith, J., Lee, K., et al. (${role}). (2015). A collected book. Academic Press.`)).toEqual(['Brown|2001', 'Smith;Lee|2015']);
  });
});

// APA 7 film and recording entries print a role after each contributor; the first role was read
// as an author ("P. (Director)"), and in the 0.7.96 candidate the first author was lost
// (release corpus comparison).
describe('a role after each contributor is no author', () => {
  it.each(ROLES)('Smith (%s), Lee (Producer)', (role) => {
    expect(read(`Smith, J. (${role}), Lee, K. (Producer). (2015). A documentary [Film]. Studio.`)).toEqual(['Brown|2001', 'Smith;Lee|2015']);
  });
  it.each(ROLES)('Smith (Director), & Lee (%s)', (role) => {
    expect(read(`Smith, J. (Director), & Lee, K. (${role}). (2015). A documentary [Film]. Studio.`)).toEqual(['Brown|2001', 'Smith;Lee|2015']);
  });
  // Two contributors sharing a role, then a third: two "&" in one list lost the first author
  // (present before 0.7.95; release corpus comparison, 0.7.96).
  it.each(ROLES)('Williams, & Ahlberg (%s), & Morris (Director)', (role) => {
    expect(read(`Williams, M., & Ahlberg, J. (${role}), & Morris, E. (Director). (2003). The fog of war [DVD]. Studio.`)).toEqual([
      'Brown|2001',
      'Williams;Ahlberg;Morris|2003',
    ]);
  });
  it('two "&" with no role', () => {
    expect(read('Williams, M., & Ahlberg, J., & Morris, E. (2003). The fog of war [DVD]. Studio.')).toEqual(['Brown|2001', 'Williams;Ahlberg;Morris|2003']);
  });
});

describe('a role inside the entry still names the editor of the book it is in', () => {
  it.each(['Ed.', 'Eds.', 'Illus.', 'Coord.'])('In H. Aguinis (%s), Title', (role) => {
    expect(
      read(`Murphy, K. R. (2004). Banding in context. In H. Aguinis (${role}), Test-score banding (pp. 1-20). Quorum.`),
    ).toEqual(['Brown|2001', 'Murphy|2004']);
  });
});
