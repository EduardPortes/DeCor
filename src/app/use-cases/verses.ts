import { inject, Injectable } from '@angular/core';
import { newProgress } from '../core/memorizer';
import { Entry, Verse, VerseSource } from '../core/model';
import { canonicalReference } from '../core/reference';
import { VerseStore } from '../data/verse-store';

export interface NewVerse {
  reference: string;
  translation: string;
  text: string;
  source?: VerseSource;
}

@Injectable({ providedIn: 'root' })
export class Verses {
  private readonly store = inject(VerseStore);

  list(): Promise<Entry[]> {
    return this.store.listEntries();
  }

  get(id: string): Promise<Entry | null> {
    return this.store.getEntry(id);
  }

  /** Salva tudo ou nada; `skipped` conta os que já existiam com a mesma referência e tradução. */
  async add(items: NewVerse[], now: Date): Promise<{ added: number; skipped: number }> {
    const trimmed = items.map(trim);
    if (trimmed.some(({ reference, text }) => !reference || !text)) {
      throw new Error('Preencha a referência e o texto.');
    }

    const known = new Set((await this.store.listEntries()).map(({ verse }) => keyOf(verse)));
    const entries: Entry[] = [];
    trimmed.forEach((item, index) => {
      const key = keyOf(item);
      if (known.has(key)) return;
      known.add(key);
      entries.push(newEntry(item, now, index));
    });

    if (entries.length > 0) await this.store.saveEntries(entries);
    return { added: entries.length, skipped: items.length - entries.length };
  }
}

function trim(item: NewVerse): NewVerse {
  const { reference, translation, text } = item;
  return {
    ...item,
    reference: canonicalReference(reference),
    translation: translation.trim(),
    text: text.trim(),
  };
}

function keyOf({ reference, translation }: NewVerse | Verse): string {
  return JSON.stringify([canonicalReference(reference), translation]);
}

/** A posição na lista vira milissegundos em `createdAt`, o que mantém a ordem recebida. */
function newEntry(item: NewVerse, now: Date, index: number): Entry {
  const createdAt = new Date(now.getTime() + index).toISOString();
  const verse: Verse = {
    ...item,
    id: crypto.randomUUID(),
    createdAt,
    updatedAt: createdAt,
    deletedAt: null,
  };
  return { verse, progress: newProgress(verse.id, now) };
}
