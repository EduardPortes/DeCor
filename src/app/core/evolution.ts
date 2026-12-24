import { Miss, Review, Step } from './model';
import { splitWords, Word } from './words';

export interface EvolutionPoint {
  at: string;
  step: Step;
  accuracy: number; // 0 a 1
}

export interface HardWord {
  word: string;
  misses: number;
  indexes: number[]; // onde ela está no texto
}

export interface Evolution {
  attempts: number; // também as de Escrever
  seconds: number | null; // duração da mais recente delas
  /** Da mais antiga à mais recente, sem Escrever: com o texto à vista não se mede a memória. */
  points: EvolutionPoint[];
  /** Quantas tentativas `first` e `latest` comparam: só De cor; sem nenhuma, só Completar. */
  compared: number;
  comparedStep: Step | null; // o passo delas
  first: number | null;
  latest: number | null;
  hardWords: { index: number; word: string; misses: number }[]; // mais erradas primeiro
}

/** Só conta respostas com tentativa medida. */
export function evolutionOf(text: string, reviews: Review[]): Evolution {
  const measured = reviews
    .flatMap(({ at, step, attempt }) => (attempt ? [{ at, step, attempt }] : []))
    .sort((a, b) => a.at.localeCompare(b.at));
  const points = measured
    .filter(({ step }) => step !== 1)
    .map(({ at, step, attempt: { words, misses } }) => ({
      at,
      step,
      accuracy: words > 0 ? (words - misses.length) / words : 1,
    }));

  const byHeart = points.filter(({ step }) => step === 3);
  const compared = byHeart.length > 0 ? byHeart : points;

  return {
    attempts: measured.length,
    seconds: measured.at(-1)?.attempt.seconds ?? null,
    points,
    compared: compared.length,
    comparedStep: compared[0]?.step ?? null,
    first: compared[0]?.accuracy ?? null,
    latest: compared.at(-1)?.accuracy ?? null,
    hardWords: countMisses(
      splitWords(text),
      measured.flatMap(({ attempt }) => attempt.misses),
    ),
  };
}

/** As `limit` palavras mais erradas, juntando a mesma palavra em lugares diferentes. */
export function hardestWords(hardWords: Evolution['hardWords'], limit: number): HardWord[] {
  const byWord = new Map<string, HardWord>();
  for (const { index, word, misses } of hardWords) {
    const key = word.toLowerCase();
    const known = byWord.get(key);
    if (known) {
      known.misses += misses;
      known.indexes.push(index);
    } else {
      byWord.set(key, { word, misses, indexes: [index] });
    }
  }
  return [...byWord.values()].sort((a, b) => b.misses - a.misses).slice(0, limit);
}

/** Só uma tentativa sem erros chega a 100%. */
export function percent(accuracy: number): string {
  const rounded = Math.round(accuracy * 100);
  return `${accuracy < 1 ? Math.min(99, rounded) : rounded}%`;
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
