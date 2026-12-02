/**
 * Style detection, 0.7.91: a date or a single stray author-year parenthetical must not turn a
 * numeric paper author-year (debt d-7d5e43), and a plain numbered reference list counts as
 * numeric evidence against a handful of narrative mentions (debt d-3b0bed).
 *
 * Mechanism: every author-year counter accepted any capitalised word before a year, so a date
 * "(April 2020)" counted as an author; and every numeric rule that tolerates no author-year
 * evidence at all ("authorYearTotal === 0") let ONE such count — or one real but stray
 * "(WHO, 2020)" — overrule dozens of numeric citations and a numbered reference list.
 * On the JATS gold this sent 5 of 80 numeric papers down the author-year path: 0 links, 709
 * gold links lost.
 *
 * Class members (one test each):
 *  1. month + year, no comma, bracket paper          "(April 2020)"
 *  2. abbreviated month, no comma                     "(Feb 2020)", "(Oct 2019)"
 *  3. month + year with a comma                       "(April, 2020)"
 *  4. one stray real author-year, superscript paper   "(WHO, 2020)"
 *  5. two stray author-years, superscript paper       "(WHO, 2020)", "(Wiley, 2011)"
 *  7. narrative veto vs a numbered list (d-3b0bed)    6 narrative mentions, plain-digit cites
 * Controls (must stay author-year):
 *  C1. an APA paper with only two single parentheticals and no numbered list
 *  C2. one stray no-comma author-year in a bracket paper (the hard-signal rule already held)
 *  C3. a Harvard paper citing an author named May: "(May 2010)" x4 plus other citations
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitationStyle } from '../src/citationStyleDetector.js';

const numberedList = [
  'References',
  '1. Smith J, Brown K. A first study of things. J Stud. 2010;1:1-10.',
  '2. Jones A. A second study of things. J Stud. 2011;2:11-20.',
  '3. Lee B, Park C. A third study. Med J. 2012;3:21-30.',
  '4. Garcia D. A fourth study. Sci Rep. 2013;4:31-40.',
  '5. Chen E. A fifth study. Lancet. 2014;5:41-50.',
  '6. Ito F. A sixth study. BMJ. 2015;6:51-60.',
  '7. Novak G. A seventh study. JAMA. 2016;7:61-70.',
].join('\n');

function bracketBody(n: number): string {
  const lines: string[] = [];
  for (let i = 1; i <= n; i++) {
    lines.push(`Finding number ${i} was reported in earlier work [${(i % 7) + 1}].`);
  }
  return lines.join('\n');
}

function plainDigitBody(n: number): string {
  const lines: string[] = [];
  for (let i = 1; i <= n; i++) {
    lines.push(`Finding number ${i} was reported in an earlier cohort study${(i % 7) + 1}.`);
  }
  return lines.join('\n');
}

describe('stray dates and author-years do not decide a numeric paper (d-7d5e43)', () => {
  it('1. month + year without comma, bracket paper', () => {
    const t = `Introduction\nCases rose sharply (April 2020) and again (April 2020).\nData were frozen (September 2019); see (April 2019) and (April 2020).\n${bracketBody(30)}\n\n${numberedList}`;
    expect(detectCitationStyle(t).paradigm).toBe('numeric');
  });

  it('2. abbreviated month without comma', () => {
    const t = `Introduction\nCases rose (Feb 2020) and (Dec 2021) and (Mar 2020) and (Oct 2019).\n${bracketBody(30)}\n\n${numberedList}`;
    expect(detectCitationStyle(t).paradigm).toBe('numeric');
  });

  it('3. month + year with a comma', () => {
    const t = `Introduction\nCases rose (April, 2020) and (March, 2021) and (June, 2020).\n${bracketBody(30)}\n\n${numberedList}`;
    expect(detectCitationStyle(t).paradigm).toBe('numeric');
  });

  it('4. one stray real author-year in a plain-digit superscript paper', () => {
    const t = `Introduction\nThe pandemic was declared (WHO, 2020).\n${plainDigitBody(40)}\n\n${numberedList}`;
    expect(detectCitationStyle(t).paradigm).toBe('numeric');
  });

  it('5. two stray author-years in a plain-digit superscript paper', () => {
    const t = `Introduction\nThe pandemic was declared (WHO, 2020). The method follows (Wiley, 2011).\n${plainDigitBody(40)}\n\n${numberedList}`;
    expect(detectCitationStyle(t).paradigm).toBe('numeric');
  });

  it('C2. one stray no-comma author-year in a bracket paper (already numeric in 0.7.90 by the hard-signal rule)', () => {
    const t = `Introduction\nThe scale was translated (Smith 2020).\n${bracketBody(30)}\n\n${numberedList}`;
    expect(detectCitationStyle(t).paradigm).toBe('numeric');
  });
});

describe('a numbered reference list is numeric evidence in the narrative veto (d-3b0bed)', () => {
  it('7. six separated narrative mentions do not outvote plain-digit citations + numbered list', () => {
    const narrative = [
      'As Smith (2010) noted, this matters.',
      'Jones (2011) disagreed.',
      'Later, Lee and Park (2012) replicated it.',
      'Garcia (2013) extended the design.',
      'Chen (2014) found the same.',
      'Ito (2015) closed the question.',
    ];
    const body = plainDigitBody(40).split('\n');
    const mixed: string[] = [];
    body.forEach((l, i) => {
      mixed.push(l);
      if (i % 6 === 0 && narrative.length) mixed.push(narrative.shift() as string);
    });
    const t = `Introduction\n${mixed.join('\n')}\n\n${numberedList}`;
    expect(detectCitationStyle(t).paradigm).toBe('numeric');
  });
});

describe('controls stay author-year', () => {
  it('C1. APA paper with two single parentheticals, no numbered list', () => {
    const t = [
      'Introduction',
      'Judgments shift under uncertainty (Kahneman, 2011). Framing matters (Tversky & Kahneman, 1981).',
      'Participants (N = 120) completed 3 tasks; 2 were excluded and 45% were women.',
      'Study 1 had 60 participants and Study 2 had 60.',
      '',
      'References',
      'Kahneman, D. (2011). Thinking, fast and slow. Farrar, Straus and Giroux.',
      'Tversky, A., & Kahneman, D. (1981). The framing of decisions. Science, 211, 453-458.',
    ].join('\n');
    expect(detectCitationStyle(t).paradigm).toBe('author-year');
  });

  it('C3. Harvard paper citing an author named May', () => {
    const t = [
      'Introduction',
      'Stability depends on complexity (May 1972). Later work (May 1973; Pimm 1984) agreed.',
      'Food webs were compared (Cohen 1978) and (May 1974) and (Pimm 1982).',
      '',
      'References',
      'Cohen JE. 1978. Food webs and niche space. Princeton University Press.',
      'May RM. 1972. Will a large complex system be stable? Nature 238:413-414.',
      'Pimm SL. 1982. Food webs. Chapman and Hall.',
    ].join('\n');
    expect(detectCitationStyle(t).paradigm).toBe('author-year');
  });
});
