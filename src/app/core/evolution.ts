import { Miss, Review, Step } from './model';
import { splitWords, Word } from './words';

export interface EvolutionPoint {
  at: string;
  step: Step;
  accuracy: number; // 0 a 1
}

export interface Evolution {
  points: EvolutionPoint[]; // da mais antiga à mais recente
  /** Precisão só do passo De cor; sem nenhuma, do passo Completar. */
  first: number | null;
  latest: number | null;
  hardWords: { index: number; word: string; misses: number }[]; // mais erradas primeiro
}

/** Só conta respostas com tentativa medida. */
export function evolutionOf(text: string, reviews: Review[]): Evolution {
  const measured = reviews
    .flatMap(({ at, step, attempt }) => (attempt ? [{ at, step, attempt }] : []))
    .sort((a, b) => a.at.localeCompare(b.at));
  const points = measured.map(({ at, step, attempt: { words, misses } }) => ({
    at,
    step,
    accuracy: words > 0 ? (words - misses.length) / words : 1,
  }));

  const byHeart = points.filter(({ step }) => step === 3);
  const compared = byHeart.length > 0 ? byHeart : points.filter(({ step }) => step === 2);

  return {
    points,
    first: compared[0]?.accuracy ?? null,
    latest: compared.at(-1)?.accuracy ?? null,
    hardWords: countMisses(
      splitWords(text),
      measured.flatMap(({ attempt }) => attempt.misses),
    ),
  };
}

/** O texto pode ter mudado: um erro só vale se a palavra naquele lugar ainda for a mesma. */
export function stillInPlace(words: Word[], { index, word }: Miss): boolean {
  return words[index]?.core === word;
}

function countMisses(words: Word[], misses: Miss[]): Evolution['hardWords'] {
  const counts = new Map<number, number>();
  for (const miss of misses) {
    if (stillInPlace(words, miss)) counts.set(miss.index, (counts.get(miss.index) ?? 0) + 1);
  }
  return [...counts]
    .map(([index, count]) => ({ index, word: words[index].core, misses: count }))
    .sort((a, b) => b.misses - a.misses || a.index - b.index);
}
