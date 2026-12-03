/**
 * d-c7e597: the journal locator (source, volume, issue, pages / article number) is read in every
 * reference style. Before 0.7.92 each style parser knew one shape only (APA: "45(2), 1-9" with an
 * issue; Vancouver: "2020;45(2):1-9" with an issue), so volume and pages were empty for most
 * references (JATS gold: volume 9.4%, first page 9.7%). One test per field per shape; the
 * negative cases pin what must stay empty. All entries are invented.
 */
import { describe, it, expect } from '@jest/globals';
import { parseReferences } from '../src/referenceParser.js';
import type { CitationStyleType } from '../src/types.js';

function one(entry: string, style: CitationStyleType) {
  const refs = parseReferences(`Body text.\n\nReferences\n\n${entry}\n`, style);
  expect(refs).toHaveLength(1);
  return refs[0];
}

describe('APA / Harvard comma locator', () => {
  it('volume and pages with no issue', () => {
    const r = one('Akers, H. (1974). A new look at model identification. IEEE Trans. Autom. Control, 19, 716–723. https://doi.org/10.1109/tac.1974.1', 'apa');
    expect(r.volume).toBe('19');
    expect(r.issue).toBeUndefined();
    expect(r.pages).toBe('716–723');
    expect(r.source).toBe('IEEE Trans. Autom. Control');
  });
  it('volume, issue and an e-number article id', () => {
    const r = one('Valdo, B., et al. (2015). What it takes to be a microbe? The core genome updated. PLoS One, 10(5), e0126468. https://doi.org/10.1371/x', 'harvard');
    expect(r.volume).toBe('10');
    expect(r.issue).toBe('5');
    expect(r.pages).toBe('e0126468');
    expect(r.source).toBe('PLoS One');
  });
  it('a lettered article id and a letter-number issue', () => {
    const r = one('Kane, M., & Furo, M. (2017). KEGG-like resources: new perspectives on pathways. Nucleic Acids Res, 45(D1), D353–D361.', 'apa');
    expect(r.volume).toBe('45');
    expect(r.issue).toBe('D1');
    expect(r.pages).toBe('D353–D361');
  });
  it('a word-prefixed article id', () => {
    const r = one('Vince, A. T. (2017). Genomic characterisation of waterline isolates. FEMS Microbiol Ecol, 93, fix106. https://doi.org/10.1093/x', 'apa');
    expect(r.volume).toBe('93');
    expect(r.pages).toBe('fix106');
  });
  it('volume and issue with no pages', () => {
    const r = one('Brown, A. (2020). Something about timing. Journal of Timing, 12(3). https://doi.org/10.1/x', 'apa');
    expect(r.volume).toBe('12');
    expect(r.issue).toBe('3');
    expect(r.pages).toBeUndefined();
  });
  it('the existing issue form keeps working', () => {
    const r = one('Smith, J. A. (2020). Title of the work. Journal of Things, 45(2), 123-145.', 'apa');
    expect([r.volume, r.issue, r.pages]).toEqual(['45', '2', '123-145']);
    expect(r.source).toBe('Journal of Things');
  });
  it('a number inside the title is not the locator', () => {
    const r = one('Jones, B. (2019). Trimming epitopes to 8–9 residues in 2, 3 or 4 steps. Oxford University Press.', 'apa');
    expect(r.volume).toBeUndefined();
    expect(r.pages).toBeUndefined();
  });
  it('a book has no locator', () => {
    const r = one('Kahn, D. (2011). Thinking, fast and slow. Farrar, Straus and Giroux.', 'apa');
    expect(r.volume).toBeUndefined();
    expect(r.pages).toBeUndefined();
  });
  it('numbers after the DOI are not the locator', () => {
    const r = one('Madd, D. R. (1997). Nexus: an extensible file format. Systematic Biology. https://doi.org/10.1093/sysbio/46.4.590, 46, 590', 'apa');
    expect(r.volume).toBeUndefined();
  });
});

