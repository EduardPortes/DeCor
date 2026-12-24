import { BOOKS, findBook, searchBooks } from './books';

const names = (query: string) => searchBooks(query).map((book) => book.name);
const distinct = (values: string[]) => new Set(values).size;

describe('BOOKS', () => {
  it('tem 66 livros com códigos, nomes e abreviações distintos', () => {
    expect(BOOKS).toHaveLength(66);
    expect(distinct(BOOKS.map((b) => b.code))).toBe(66);
    expect(distinct(BOOKS.map((b) => b.name))).toBe(66);
    expect(distinct(BOOKS.map((b) => b.abbreviation))).toBe(66);
  });

  // a importação da Bíblia associa os livros pela posição
  it('mantém os 66 códigos na ordem exata', () => {
    expect(BOOKS.map((b) => b.code).join(' ')).toBe(
      'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV',
    );
  });

  it('segue a ordem canônica, com o Antigo Testamento nos 39 primeiros', () => {
    expect(BOOKS[0]).toEqual({ code: 'GEN', name: 'Gênesis', abbreviation: 'Gn' });
    expect(BOOKS[38]).toEqual({ code: 'MAL', name: 'Malaquias', abbreviation: 'Ml' });
    expect(BOOKS[39]).toEqual({ code: 'MAT', name: 'Mateus', abbreviation: 'Mt' });
    expect(BOOKS[65]).toEqual({ code: 'REV', name: 'Apocalipse', abbreviation: 'Ap' });
  });
});

describe('findBook', () => {
  it('encontra cada livro pelo nome e pela abreviação', () => {
    for (const book of BOOKS) {
      expect(findBook(book.name)).toBe(book);
      expect(findBook(book.abbreviation)).toBe(book);
    }
  });

  it('não aceita só o começo do nome', () => {
    expect(findBook('Gên')).toBeUndefined();
  });
});

describe('searchBooks', () => {
  it('devolve os 66 quando a busca está vazia', () => {
    expect(searchBooks('')).toEqual(BOOKS);
    expect(searchBooks('  ')).toEqual(BOOKS);
  });

  it('ignora acentos, maiúsculas e espaços', () => {
    const corinthians = ['1 Coríntios', '2 Coríntios'];
    expect(names('cor')).toEqual(corinthians);
    expect(names('CORÍNTIOS')).toEqual(corinthians);
    expect(names('1co')).toEqual(['1 Coríntios']);
    expect(names(' 1 Co ')).toEqual(['1 Coríntios']);
    expect(names('Gênesis'.normalize('NFD'))).toEqual(['Gênesis']);
  });

  it('procura no começo de qualquer palavra do nome, não no meio', () => {
    expect(names('canticos')).toEqual(['Cântico dos Cânticos']);
    expect(names('dos can')).toEqual(['Cântico dos Cânticos']);
    expect(names('intios')).toEqual([]);
  });

  it('procura também nos nomes alternativos, sem repetir o livro', () => {
    expect(names('cantares')).toEqual(['Cântico dos Cânticos']);
    expect(names('atos dos apostolos')).toEqual(['Atos']);
    expect(names('APÓSTOLOS')).toEqual(['Atos']);
    expect(names('jeremias')).toEqual(['Jeremias', 'Lamentações']);
    expect(names('cânticos')).toEqual(['Cântico dos Cânticos']);
    expect(names('salmo')).toEqual(['Salmos']);
  });

  it('procura no começo da abreviação', () => {
    expect(names('fp')).toEqual(['Filipenses']);
    expect(names('1r')).toEqual(['1 Reis']);
  });

  it('traz primeiro a abreviação exata e mantém a ordem canônica no resto', () => {
    expect(names('jo')).toEqual([
      'Jó',
      'João',
      'Josué',
      'Joel',
      'Jonas',
      '1 João',
      '2 João',
      '3 João',
    ]);
    expect(names('am')).toEqual(['Amós']);
    expect(names('ec')[0]).toBe('Eclesiastes');
    expect(names('mc')).toEqual(['Marcos']);
    expect(names('e').slice(0, 3)).toEqual(['Êxodo', 'Esdras', 'Ester']);
    expect(names('at')[0]).toBe('Atos');
  });

  it('não muda BOOKS quando quem chamou altera a lista', () => {
    searchBooks('').pop();
    expect(BOOKS).toHaveLength(66);
  });
});
