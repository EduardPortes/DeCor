import { BOOKS, findBook } from './books';

export interface Reference {
  book: string; // código USFM
  chapter: number;
  from: number;
  to: number;
}

// livro, capítulo, ':' ou '.', versículo e, se houver, o último do intervalo
const PATTERN = /^(.+?)\.?\s*(\d+)\s*[:.]\s*(\d+)(?:\s*[-–—]\s*(\d+))?$/;

/** Não confere se o capítulo e o versículo existem: só o texto bíblico sabe. */
export function parseReference(input: string): Reference | null {
  const match = PATTERN.exec(input.trim());
  if (!match) return null;
  const [, name, chapterText, fromText, toText = fromText] = match;
  const book = findBook(name);
  const chapter = Number(chapterText);
  const from = Number(fromText);
  const to = Number(toText);
  if (!book || chapter < 1 || from < 1 || to < from) return null;
  return { book: book.code, chapter, from, to };
}

/** O mesmo formato para "Jo 3.16" e "João 3:16"; o que não se entende fica como veio. */
export function canonicalReference(input: string): string {
  const parsed = parseReference(input);
  return parsed ? formatReference(parsed) : input.trim();
}

export function formatReference({ book, chapter, from, to }: Reference): string {
  const found = BOOKS.find((b) => b.code === book);
  if (!found) throw new Error(`Livro desconhecido: ${book}`);
  const verses = from === to ? `${from}` : `${from}-${to}`;
  return `${found.name} ${chapter}:${verses}`;
}
