/**
 * Royal Society style (authors, year, title) with a stop after the year (0.7.96).
 *
 * Mechanism: the reader for "Surname AB. 2002 Title" knew the year only when a space followed it.
 * With a stop ("Walankiewicz W. 2002. Breeding losses ...") the authors ran on to the year, so the
 * surname was read as "Walankiewicz W. 2002". The same blind spot sat in the step that rejoins a
 * wrapped numbered entry: a year glued to its surname ("Hadfield2010") was no year to it, so that
 * entry was joined to the one before.
 *
 * The grid renders every author shape the reader knows with the year bare and with a stop, in a
 * numbered list after a person entry and after an organisation entry, and asks for each entry's
 * authors, year and title.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';

const SHAPES: [string, string, string][] = [
  // name, entry with {Y} for the year form, expected authors|year|title
  ['one person', 'Walankiewicz W. 2002{Y} Breeding losses in the collared flycatcher. Acta Ornithol. 37, 21-26.', 'Walankiewicz|2002|Breeding losses in the collared flycatcher'],
  ['two persons', 'Laidre ME, Vermeij GJ. 2012{Y} Homes for hermits. J. Zool. 288, 33-40.', 'Laidre;Vermeij|2012|Homes for hermits'],
  ['et al', 'Hou K et al. 2022{Y} A title here. Nature 1, 2-3.', 'Hou|2022|A title here'],
  ['organisation', 'World Health Organization. 2019{Y} Global report on things. Geneva: WHO.', 'World Health Organization|2019|Global report on things'],
  ['name suffix', 'Smith Jr. 2001{Y} Some title. J. Foo 1, 2.', 'Smith|2001|Some title'],
  ['surname glued to its year', 'Hadfield2010{Y} MCMCglmm: methods for models. J. Stat. Softw. 33, 1-22.', 'Hadfield|2010|MCMCglmm: methods for models'],
];
const BEFORE: Record<string, [string, string]> = {
  person: ['Kass RE. 1995 Bayes factors. J. Am. Stat. Assoc. 90, 773-795.', 'Kass|1995|Bayes factors'],
  organisation: ['United Nations. 2015 Global goals report. New York: UN.', 'United Nations|2015|Global goals report'],
};

const cells: [string, string, string][] = [];
for (const [name] of SHAPES) for (const y of ['bare', 'stop']) for (const b of Object.keys(BEFORE)) cells.push([name, y, b]);

const read = (body: string) =>
  parseReferences(`References\n${body}\n`, 'vancouver').map(
    (r) => `${r.authors.map((a) => a.lastName).join(';')}|${r.year}|${r.title}`,
  );

describe('authors, year, title: every author shape, year bare or stopped', () => {
  it.each(cells)('%s, year %s, after a %s entry', (name, y, b) => {
    const [, entry, want] = SHAPES.find((s) => s[0] === name)!;
    const [before, beforeWant] = BEFORE[b];
    const body = [before, entry.replace('{Y}', y === 'stop' ? '.' : ''), 'Lee K. 2019 Foo bar. Nat. 4, 5.']
      .map((e, i) => `${i + 1}. ${e}`)
      .join('\n');
    expect(read(body)).toEqual([beforeWant, want, 'Lee|2019|Foo bar']);
  });
});

describe('controls: the Vancouver shape with the year after the journal is unchanged', () => {
  it.each([
    ['Lee K. Foo bar study. Nat. 2019;4:5.', 'Lee|2019|Foo bar study'],
    ['Kim J. Title of book. Oxford University Press. 2018. 300 p.', 'Kim|2018|Title of book'],
  ])('%s', (entry, want) => {
    expect(read(`1. ${entry}\n2. Kass RE. 1995 Bayes factors. J. Am. Stat. Assoc. 90, 773-795.`)).toEqual([
      want,
      'Kass|1995|Bayes factors',
    ]);
  });

  it('a wrapped numbered entry is still joined to its journal', () => {
    const got = parseReferences(
      'References\n3. Schlegel RJ, Hicks JA. Feeling like you know who you are: meaning in life. Personal.\n4. Soc. Psychol. Bull. 37, 745-756.\n5. Kass RE. 1995 Bayes factors. J. Am. Stat. Assoc. 90, 773-795.\n',
      'vancouver',
    );
    expect(got.map((r) => r.firstAuthorLastName)).toEqual(['Schlegel', 'Kass']);
  });
});
