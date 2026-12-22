/**
 * Where a narrative surname may start: not inside a word, and not on a lower-case letter that is
 * outside ASCII.
 *
 * `\b` knows only ASCII letters. Before a surname that starts with another letter it found no
 * boundary ("Šimko et al. (2015)", "Østby (2019)", "Čapek (2001)": no citation at all), and inside
 * a name it found one where an ASCII letter meets another ("Ševčíková et al. (2015)" was read as
 * "číková et al. (2015)"). The surname patterns write their capital as a code-point range that
 * also holds lower-case letters, so the second half keeps a word such as "été" or "über" before a
 * year in brackets from starting a name (a lower-case ASCII start stays possible: "van der Berg").
 */
const NON_ASCII_LOWER = (() => {
  let chars = '';
  for (let cp = 0x00c0; cp <= 0x024f; cp++) {
    const ch = String.fromCodePoint(cp);
    if (ch === ch.toLowerCase() && ch !== ch.toUpperCase()) chars += ch;
  }
  // ß and a few others have no single upper-case form: lower case all the same
  return chars + '\u00DF\u0138\u0149\u017F';
})();

export const NAME_START = `(?<![A-Za-z0-9_\\u00C0-\\u024F])(?![${NON_ASCII_LOWER}])`;
