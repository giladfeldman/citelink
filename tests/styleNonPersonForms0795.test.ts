/**
 * One-word forms that name no person in style detection, 0.7.95 (d-840743).
 *
 * Mechanism: the author-year counters counted any capitalised word before a year, so six forms
 * that name no person (software with its version year, an acronym, a court case, a taxonomic
 * authority) outvoted 40 bracket citations in a paper with a numbered reference list, and the
 * paper was read author-year, losing every citation.
 * Class members: "(Excel 2016)", "(SPSS, 2017)", "(ISO 2015)", "(UNESCO 2019)", "(Stata 2019)",
 * "(Roe v. Wade, 1973)", "(Brown v. Board of Education, 1954)", "Homo sapiens (Linnaeus, 1758)",
 * "Danio rerio (Hamilton, 1822)", each six times and all mixed. Controls: six person citations
 * in the same paper still route it author-year, as before; an author-year paper with no
 * numbered list and the same forms stays author-year.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitationStyle } from '../src/citationStyleDetector.js';

function paper(strays: string[], numbered = true): string {
  let body = '';
  for (let i = 1; i <= 40; i++) body += numbered ? `Sentence ${i} reports a finding [${i}]. ` : `Sentence ${i} reports a finding (Author${String.fromCharCode(65 + (i % 26))}, ${1990 + (i % 30)}). `;
  body += strays.map((s) => `We used it ${s}.`).join(' ');
  let refs = '\n\nReferences\n\n';
  for (let i = 1; i <= 40; i++) {
    refs += numbered
      ? `${i}. Author A, Writer B. Title number ${i}. J Stuff. 2010;${i}:1-9.\n`
      : `Author${String.fromCharCode(65 + (i % 26))}, A. (${1990 + (i % 30)}). Title number ${i}. Journal of Stuff, ${i}, 1-9.\n\n`;
  }
  return body + refs;
}

const FORMS = [
  '(Excel 2016)', '(SPSS, 2017)', '(ISO 2015)', '(UNESCO 2019)', '(Stata 2019)', '(Roe v. Wade, 1973)',
  '(Brown v. Board of Education, 1954)', 'Homo sapiens (Linnaeus, 1758)', 'Danio rerio (Hamilton, 1822)',
];

describe('forms that name no person do not route a numbered paper author-year', () => {
  for (const f of FORMS) {
    it(`six times ${f}`, () => expect(detectCitationStyle(paper(Array(6).fill(f))).paradigm).toBe('numeric'));
  }
  it('all of them mixed', () => expect(detectCitationStyle(paper(FORMS)).paradigm).toBe('numeric'));
  it('control: six person citations still route it author-year', () => {
    const persons = ['(Lee, 2001)', '(Kim, 2003)', '(Park, 2005)', '(Choi, 2007)', '(Lim, 2009)', '(Han, 2011)'];
    expect(detectCitationStyle(paper(persons)).paradigm).toBe('author-year');
  });
  it('control: an author-year paper with the same forms stays author-year', () => {
    expect(detectCitationStyle(paper(FORMS, false)).paradigm).toBe('author-year');
  });
});