describe('Vancouver / AMA semicolon locator', () => {
  it('volume and pages with no issue', () => {
    const r = one('1. Kass P, Matt C. Promises and pitfalls of classifiers. Frontiers in Psychiatry. 2016;7:177. doi:10.3389/x', 'vancouver');
    expect(r.volume).toBe('7');
    expect(r.issue).toBeUndefined();
    expect(r.pages).toBe('177');
    expect(r.source).toBe('Frontiers in Psychiatry');
  });
  it('a short page range', () => {
    const r = one('1. York IA, Chang SC, et al. The aminopeptidase trims epitopes to 8–9 residues. Nat Immunol. 2002;3:1177–84. doi:10.1038/x', 'ama');
    expect(r.volume).toBe('3');
    expect(r.pages).toBe('1177–84');
    expect(r.source).toBe('Nat Immunol');
  });
  it('a month between year and volume', () => {
    const r = one('1. Mene L, Cici S. NETosis and high glucose. Acta Diabetol. 2015 Jun;52(3):497–503.', 'vancouver');
    expect([r.volume, r.issue, r.pages]).toEqual(['52', '3', '497–503']);
  });
  it('a volume with no pages', () => {
    const r = one('1. Hall K. Coding the genome. Genome Res. 2019;29.', 'ama');
    expect(r.volume).toBe('29');
    expect(r.pages).toBeUndefined();
  });
});

describe('ASA / Chicago colon locator', () => {
  it('volume, lettered issue and pages', () => {
    const r = one('Gene Ontology Consortium. 2018. The Gene Ontology resource: twenty years on. Nucleic Acids Res. 47(D1):D330–D338.', 'asa');
    expect([r.volume, r.issue, r.pages]).toEqual(['47', 'D1', 'D330–D338']);
  });
  it('volume and pages with no issue', () => {
    const r = one('Bello, Luiz. 2014. Status and power in groups. American Sociological Review 79:330–51.', 'asa');
    expect(r.volume).toBe('79');
    expect(r.pages).toBe('330–51');
  });
});

describe('Nature / Science locator', () => {
  it('Nature: volume, pages (year)', () => {
    const r = one('1. LeCun, Y., Bengio, Y. & Hinton, G. Deep learning. Nature 521, 436–444 (2015).', 'nature');
    expect(r.volume).toBe('521');
    expect(r.pages).toBe('436–444');
  });
  it('Science: volume, first page (year)', () => {
    const r = one('1. J. P. A. Ionides, Why most findings are false. PLOS Med. 2, e124 (2005).', 'nature');
    expect(r.volume).toBe('2');
    expect(r.pages).toBe('e124');
  });
});

describe('IEEE locator', () => {
  it('vol., no., pp.', () => {
    const r = one('[1] J. A. Smith, "A title," IEEE Trans. Things, vol. 19, no. 6, pp. 716–723, 1974.', 'ieee');
    expect([r.volume, r.issue, r.pages]).toEqual(['19', '6', '716–723']);
  });
  it('vol. and an article number', () => {
    const r = one('[1] J. A. Smith, "A title," IEEE Access, vol. 8, Art. no. 12345, 2020.', 'ieee');
    expect(r.volume).toBe('8');
    expect(r.pages).toBe('12345');
  });
});

