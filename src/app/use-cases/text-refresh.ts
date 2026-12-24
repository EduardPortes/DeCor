import { inject, Injectable } from '@angular/core';
import { localDay } from '../core/local-day';
import { Verse, VerseSource } from '../core/model';
import { parseReference } from '../core/reference';
import { BibleError, BibleErrorKind, BibleSource } from '../data/bible-source';
import { VerseStore } from '../data/verse-store';

// A API.Bible exige conferir o que está salvo pelo menos a cada 30 dias; 25 deixa folga.
const STALE_AFTER_MS = 25 * 24 * 60 * 60 * 1000;
const MAX_PER_OPENING = 20;
/** Erros que valeriam para qualquer outro versículo. */
const STOPPING: BibleErrorKind[] = ['offline', 'limit', 'no-key', 'invalid-key'];

type ApiVerse = Verse & { source: VerseSource };

/** Confere em segundo plano os textos que vieram da API.Bible. Nunca falha nem avisa. */
@Injectable({ providedIn: 'root' })
export class TextRefresh {
  private readonly store = inject(VerseStore);
  private readonly bible = inject(BibleSource);
  private running = false;
  /** Dia local da última conferência que chegou ao fim. */
  private finishedOn: string | null = null;
  /** Quantas consultas ainda cabem; uma conferência interrompida não ganha outras 20. */
  private budget = MAX_PER_OPENING;

  /** Uma vez por dia; a interrompida pode ser retomada no mesmo dia. */
  async run(now: Date): Promise<void> {
    const today = localDay(now);
    if (this.running || this.finishedOn === today) return;
    this.running = true;
    try {
      void this.bible.purgeExpired();
      if (await this.checkStale(now)) {
        this.finishedOn = today;
        this.budget = MAX_PER_OPENING;
      }
    } catch {
      // Falha do banco: fica para a próxima vez.
    } finally {
      this.running = false;
    }
  }

  /** `false` quando um erro obriga a parar antes do fim. */
  private async checkStale(now: Date): Promise<boolean> {
    const stale = (await this.store.listEntries())
      .map(({ verse }) => verse)
      .filter((verse): verse is ApiVerse => !!verse.source && isStale(verse.source, now))
      .sort((a, b) => a.source.checkedAt.localeCompare(b.source.checkedAt));

    for (const verse of stale.slice(0, this.budget)) {
      try {
        await this.check(verse, now);
      } catch (error) {
        if (!(error instanceof BibleError)) throw error;
        if (STOPPING.includes(error.kind)) return false;
        // Os outros erros são só deste versículo.
      }
      this.budget--;
    }
    return true;
  }

  private async check(verse: ApiVerse, now: Date): Promise<void> {
    const reference = parseReference(verse.reference);
    if (!reference) return;
    const { text, source } = await this.bible.passage(verse.source.translationId, reference, {
      fresh: true,
    });
    await this.store.updateVerse(verse.id, (saved) => {
      // O que mudou durante a consulta vale mais que a resposta dela.
      if (saved.text !== verse.text || !sameSource(saved.source, verse.source)) return null;
      const updatedAt = text === saved.text ? saved.updatedAt : now.toISOString();
      return { ...saved, text, source, updatedAt };
    });
  }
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
