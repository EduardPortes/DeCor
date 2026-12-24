import { BOOKS } from '../core/books';
import { VerseSource } from '../core/model';
import { Reference } from '../core/reference';
import { BibleCache } from './bible-cache';
import {
  ApiKeyStore,
  BibleError,
  BibleErrorKind,
  BibleSource,
  Passage,
  Translation,
} from './bible-source';
import { Fums } from './fums';

const BASE = 'https://rest.api.bible/v1';
const TIMEOUT_MS = 15_000;
const TEXT_PARAMS =
  'content-type=text&include-verse-numbers=false&include-titles=false&include-notes=false';
const STATUS_KINDS: Partial<Record<number, BibleErrorKind>> = {
  401: 'invalid-key',
  403: 'forbidden',
  404: 'not-found',
  429: 'limit',
  504: 'offline', // sem rede, o service worker responde assim no lugar do `TypeError`
};

// Só os campos que o app usa.
interface ApiBible {
  id: string;
  name: string;
  nameLocal?: string;
  abbreviation: string;
  abbreviationLocal?: string;
  copyright?: string;
}
interface ApiBook {
  id: string;
  chapters: { number: string }[];
}
interface ApiVerse {
  id: string;
}
interface ApiPassage {
  id: string;
  content: string;
  copyright?: string;
}
interface ApiResponse<T> {
  data: T;
  meta?: { fumsToken?: string };
}

export class ApiBibleSource extends BibleSource {
  constructor(
    private readonly keys: ApiKeyStore,
    private readonly cache: BibleCache,
    private readonly fums: Fums,
  ) {
    super();
  }

  translations(): Promise<Translation[]> {
    return this.cache.read('translations', () => this.fetchTranslations());
  }

  checkKey(key: string): Promise<Translation[]> {
    return this.fetchTranslations(key);
  }

  books(translationId: string): Promise<{ book: string; chapters: number[] }[]> {
    return this.cache.read(`books ${translationId}`, () =>
      this.get<ApiBook[], { book: string; chapters: number[] }[]>(
        `${bible(translationId)}/books?include-chapters=true`,
        ({ data }) => {
          const byCode = new Map(data.map((book) => [book.id, book]));
          return nonEmpty(
            BOOKS.flatMap(({ code }) => {
              const found = byCode.get(code);
              if (!found) return [];
              // Fora ficam os capítulos sem número, como `intro`.
              const chapters = found.chapters
                .filter((chapter) => /^\d+$/.test(chapter.number))
                .map((chapter) => Number(chapter.number));
              return [{ book: code, chapters }];
            }),
          );
        },
      ),
    );
  }

  verses(translationId: string, book: string, chapter: number): Promise<number[]> {
    const chapterId = `${book}.${chapter}`;
    return this.cache.read(`verses ${translationId} ${chapterId}`, () =>
      this.get<ApiVerse[], number[]>(
        `${bible(translationId)}/chapters/${chapterId}/verses`,
        ({ data }) => nonEmpty(data.flatMap(({ id }) => verseNumbers(id))),
      ),
    );
  }

  passage(
    translationId: string,
    { book, chapter, from, to }: Reference,
    options?: { fresh?: boolean },
  ): Promise<Passage> {
    const first = `${book}.${chapter}.${from}`;
    const path = from === to ? `verses/${first}` : `passages/${first}-${book}.${chapter}.${to}`;
    return this.cache.read(
      `passage ${translationId} ${path}`,
      () =>
        this.get<ApiPassage, Passage>(
          `${bible(translationId)}/${path}?${TEXT_PARAMS}`,
          ({ data, meta }) => {
            const text = cleanText(data.content);
            if (!text) throw new BibleError('failed');
            return {
              text,
              copyright: plainText(data.copyright),
              source: {
                translationId,
                passageId: data.id,
                fumsToken: meta?.fumsToken ?? '',
                checkedAt: new Date().toISOString(),
              },
            };
          },
        ),
      options,
    );
  }

  purgeExpired(): Promise<void> {
    return this.cache.purge();
  }

  viewed(source: VerseSource): void {
    this.fums.report(source.fumsToken);
  }

  /** Sem `key`, usa a salva. */
  private fetchTranslations(key?: string): Promise<Translation[]> {
    return this.get<ApiBible[], Translation[]>(
      '/bibles?language=por&include-full-details=true',
      ({ data }) =>
        data.map((bible) => ({
          id: bible.id,
          name: bible.nameLocal || bible.name,
          abbreviation: bible.abbreviationLocal || bible.abbreviation,
          copyright: plainText(bible.copyright),
        })),
      key,
    );
  }

  /**
   * Consulta a API e converte a resposta. Nenhum erro original sai daqui: a mensagem dele
   * poderia citar a chave.
   */
  private async get<D, T>(
    path: string,
    convert: (response: ApiResponse<D>) => T,
    key?: string,
  ): Promise<T> {
    const response = await this.request<ApiResponse<D>>(path, key);
    try {
      return convert(response);
    } catch {
      throw new BibleError('failed'); // formato inesperado
    }
  }

  private async request<T>(path: string, candidate?: string): Promise<T> {
    let key: string | null;
    try {
      key = candidate ?? (await this.keys.load());
    } catch {
      throw new BibleError('failed'); // armazenamento bloqueado
    }
    if (!key) throw new BibleError('no-key');
    let headers: Headers;
    try {
      headers = new Headers({ 'api-key': key });
    } catch {
      // Caracteres que não cabem em um cabeçalho, como aspas curvas coladas junto.
      throw new BibleError('invalid-key');
    }
    if (navigator.onLine === false) throw new BibleError('offline');

    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(`${BASE}${path}`, {
        headers,
        signal: abort.signal,
        cache: 'no-store', // quem guarda é o BibleCache
      });
      if (!response.ok) throw new BibleError(STATUS_KINDS[response.status] ?? 'failed');
      return (await response.json()) as T;
    } catch (error) {
      if (error instanceof BibleError) throw error;
      const offline = !abort.signal.aborted && error instanceof TypeError;
      throw new BibleError(offline ? 'offline' : 'failed');
    } finally {
      clearTimeout(timer);
    }
  }
}

const bible = (translationId: string) => `/bibles/${encodeURIComponent(translationId)}`;

/** Uma tradução sem livros ou um capítulo sem versículos não é resposta que sirva. */
function nonEmpty<T>(list: T[]): T[] {
  if (list.length === 0) throw new BibleError('failed');
  return list;
}

/** 'JHN.3.16' é o 16; 'JHN.3.16-JHN.3.17', unidos pela tradução, são o 16 e o 17. */
function verseNumbers(id: string): number[] {
  const ends = id.split('-').map((part) => Number(/\.(\d+)$/.exec(part)?.[1]));
  const first = ends[0];
  const last = ends[ends.length - 1];
  if (!first || !(last >= first)) return [];
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/** Sem marcas de parágrafo nem números de versículo, com espaços simples. */
function cleanText(content: string): string {
  return content
    .replace(/¶|\[\d+(-\d+)?\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Os créditos podem vir em HTML, ou não vir. */
function plainText(html = ''): string {
  const spaced = html.replace(/<(br|\/p|\/div|\/li|\/h\d)\b[^>]*>/gi, '$& ');
  const { body } = new DOMParser().parseFromString(spaced, 'text/html');
  return (body.textContent ?? '').replace(/\s+/g, ' ').trim();
}
