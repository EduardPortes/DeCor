import { inject, Injectable } from '@angular/core';
import { PACKS } from '../core/packs';
import { canonicalReference, formatReference, parseReference, Reference } from '../core/reference';
import { BibleError, BibleSource, Passage, Translation } from '../data/bible-source';
import { VerseStore } from '../data/verse-store';
import { NewVerse, Verses } from './verses';

// As telas não importam `data/`: o que elas precisam do contrato passa por aqui.
export type { Passage, Translation };

export interface PackVerse {
  reference: string;
  added: boolean;
}

/** Quantos textos são pedidos à API.Bible ao mesmo tempo. */
const CONCURRENT_REQUESTS = 4;

/** Os pacotes por tema e a busca de versículos na tradução escolhida. */
@Injectable({ providedIn: 'root' })
export class PackCatalog {
  private readonly store = inject(VerseStore);
  private readonly bible = inject(BibleSource);
  private readonly saved = inject(Verses);

  translations(): Promise<Translation[]> {
    return this.bible.translations();
  }

  /** A escolhida ou, se a chave não a oferece, a primeira; `null` quando não há nenhuma. */
  async selectedTranslation(): Promise<Translation | null> {
    const [translations, { translationId }] = await Promise.all([
      this.bible.translations(),
      this.store.loadSettings(),
    ]);
    return translations.find(({ id }) => id === translationId) ?? translations[0] ?? null;
  }

  async selectTranslation(id: string): Promise<void> {
    await this.store.saveSettings({ ...(await this.store.loadSettings()), translationId: id });
  }

  /** Funciona sem rede e sem chave: sem saber a tradução, compara só a referência. */
  async open(packId: string): Promise<PackVerse[]> {
    const pack = PACKS.find(({ id }) => id === packId);
    if (!pack) throw new Error(`Pacote desconhecido: ${packId}`);
    const translation = await this.selectedTranslation().catch((error: unknown) => {
      if (error instanceof BibleError) return null;
      throw error;
    });
    const added = await this.addedReferences(translation && labelOf(translation));
    return pack.references.map((reference) => ({ reference, added: added.has(reference) }));
  }

  async books(): Promise<{ book: string; chapters: number[] }[]> {
    return this.bible.books((await this.translation()).id);
  }

  async verses(book: string, chapter: number): Promise<number[]> {
    return this.bible.verses((await this.translation()).id, book, chapter);
  }

  async passage(ref: Reference): Promise<Passage> {
    return this.bible.passage((await this.translation()).id, ref);
  }

  /**
   * Salva tudo ou nada, na ordem recebida, o que ainda não está na lista. Só busca os textos que
   * não vierem em `known`, por referência, ou que forem de outra tradução.
   */
  async add(
    references: string[],
    now: Date,
    known: ReadonlyMap<string, Passage> = new Map(),
  ): Promise<{ added: number; skipped: number }> {
    const parsed = references.map(parse);
    const translation = await this.translation();
    const label = labelOf(translation);
    const saved = await this.addedReferences(label);
    const missing = new Map(
      parsed.map((ref) => [formatReference(ref), ref] as const).filter(([key]) => !saved.has(key)),
    );

    const items = await mapConcurrently(
      [...missing],
      CONCURRENT_REQUESTS,
      async ([reference, ref]): Promise<NewVerse> => {
        const read = known.get(reference);
        const { text, source } =
          read?.source.translationId === translation.id
            ? read
            : await this.bible.passage(translation.id, ref);
        return { reference, translation: label, text, source };
      },
    );

    const { added } = await this.saved.add(items, now);
    return { added, skipped: references.length - added };
  }

  private async translation(): Promise<Translation> {
    const translation = await this.selectedTranslation();
    if (!translation) throw new BibleError('no-translation');
    return translation;
  }

  /** As referências já na lista; `null` vale para qualquer tradução. */
  private async addedReferences(translation: string | null): Promise<Set<string>> {
    const entries = await this.saved.list();
    return new Set(
      entries
        .filter(({ verse }) => translation === null || verse.translation === translation)
        .map(({ verse }) => canonicalReference(verse.reference)),
    );
  }
}

/** Como a tradução é guardada no versículo. */
function labelOf({ abbreviation, name }: Translation): string {
  return (abbreviation || name).trim();
}

/** Uma referência que não se entende é erro de quem chamou. */
function parse(reference: string): Reference {
  const parsed = parseReference(reference);
  if (!parsed) throw new Error(`Referência inválida: ${reference}`);
  return parsed;
}

/** Como `Promise.all`, com no máximo `limit` por vez; depois de uma falha não começa outro. */
async function mapConcurrently<T, R>(
  items: T[],
  limit: number,
  map: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  let failed = false;
  const work = async () => {
    while (!failed && next < items.length) {
      const index = next++;
      try {
        results[index] = await map(items[index]);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: limit }, work));
  return results;
}
