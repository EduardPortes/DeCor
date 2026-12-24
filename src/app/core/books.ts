export interface Book {
  code: string; // USFM
  name: string;
  abbreviation: string;
}

// código, abreviação, nome e outros nomes aceitos, em ordem canônica
const TABLE: readonly (readonly [string, string, string, ...string[]])[] = [
  ['GEN', 'Gn', 'Gênesis'],
  ['EXO', 'Êx', 'Êxodo'],
  ['LEV', 'Lv', 'Levítico'],
  ['NUM', 'Nm', 'Números'],
  ['DEU', 'Dt', 'Deuteronômio'],
  ['JOS', 'Js', 'Josué'],
  ['JDG', 'Jz', 'Juízes'],
  ['RUT', 'Rt', 'Rute'],
  ['1SA', '1Sm', '1 Samuel'],
  ['2SA', '2Sm', '2 Samuel'],
  ['1KI', '1Rs', '1 Reis'],
  ['2KI', '2Rs', '2 Reis'],
  ['1CH', '1Cr', '1 Crônicas'],
  ['2CH', '2Cr', '2 Crônicas'],
  ['EZR', 'Ed', 'Esdras'],
  ['NEH', 'Ne', 'Neemias'],
  ['EST', 'Et', 'Ester'],
  ['JOB', 'Jó', 'Jó'],
  ['PSA', 'Sl', 'Salmos', 'Salmo'],
  ['PRO', 'Pv', 'Provérbios'],
  ['ECC', 'Ec', 'Eclesiastes'],
  ['SNG', 'Ct', 'Cântico dos Cânticos', 'Cantares', 'Cânticos'],
  ['ISA', 'Is', 'Isaías'],
  ['JER', 'Jr', 'Jeremias'],
  ['LAM', 'Lm', 'Lamentações', 'Lamentações de Jeremias'],
  ['EZK', 'Ez', 'Ezequiel'],
  ['DAN', 'Dn', 'Daniel'],
  ['HOS', 'Os', 'Oseias'],
  ['JOL', 'Jl', 'Joel'],
  ['AMO', 'Am', 'Amós'],
  ['OBA', 'Ob', 'Obadias'],
  ['JON', 'Jn', 'Jonas'],
  ['MIC', 'Mq', 'Miqueias'],
  ['NAM', 'Na', 'Naum'],
  ['HAB', 'Hc', 'Habacuque'],
  ['ZEP', 'Sf', 'Sofonias'],
  ['HAG', 'Ag', 'Ageu'],
  ['ZEC', 'Zc', 'Zacarias'],
  ['MAL', 'Ml', 'Malaquias'],
  ['MAT', 'Mt', 'Mateus'],
  ['MRK', 'Mc', 'Marcos'],
  ['LUK', 'Lc', 'Lucas'],
  ['JHN', 'Jo', 'João'],
  ['ACT', 'At', 'Atos', 'Atos dos Apóstolos'],
  ['ROM', 'Rm', 'Romanos'],
  ['1CO', '1Co', '1 Coríntios'],
  ['2CO', '2Co', '2 Coríntios'],
  ['GAL', 'Gl', 'Gálatas'],
  ['EPH', 'Ef', 'Efésios'],
  ['PHP', 'Fp', 'Filipenses'],
  ['COL', 'Cl', 'Colossenses'],
  ['1TH', '1Ts', '1 Tessalonicenses'],
  ['2TH', '2Ts', '2 Tessalonicenses'],
  ['1TI', '1Tm', '1 Timóteo'],
  ['2TI', '2Tm', '2 Timóteo'],
  ['TIT', 'Tt', 'Tito'],
  ['PHM', 'Fm', 'Filemom'],
  ['HEB', 'Hb', 'Hebreus'],
  ['JAS', 'Tg', 'Tiago'],
  ['1PE', '1Pe', '1 Pedro'],
  ['2PE', '2Pe', '2 Pedro'],
  ['1JN', '1Jo', '1 João'],
  ['2JN', '2Jo', '2 João'],
  ['3JN', '3Jo', '3 João'],
  ['JUD', 'Jd', 'Judas'],
  ['REV', 'Ap', 'Apocalipse'],
];

export const BOOKS: readonly Book[] = TABLE.map(([code, abbreviation, name]) => ({
  code,
  name,
  abbreviation,
}));

/** Minúsculas, sem espaços e em NFC, para comparar o que foi digitado. */
const toKey = (text: string) => text.normalize('NFC').toLowerCase().replace(/\s+/g, '');
const stripAccents = (key: string) => key.normalize('NFD').replace(/\p{M}/gu, '');
const toPlainKey = (text: string) => stripAccents(toKey(text));

const ENTRIES = TABLE.map(([, abbreviation, name, ...others], i) => {
  const names = [name, ...others];
  return {
    book: BOOKS[i],
    keys: [abbreviation, ...names].map(toKey),
    abbreviation: toPlainKey(abbreviation),
    // cada nome a partir de cada palavra: 'doscanticos', 'canticos'...
    nameStarts: names.flatMap((n) => {
      const words = n.split(' ');
      return words.map((_, start) => toPlainKey(words.slice(start).join('')));
    }),
  };
});

/** O livro com exatamente esse nome ou abreviação. Com acento vale antes: "Jó" não é "Jo". */
export function findBook(text: string): Book | undefined {
  const key = toKey(text);
  const plain = stripAccents(key);
  const entry =
    ENTRIES.find((e) => e.keys.includes(key)) ??
    ENTRIES.find((e) => e.keys.some((k) => stripAccents(k) === plain));
  return entry?.book;
}

/** Busca enquanto se digita: ignora acentos; a abreviação exata vem primeiro. */
export function searchBooks(query: string): Book[] {
  const plain = toPlainKey(query);
  const matches = ENTRIES.filter(
    (e) => e.abbreviation.startsWith(plain) || e.nameStarts.some((s) => s.startsWith(plain)),
  );
  const exact = matches.filter((e) => e.abbreviation === plain);
  const rest = matches.filter((e) => e.abbreviation !== plain);
  return [...exact, ...rest].map((e) => e.book);
}
