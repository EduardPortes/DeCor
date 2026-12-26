import { DefaultScheduler, DefaultSchedulerCard, Grade, Rating } from 'ts-fsrs';
import { addDays, daysBetween, localDay } from './local-day';
import { Answer, MemoryState, Progress, Step } from './model';

export interface Memorizer {
  answer(progress: Progress, answer: Answer, now: Date): Progress;
  /** Resposta de "Onde está?": só muda `place` e `updatedAt`. */
  answerPlace(progress: Progress, answer: Answer, now: Date): Progress;
}

export const STEP_NAMES: Record<Step, string> = { 1: 'Escrever', 2: 'Completar', 3: 'De cor' };

const MAX_DAYS = 180;

const GRADES: Record<Answer, Grade> = {
  forgot: Rating.Again,
  effort: Rating.Hard,
  byHeart: Rating.Good,
};

export function newProgress(verseId: string, now: Date): Progress {
  return { verseId, step: 1, dueOn: null, memory: null, updatedAt: now.toISOString() };
}

export async function createMemorizer(): Promise<Memorizer> {
  const scheduler = await DefaultScheduler({
    version: 'FSRS-7',
    desiredRetention: 0.93,
    maximumInterval: MAX_DAYS,
    enableFuzz: false,
    learningSteps: [],
    relearningSteps: [],
  });

  /** Depois de recitar o texto ou dizer a referência: em quantos dias rever e a memória nova. */
  function recall(memory: MemoryState | null, answer: Answer, now: Date) {
    const stored = memory && toCard(memory);
    // O FSRS não aceita tempo negativo (relógio atrasado ou troca de fuso).
    const at = stored?.lastReviewAt && stored.lastReviewAt > now ? stored.lastReviewAt : now;
    const { card } = scheduler.review({
      card: stored ?? scheduler.newCard({ now: at }),
      grade: GRADES[answer],
      now: at,
    });

    let days: number;
    if (answer === 'forgot') days = 0;
    else if (!stored) days = 1;
    else days = Math.min(Math.max(Math.round(card.scheduledDays), 1), MAX_DAYS);

    return { days, memory: toMemory(card) };
  }

  return {
    answer(progress, answer, now) {
      const updatedAt = now.toISOString();
      if (progress.step !== 3) {
        return { ...progress, step: climb(progress.step, answer), updatedAt };
      }
      const { days, memory } = recall(progress.memory, answer, now);
      return {
        ...progress,
        step: answer === 'forgot' ? 2 : 3,
        dueOn: addDays(localDay(now), days),
        memory,
        updatedAt,
      };
    },
    answerPlace(progress, answer, now) {
      const { days, memory } = recall(progress.place?.memory ?? null, answer, now);
      const today = localDay(now);
      // Um cartão que já tem memória, mas não tem o dia, não estreou hoje.
      const startedOn = progress.place?.memory ? progress.place.startedOn : today;
      return {
        ...progress,
        updatedAt: now.toISOString(),
        place: { dueOn: addDays(today, days), memory, ...(startedOn && { startedOn }) },
      };
    },
  };
}

/** Passo 1 sempre avança, porque o texto está à vista; no 2, a resposta decide. */
function climb(step: 1 | 2, answer: Answer): Step {
  if (step === 1) return 2;
  return answer === 'forgot' ? 1 : answer === 'byHeart' ? 3 : 2;
}

/** Quantos dias faltam para rever; um versículo novo ou vencido é para hoje. */
export function daysUntilReview({ dueOn }: Progress, today: string): number {
  return dueOn === null ? 0 : Math.max(0, daysBetween(today, dueOn));
}

export function describeDays(days: number): string {
  if (days === 0) return 'hoje';
  return days === 1 ? 'amanhã' : `em ${days} dias`;
}

// O cartão guardado é JSON puro; o ts-fsrs só aceita Date nas datas.
function toMemory(card: DefaultSchedulerCard): MemoryState {
  return {
    ...card,
    dueAt: card.dueAt.toISOString(),
    lastReviewAt: card.lastReviewAt?.toISOString() ?? null,
  };
}

function toCard(memory: MemoryState): DefaultSchedulerCard {
  const { dueAt, lastReviewAt } = memory;
  return {
    ...memory,
    dueAt: new Date(String(dueAt)),
    lastReviewAt: lastReviewAt === null ? null : new Date(String(lastReviewAt)),
  } as unknown as DefaultSchedulerCard;
}