describe('locator shapes found on the JATS gold after the first pass', () => {
  it('volume only, before the DOI', () => {
    const r = one('Moff, T. E. (2020). Research to accelerate a translation agenda. Ageing Research Reviews, 63. https://doi.org/10.1016/j.arr.2020.1', 'apa');
    expect(r.volume).toBe('63');
    expect(r.pages).toBeUndefined();
  });
  it('a page range with a supplement suffix (".e5", " e6")', () => {
    expect(one('1. Bald AG, Riv J. Boron-based inhibitors. Cell Chem. Biol. 2017;24:1321–1335.e5. doi:10.1016/x', 'vancouver').pages).toBe('1321–1335.e5');
    expect(one('1. Burr AL, Spar EJ. Combination blockade. Cell Rep. 2019;28:2140–55 e6. doi:10.1016/x', 'ama').pages).toBe('2140–55e6');
  });
  it('a volume that equals the year', () => {
    const r = one('1. Abdu MA, DeFr RA. Pathogenesis of insulin resistance. J. Biomed. Biotechnol. 2010;2010:476279. doi:10.1155/x', 'vancouver');
    expect(r.volume).toBe('2010');
    expect(r.pages).toBe('476279');
  });
  it('an issue with an underscore, a volume range, dotted and lettered article ids', () => {
    const a = one('1. Cluf LE. Medical aspects of convalescence. Rev Infect Dis. 1991;13(Supplement_1):S138–S40. doi:10.1093/x', 'vancouver');
    expect([a.volume, a.issue, a.pages]).toEqual(['13', 'Supplement_1', 'S138–S40']);
    expect(one('1. Band BAM, et al. Particulate matter in a megacity. Sci. Total Environ. 2014;473–474:77–87. doi:10.1016/x', 'ama').volume).toBe('473–474');
    expect(one('1. Naba A, et al. The matrisome defined by proteomics. Mol. Cell Proteom. 2012;11:M111.014647. doi:10.1074/x', 'ama').pages).toBe('M111.014647');
    expect(one('1. Tiej J, et al. Circulating tumour DNA detects residual disease. Sci. Transl. Med. 2016;8:346ra392. doi:10.1126/x', 'ama').pages).toBe('346ra392');
  });
  it('a semicolon locator with the year missing', () => {
    const refs = parseReferences(`Body.

References

1. Kakl L, Gatt KC, et al. Loss of class-I alleles in cancer. Int J Cancer. ;51:379–85. doi:10.1002/ijc.2910510308
2. Hall K. Coding the genome. Genome Res. 2019;29:1-9.
`, 'ama');
    const r = refs[0];
    expect(r.volume).toBe('51');
    expect(r.pages).toBe('379–85');
  });
  it('numbers inside the DOI are never the locator', () => {
    const r = one("O'Sull, B. P., & Free, S. D. (2009). Cystic fibrosis. Lancet, 373, 1891–1904. https://doi.org/10.1016/S0140-6736(09)60327-5", 'harvard');
    expect([r.volume, r.issue, r.pages]).toEqual(['373', undefined, '1891–1904']);
  });
});

describe('a DOI printed without a doi: or URL prefix', () => {
  it('after the pages, separated by a space', () => {
    expect(one('Wrig, C. D. (2013). Meal consumption in a desert lizard. Journal of Experimental Biology, 216, 1439–1447. 10.1242/jeb.080895', 'apa').doi).toBe('10.1242/jeb.080895');
  });
  it('after a semicolon', () => {
    expect(one('Taka, H. (2019). Functional diversity. In A. Ash (Ed.), Microbial diversity (pp. 427–449). Elsevier; 10.1016/B978-0-12-814849-5.00024-1', 'apa').doi).toBe('10.1016/B978-0-12-814849-5.00024-1');
  });
  it('glued to the journal name', () => {
    expect(one('1. Zhou, B. et al. A reader protein suppresses steatosis. Hepatology10.1002/hep.31220 (2020).', 'nature').doi).toBe('10.1002/hep.31220');
  });
  it('glued to a PubMed id before it, and a PMC id after it', () => {
    const r = one('Seem T. 2014. Prokka: rapid genome annotation. Bioinformatics 30(14):2068–2069.2464206310.1093/bioinformatics/btu153PMC1234567', 'asa');
    expect(r.doi).toBe('10.1093/bioinformatics/btu153');
  });
  it('printed twice, glued', () => {
    expect(one('1. Zhuo T, Huan S. Distance teaching during the epidemic. Telemed J E Health. 2020. 10.1089/tmj.2020.0079.10.1089/tmj.2020.007932271650', 'vancouver').doi).toBe('10.1089/tmj.2020.0079');
    expect(one('1. Hoek L, Pyrc K. A new human coronavirus. Nat Med 2004;10(4):368–373. https://doi.org/10.1038/nm1024.10.1038/nm1024PMC709578915034574', 'vancouver').doi).toBe('10.1038/nm1024');
  });
  it('a number like 10.5 in a title is not a DOI', () => {
    expect(one('Smit, J. (2020). Effects of 10.5 hours of sleep. Journal of Sleep, 3, 1-9.', 'apa').doi).toBeUndefined();
  });
});
