/**
 * A capitalised sentence word must not join a surname through a particle (d-e69ee0).
 *
 * The particle forms that let a surname carry a lowercase word ("Smith van Berg", "Costa e Silva",
 * "de Groot") also let a sentence's opening word in: "We do Smith and Jones (2001)" was keyed
 * "we do smith", "As de Groot (2001)" keyed "as de groot", "Then el Amin and Jones (2001)" keyed
 * "then el amin". Such a citation can never match its reference. When the first word of a narrative
 * first author is a function word that is never a surname and the second word is a particle, the
 * name starts after the function word; the particle is kept only when it can open a surname
 * ("de Groot"), and dropped when it is an ordinary word ("do", "e").
 *
 * Both author-year detectors apply this in their final pass, so one input gets one reading.
 */

// Words that open English sentences and are not surnames. Deliberately excludes words that are
// also common surnames or particles (May, See, Le, La, Van, Long, Young, Little).
const SENTENCE_WORDS = new Set([
  'we', 'i', 'you', 'he', 'she', 'it', 'they', 'our', 'us', 'as', 'in', 'on', 'at', 'to', 'so', 'if',
  'or', 'and', 'but', 'nor', 'yet', 'do', 'does', 'did', 'here', 'there', 'then', 'thus', 'hence',
  'now', 'how', 'why', 'who', 'what', 'when', 'where', 'which', 'while', 'both', 'all', 'some',
  'many', 'most', 'few', 'each', 'every', 'no', 'not', 'only', 'even', 'just', 'also', 'still',
  'for', 'by', 'of', 'with', 'from', 'a', 'an', 'the', 'this', 'that', 'these', 'those', 'its', 'his',
  'her', 'their', 'my', 'your', 'can', 'could', 'will', 'would', 'might', 'must', 'should', 'shall',
  'has', 'have', 'had', 'is', 'are', 'was', 'were', 'be', 'been', 'let', 'like', 'unlike', 'since',
  'after', 'before', 'following', 'according', 'however', 'therefore', 'moreover', 'indeed',
  // Sentence adverbs that do not end in "-ly" (0.7.94: "Furthermore de la Cruz (2001)").
  'furthermore', 'nevertheless', 'nonetheless', 'likewise', 'instead', 'besides', 'overall',
  'later', 'earlier', 'again', 'first', 'second', 'third', 'last', 'next', 'today', 'meanwhile',
  'otherwise', 'rather', 'perhaps', 'although', 'though', 'whereas', 'because', 'once',
]);

// A capitalised "-ly" word is a sentence adverb ("Recently", "Similarly", "Finally"), except the
// surnames that end that way.
const LY_SURNAMES = new Set(['kelly', 'daly', 'reilly', 'connolly', 'donnelly', 'lilly', 'tully', 'scully', 'nelly', 'beverly', 'bradly', 'ely', 'early', 'healy', 'kealy', 'bly', 'mulally', 'manly', 'oakly']);
const isSentenceWord = (w: string): boolean => {
  const lw = w.toLowerCase();
  return SENTENCE_WORDS.has(lw) || (/^[a-z]{4,}ly$/.test(lw) && !LY_SURNAMES.has(lw));
};

// Lowercase words the surname patterns accept as a particle (union of both detectors' lists).
const PARTICLE = /^(?:van|von|de|del|della|den|der|des|di|da|das|do|dos|du|la|le|lo|las|los|el|al|y|e|ten|ter|bin|ibn|ben|ap|ab|zu|zur)$/;
// Particles that can open a surname on their own ("de Groot", "van Dijk").
const LEAD_PARTICLE = /^(?:van|von|de|der|den|del|della|di|da|du|dos|das|ten|ter)$/;

/**
 * When `name` opens with a sentence word followed by a particle and a capitalised word, return the
 * name without the sentence word (and without the particle when it cannot open a surname), with the
 * number of characters removed from its start. Otherwise null.
 */
export function trimSentenceWordBeforeParticle(name: string): { name: string; offset: number } | null {
  // The particle may stack ("Recently de la Cruz"): the second lowercase word must be a particle too.
  const m = /^([A-Z][a-z]*)(\s+)(\S+)(\s+)(?=(?:(\S+)\s+)?[A-ZÀ-Ÿ])/.exec(name);
  if (!m || !isSentenceWord(m[1]) || !PARTICLE.test(m[3])) return null;
  if (m[5] !== undefined && !/^[A-ZÀ-Ÿ]/.test(m[5]) && !PARTICLE.test(m[5])) return null;
  const offset = LEAD_PARTICLE.test(m[3]) ? m[1].length + m[2].length : m[0].length;
  return { name: name.slice(offset), offset };
}
