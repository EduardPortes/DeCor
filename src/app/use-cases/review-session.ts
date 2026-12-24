import { computed, inject, Injectable, signal } from '@angular/core';
import { localDay } from '../core/local-day';
import { createMemorizer, Memorizer } from '../core/memorizer';
import { Answer, Entry, Review } from '../core/model';
import { buildQueue, requeue } from '../core/queue';
import { VerseStore } from '../data/verse-store';

/** A revisão do dia. Cada visita à tela de revisão usa a sua. */
@Injectable()
export class ReviewSession {
  private readonly store = inject(VerseStore);
  private readonly queue = signal<Entry[]>([]);
  private memorizer: Memorizer | null = null;
  private saving = false;

  readonly current = computed<Entry | null>(() => this.queue()[0] ?? null);
  /** Quantos faltam, contando o atual. */
  readonly remaining = computed(() => this.queue().length);

  async start(now: Date): Promise<void> {
    const [memorizer, entries] = await Promise.all([createMemorizer(), this.store.listEntries()]);
    this.memorizer = memorizer;
    this.queue.set(buildQueue(entries, localDay(now)));
  }

  /** Grava antes de mudar a tela. Ignora respostas dadas enquanto outra é gravada. */
  async answer(answer: Answer, now: Date): Promise<void> {
    const entry = this.current();
    if (this.saving || !this.memorizer || !entry) return;

    this.saving = true;
    try {
      const progress = this.memorizer.answer(entry.progress, answer, now);
      const review: Review = {
        id: crypto.randomUUID(),
        verseId: entry.verse.id,
        step: entry.progress.step,
        answer,
        at: now.toISOString(),
      };
      await this.store.recordReview(progress, review);

      const rest = this.queue().slice(1);
      const stillToday = progress.dueOn === null || progress.dueOn <= localDay(now);
      const next = stillToday ? requeue(rest, { verse: entry.verse, progress }) : rest;
      this.queue.set(await this.withSavedVerse(next));
    } finally {
      this.saving = false;
    }
  }

  /** O texto do próximo pode ter sido conferido na API depois que a revisão começou. */
  private async withSavedVerse(queue: Entry[]): Promise<Entry[]> {
    if (queue.length === 0) return queue;
    const [head, ...rest] = queue;
    // A resposta já está gravada: uma falha aqui não pode virar "não consegui salvar".
    const saved = await this.store.getEntry(head.verse.id).catch(() => null);
    return saved ? [{ ...head, verse: saved.verse }, ...rest] : queue;
  }

  /** O que cada resposta faz com o versículo atual. */
  hints(now: Date): Record<Answer, string> {
    const entry = this.current();
    if (!this.memorizer || !entry) throw new Error('Não há versículo em revisão.');
    return this.memorizer.hints(entry.progress, now);
  }
}
