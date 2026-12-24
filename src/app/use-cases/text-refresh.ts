import { inject, Injectable } from '@angular/core';
import { localDay } from '../core/local-day';
import { Verse, VerseSource } from '../core/model';
import { parseReference, Reference } from '../core/reference';
import { BibleError, BibleSource } from '../data/bible-source';
import { VerseStore } from '../data/verse-store';

// A API.Bible exige conferir o que está salvo pelo menos a cada 30 dias; 25 deixa folga.
const STALE_AFTER_MS = 25 * 24 * 60 * 60 * 1000;
const MAX_PER_DAY = 20;

type ApiVerse = Verse & { source: VerseSource };

/** Confere em segundo plano os textos que vieram da API.Bible. Nunca falha nem avisa. */
@Injectable({ providedIn: 'root' })
export class TextRefresh {
  private readonly store = inject(VerseStore);
  private readonly bible = inject(BibleSource);
  private running = false;
  /** Dia local a que valem `budget` e `done`; ao abrir o app, nenhum. */
  private day: string | null = null;
  /** Quantas consultas ainda cabem hoje nesta abertura. */
  private budget = 0;
  /** Não há mais o que fazer hoje. */
  private done = false;

  /** Uma vez por dia; a interrompida por falta de internet ou de chave pode ser retomada. */
  async run(now: Date): Promise<void> {
    if (this.running) return;
    const today = localDay(now);
    if (today !== this.day) {
      this.day = today;
      this.budget = MAX_PER_DAY;
      this.done = false;
    }
    if (this.done) return;
    this.running = true;
    try {
      void this.bible.purgeExpired();
      this.done = await this.checkStale(now);
    } catch {
      // Falha do banco: fica para a próxima vez.
    } finally {
      this.running = false;
    }
  }

  /** `false` quando vale tentar de novo ainda hoje. */
  private async checkStale(now: Date): Promise<boolean> {
    const stale = (await this.store.listEntries())
      .flatMap(({ verse }) => {
        const { source } = verse;
        const reference = parseReference(verse.reference);
        return source && reference && isStale(source, now)
          ? [{ verse: { ...verse, source }, reference }]
          : [];
      })
      .sort((a, b) => lastTry(a.verse.source).localeCompare(lastTry(b.verse.source)));

    for (const { verse, reference } of stale.slice(0, this.budget)) {
      // Contada antes: o que for interrompido também gastou.
      this.budget--;
      try {
        await this.check(verse, reference, now);
      } catch (error) {
        if (!(error instanceof BibleError)) throw error;
        // Estes valem para qualquer versículo: não adianta seguir.
        if (error.kind === 'limit' || error.kind === 'invalid-key') return true;
        if (error.kind === 'offline') return false;
        if (error.kind === 'no-key') {
          this.budget++; // sem chave, nada foi pedido
          return false;
        }
        // Os outros são só deste: vai para o fim da fila.
        await this.markTried(verse, now);
      }
    }
    return true;
  }

  private async check(verse: ApiVerse, reference: Reference, now: Date): Promise<void> {
    const { text, source } = await this.bible.passage(verse.source.translationId, reference, {
      fresh: true,
    });
    await this.updateUnchanged(verse, (saved) => {
      const updatedAt = text === saved.text ? saved.updatedAt : now.toISOString();
      return { ...saved, text, source, updatedAt };
    });
  }

  private markTried(verse: ApiVerse, now: Date): Promise<void> {
    return this.updateUnchanged(verse, (saved) => ({
      ...saved,
      source: { ...verse.source, triedAt: now.toISOString() },
    }));
  }

  /** O que mudou durante a consulta vale mais que a resposta dela. */
  private updateUnchanged(before: ApiVerse, change: (saved: Verse) => Verse): Promise<void> {
    return this.store.updateVerse(before.id, (saved) =>
      saved.text === before.text && sameSource(saved.source, before.source) ? change(saved) : null,
    );
  }
}

/** A conferência ou a tentativa mais recente. */
function lastTry({ checkedAt, triedAt = '' }: VerseSource): string {
  return triedAt > checkedAt ? triedAt : checkedAt;
}

/** Data ilegível ou no futuro (relógio que mudou) também pede conferência. */
function isStale({ checkedAt }: VerseSource, now: Date): boolean {
  const age = now.getTime() - Date.parse(checkedAt);
  return !(age >= 0 && age < STALE_AFTER_MS);
}

function sameSource(a: VerseSource | undefined, b: VerseSource): boolean {
  return (
    a?.translationId === b.translationId &&
    a.passageId === b.passageId &&
    a.fumsToken === b.fumsToken &&
    a.checkedAt === b.checkedAt
  );
}
