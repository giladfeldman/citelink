/**
 * The surname "See" is not the lead-in "see" (full-corpus comparison, 0.7.91). Stripping a
 * lead-in from a bundle member removed a leading "See" author, so "(e.g., See et al., 2011;
 * ...)" lost its first citation. Class: "See" after "e.g.,", after "see", after "see,", as the
 * first or a later member, with et al., with co-authors, with a year-suffix letter; in the APA
 * and Harvard readers. Controls: a real lead-in before another surname is still stripped.
 * Invented co-authors and contexts.
 */
import { describe, it, expect } from '@jest/globals';
import { detectCitations } from '../src/citationDetector.js';
import { detectHarvardCitations } from '../src/harvardCitationDetector.js';

const keys = (cs: ReturnType<typeof detectCitations>) =>
  cs.map((c) => `${c.authors.filter((a) => !a.isEtAl).map((a) => a.normalized).join('+')}|${c.year}`);

describe('apa: the surname See survives lead-in stripping', () => {
  it.each([
    ['x (e.g., See et al., 2011; Orvik & Belcan, 2009) y', ['see|2011', 'orvik+belcan|2009']],
    ['x (e.g., See et al., 2008; See et al., 2013) y', ['see|2008', 'see|2013']],
    ['x (or perceived; see See et al., 2008) y', ['see|2008']],
    ['x (e.g., See, Dravet, & Hessel, 2013a; See, Pirlo, Quandt, et al., 2013) y', ['see+dravet+hessel|2013', 'see+pirlo+quandt|2013']],
    ['x (for reviews see, See, Rasko, & Talmer, 2017; Ussing, 1995) y', ['see+rasko+talmer|2017', 'ussing|1995']],
  ])('%s', (t, want) => {
    expect(keys(detectCitations(t))).toEqual(want);
  });
  it.each([
    ['x (see Lee, 2001) y', ['lee|2001']],
    ['x (see, e.g., Lee, 2001; Kim, 2003) y', ['lee|2001', 'kim|2003']],
    ['x (e.g., see Lee, 2001) y', ['lee|2001']],
  ])('control: %s', (t, want) => {
    expect(keys(detectCitations(t))).toEqual(want);
  });
});

describe('harvard: the surname See survives lead-in stripping', () => {
  it.each([
    ['x (e.g. See et al. 2011; Orvik 2009) y', ['see|2011', 'orvik|2009']],
    ['x (e.g. See et al. 2008; See et al. 2013) y', ['see|2008', 'see|2013']],
  ])('%s', (t, want) => {
    expect(keys(detectHarvardCitations(t))).toEqual(want);
  });
  it.each([
    ['x (see Lee 2001) y', ['lee|2001']],
    ['x (see e.g. Lee 2001; Kim 2003) y', ['lee|2001', 'kim|2003']],
  ])('control: %s', (t, want) => {
    expect(keys(detectHarvardCitations(t))).toEqual(want);
  });
});

describe('harvard: See is a surname in every reader path, as in APA', () => {
  it.each([
    ['x (See et al. 2011; Orvik 2009) y', ['see|2011', 'orvik|2009']],
    ['x (See, 2011) y', ['see|2011']],
    ['As See et al. (2008) showed, x', ['see|2008']],
    ['See and Petty (2013) showed x', ['see+petty|2013']],
    ['See (2011) showed x', ['see|2011']],
  ])('%s', (t, want) => {
    expect(keys(detectHarvardCitations(t))).toEqual(want);
  });
  it.each([
    ['x (see Lee 2001) y', ['lee|2001']],
    ['x (See Lee 2001) y', ['lee|2001']],
    ['As we see (2001) x', []],
    // A lone See before a bare year stays out: "see 2011" can point at a year, not an author.
    ['x (See 2011) y', []],
  ])('control: %s', (t, want) => {
    expect(keys(detectHarvardCitations(t))).toEqual(want);
  });
});

describe('"See, Name, year" is the lead-in "see," before one author (consult 2026-12-03, round 3)', () => {
  it.each([
    ['apa', 'x (See, Lee, 2001; Kim, 2005) y', ['lee|2001', 'kim|2005']],
    ['apa', 'x (See, Lee, 2001) y', ['lee|2001']],
    ['harvard', 'x (See, Lee 2001; Kim 2005) y', ['lee|2001', 'kim|2005']],
    ['harvard', 'x (See, Lee 2001) y', ['lee|2001']],
    // controls: the surname See with a co-author list
    ['apa', 'x (Kim, 2004; See, Valenti, et al., 2013) y', ['kim|2004', 'see+valenti|2013']],
    ['apa', 'x (See, Rasko, & Talmer, 2017) y', ['see+rasko+talmer|2017']],
    ['harvard', 'x (See, Rasko, & Talmer 2017) y', ['see+rasko+talmer|2017']],
    // ambiguous without a serial comma: read as the lead-in "see," (the Harvard reader)
    ['harvard', 'x (See, Lee & Kim 2001) y', ['lee+kim|2001']],
  ])('%s: %s', (d, t, want) => {
    const detect = d === 'apa' ? detectCitations : detectHarvardCitations;
    expect(keys(detect(t))).toEqual(want);
  });
});
