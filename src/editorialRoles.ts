/**
 * The roles printed after a contributor's name in parentheses, defined once.
 *
 * Internal module. Three readers kept their own role lists and they disagreed: the reference
 * reader stripped "(Coord.)" but not "(Illus.)", and the citation detector the other way round,
 * so "Smith, J. (Illus.)." kept "J. (Illus.)." as a second author (0.7.96 review).
 * tests/editorialRoles0796.test.ts binds the readers to this list.
 */

/** Role words, abbreviated and spelled out, without their stop. No capture groups. */
export const EDITORIAL_ROLE_WORDS =
  'Eds?|Editors?|Trans|Translators?|Comps?|Compilers?|Illus|Illustrators?|Narrs?|Narrators?|Dirs?|Directors?|Prods?|Producers?|Chairs?|Coords?|Coordinators?';

/** Words that label a part of a work in the same bracket position: "(Vol.)", "(Pt.)", "(No.)". */
export const PART_LABEL_WORDS = 'Vol|Pt|No';

/**
 * One role or several joined ("Ed. & Trans.", "Eds. and Trans.", "Ed., Trans."), as printed inside
 * the parentheses. No capture groups.
 */
export const EDITORIAL_ROLES = String.raw`(?:${EDITORIAL_ROLE_WORDS})\s*\.?(?:\s*(?:&|and|,)\s*(?:${EDITORIAL_ROLE_WORDS})\s*\.?)*`;
