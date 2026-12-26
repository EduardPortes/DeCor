import { computed, inject, Injectable, signal } from '@angular/core';
import { stillInPlace } from '../core/evolution';
import { daysBetween, localDay } from '../core/local-day';
import { createMemorizer, describeDays, Memorizer, STEP_NAMES } from '../core/memorizer';
import { Answer, Attempt, Entry, PlaceAttempt, Progress, Review } from '../core/model';
import { Exercise, isTextDue, placeDueOn, ratePlace, withPlace } from '../core/place';
import { buildQueue, QueueItem, requeue } from '../core/queue';
import { parseReference } from '../core/reference';
import { rate } from '../core/typing';
import { splitWords } from '../core/words';
import { VerseStore } from '../data/verse-store';

const NO_VERSE = 'Não há versículo em revisão.';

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
  private readonly queue = signal<QueueItem[]>([]);
  private memorizer: Memorizer | null = null;
  private recorded: Promise<Recorded> | null = null;
  private advancing: Promise<void> | null = null;

  readonly current = computed<Entry | null>(() => this.queue()[0]?.entry ?? null);
  /** O que o versículo atual pede; não muda enquanto ele está na tela. */
  readonly exercise = computed<Exercise | null>(() => this.queue()[0]?.exercise ?? null);
  /** Quantos faltam, contando o atual. */
  readonly remaining = computed(() => this.queue().length);

  /** Só com `withPlaces` a fila tem "Onde está?": a tela precisa saber mostrar `exercise`. */
  async start(now: Date, withPlaces = false): Promise<void> {
    const [memorizer, entries] = await Promise.all([createMemorizer(), this.store.listEntries()]);
    this.memorizer = memorizer;
    this.recorded = null;
    this.queue.set(buildQueue(entries, localDay(now), withPlaces));
  }

  /**
   * Grava o progresso e a tentativa e mantém o versículo na tela até `advance`. `next` é quando
   * ele volta ('hoje', 'amanhã', 'em 8 dias') ou o nome do próximo passo. Repetir antes de
   * `advance` devolve o mesmo resultado sem gravar de novo; se a gravação falhar, dá para repetir.
   */
  finish(attempt: Attempt, now: Date): Promise<{ answer: Answer; next: string }> {
    return this.record(() => this.saveText(attempt, now));
  }

  /** O mesmo que `finish`, para o exercício "Onde está?". */
  finishPlace(given: PlaceAttempt, now: Date): Promise<{ answer: Answer; next: string }> {
    return this.record(() => this.savePlace({ ...given, learning: false }, now));
  }

  /**
   * Guarda a referência respondida ao aprender, sem mudar o progresso. Cada chamada grava uma
   * resposta; se falhar, dá para repetir.
   */
  async notePlace(given: PlaceAttempt, now: Date): Promise<void> {
    const entry = this.current();
    if (!entry) throw new Error(NO_VERSE);
    const answer = rateFor(entry, given);
    // O texto pode já ter sido gravado: regravar o progresso de antes o desfaria.
    const recorded = this.recorded && (await this.recorded.catch(() => null));
    await this.store.recordReview(recorded?.progress ?? entry.progress, {
      ...newReview(entry, answer, now),
      place: { ...given, learning: true },
    });
  }

  private async record(save: () => Promise<Recorded>): Promise<{ answer: Answer; next: string }> {
    if (!this.recorded) {
      const recorded = save();
      this.recorded = recorded;
      recorded.catch(() => {
        if (this.recorded === recorded) this.recorded = null;
      });
    }
    const { answer, next } = await this.recorded;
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

  private async saveText(attempt: Attempt, now: Date): Promise<Recorded> {
    const { entry, memorizer } = this.answering('text');
    const answer = rate(attempt.words, attempt.misses.length);
    const answered = memorizer.answer(entry.progress, answer, now);
    const progress = withPlace(entry.verse, entry.progress, answered);
    await this.store.recordReview(progress, { ...newReview(entry, answer, now), attempt });

    const today = localDay(now);
    const { dueOn } = progress;
    return {
      answer,
      progress,
      stillToday: isTextDue(progress, today),
      next:
        entry.progress.step === 3 && dueOn !== null
          ? describeDays(daysBetween(today, dueOn))
          : STEP_NAMES[progress.step],
    };
  }

  private async savePlace(place: PlaceAttempt, now: Date): Promise<Recorded> {
    const { entry, memorizer } = this.answering('place');
    const answer = rateFor(entry, place);
    const progress = memorizer.answerPlace(entry.progress, answer, now);
    await this.store.recordReview(progress, { ...newReview(entry, answer, now), place });

    const days = daysBetween(localDay(now), placeDueOn(progress));
    return { answer, progress, stillToday: days <= 0, next: describeDays(days) };
  }

  /** O versículo atual, se ele pede mesmo `exercise`. */
  private answering(exercise: Exercise): { entry: Entry; memorizer: Memorizer } {
    const entry = this.current();
    if (!this.memorizer || !entry) throw new Error(NO_VERSE);
    if (this.exercise() !== exercise) throw new Error('O versículo atual pede outro exercício.');
    return { entry, memorizer: this.memorizer };
  }

  private async moveOn(): Promise<void> {
    const recorded = await this.recorded?.catch(() => null);
    const [item, ...rest] = this.queue();
    if (!recorded || !item) return;

    const { progress, stillToday } = recorded;
    const next = stillToday ? requeue(rest, { ...item, entry: { ...item.entry, progress } }) : rest;
    const queue = await this.withSavedVerse(next);
    // Juntos: `finish` só volta a gravar quando o versículo atual já é o próximo.
    this.queue.set(queue);
    this.recorded = null;
  }

  /** O texto do próximo pode ter sido conferido na API depois que a revisão começou. */
  private async withSavedVerse(queue: QueueItem[]): Promise<QueueItem[]> {
    if (queue.length === 0) return queue;
    const [head, ...rest] = queue;
    // A resposta já está gravada: uma falha aqui não pode virar "não consegui salvar".
    const saved = await this.store.getEntry(head.entry.verse.id).catch(() => null);
    return saved ? [{ ...head, entry: { ...head.entry, verse: saved.verse } }, ...rest] : queue;
  }
}

function newReview({ verse, progress }: Entry, answer: Answer, now: Date): Review {
  return {
    id: crypto.randomUUID(),
    verseId: verse.id,
    step: progress.step,
    answer,
    at: now.toISOString(),
  };
}

function rateFor({ verse }: Entry, given: PlaceAttempt): Answer {
  const reference = parseReference(verse.reference);
  if (!reference) throw new Error('Este versículo tem uma referência livre.');
  return ratePlace(reference, given);
}
