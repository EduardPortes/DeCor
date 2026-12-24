import { computed, inject, Injectable, signal } from '@angular/core';
import { stillInPlace } from '../core/evolution';
import { daysBetween, localDay } from '../core/local-day';
import { createMemorizer, describeDays, Memorizer, STEP_NAMES } from '../core/memorizer';
import { Answer, Attempt, Entry, Progress, Review } from '../core/model';
import { buildQueue, requeue } from '../core/queue';
import { rate } from '../core/typing';
import { splitWords } from '../core/words';
import { VerseStore } from '../data/verse-store';

/** O que a gravação do versículo atual decidiu; vale até `advance`. */
interface Recorded {
  answer: Answer;
  next: string;
  progress: Progress;
  stillToday: boolean;
}

/** A revisão do dia. Cada visita à tela de revisão usa a sua. */
@Injectable()
export class ReviewSession {
  private readonly store = inject(VerseStore);
  private readonly queue = signal<Entry[]>([]);
  private memorizer: Memorizer | null = null;
  private recorded: Promise<Recorded> | null = null;
  private advancing: Promise<void> | null = null;

  readonly current = computed<Entry | null>(() => this.queue()[0] ?? null);
  /** Quantos faltam, contando o atual. */
  readonly remaining = computed(() => this.queue().length);

  async start(now: Date): Promise<void> {
    const [memorizer, entries] = await Promise.all([createMemorizer(), this.store.listEntries()]);
    this.memorizer = memorizer;
    this.recorded = null;
    this.queue.set(buildQueue(entries, localDay(now)));
  }

  /**
   * Grava o progresso e a tentativa e mantém o versículo na tela até `advance`. `next` é quando
   * ele volta ('hoje', 'amanhã', 'em 8 dias') ou o nome do próximo passo. Repetir antes de
   * `advance` devolve o mesmo resultado sem gravar de novo; se a gravação falhar, dá para repetir.
   */
  async finish(attempt: Attempt, now: Date): Promise<{ answer: Answer; next: string }> {
    const result = rate(attempt.words, attempt.misses.length);
    const { answer, next } = await this.record(result, now, attempt);
    return { answer, next };
  }

  /** Passa ao próximo versículo; sem um resultado gravado, não faz nada. */
  advance(): Promise<void> {
    this.advancing ??= this.moveOn().finally(() => (this.advancing = null));
    return this.advancing;
  }

  /** Índices das palavras erradas na última tentativa do versículo atual. */
  async hardWords(): Promise<number[]> {
    const entry = this.current();
    if (!entry) return [];
    const reviews = await this.store.listReviews(entry.verse.id);
    const last = reviews.flatMap(({ attempt }) => attempt ?? []).at(-1);
    const words = splitWords(entry.verse.text);
    return (last?.misses ?? [])
      .filter((miss) => stillInPlace(words, miss))
      .map(({ index }) => index);
  }

  /** Resposta sem medição, da tela antiga. A tela de escrita usa `finish` e `advance`. */
  async answer(answer: Answer, now: Date): Promise<void> {
    if (this.recorded || !this.current()) return;
    await this.record(answer, now);
    await this.advance();
  }

  private record(answer: Answer, now: Date, attempt?: Attempt): Promise<Recorded> {
    if (!this.recorded) {
      const recorded = this.save(answer, now, attempt);
      this.recorded = recorded;
      recorded.catch(() => {
        if (this.recorded === recorded) this.recorded = null;
      });
    }
    return this.recorded;
  }

  private async save(answer: Answer, now: Date, attempt?: Attempt): Promise<Recorded> {
    const entry = this.current();
    if (!this.memorizer || !entry) throw new Error('Não há versículo em revisão.');

    const { step } = entry.progress;
    const progress = this.memorizer.answer(entry.progress, answer, now);
    const review: Review = {
      id: crypto.randomUUID(),
      verseId: entry.verse.id,
      step,
      answer,
      at: now.toISOString(),
      ...(attempt && { attempt }),
    };
    await this.store.recordReview(progress, review);

    const today = localDay(now);
    const { dueOn } = progress;
    return {
      answer,
      progress,
      stillToday: dueOn === null || dueOn <= today,
      next:
        step === 3 && dueOn !== null
          ? describeDays(daysBetween(today, dueOn))
          : STEP_NAMES[progress.step],
    };
  }

  private async moveOn(): Promise<void> {
    const recorded = await this.recorded?.catch(() => null);
    const entry = this.current();
    if (!recorded || !entry) return;

    const rest = this.queue().slice(1);
    const { progress, stillToday } = recorded;
    const next = stillToday ? requeue(rest, { verse: entry.verse, progress }) : rest;
    const queue = await this.withSavedVerse(next);
    // Juntos: `finish` só volta a gravar quando o versículo atual já é o próximo.
    this.queue.set(queue);
    this.recorded = null;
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
