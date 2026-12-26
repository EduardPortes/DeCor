import { Answer, Miss, Review, Step } from './model';
import { ratePlace } from './place';
import { formatReference, parseReference } from './reference';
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

/** O que as respostas de "Onde está?" mostram. */
export interface PlaceEvolution {
  answers: Answer[]; // da mais antiga à mais recente
  right: number; // com livro, capítulo e versículo certos
  confusions: { reference: string; times: number }[]; // mais repetidas primeiro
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

/**
 * Julga cada resposta pela referência de agora; as dadas ao aprender não contam. `null` se o app
 * não entende a referência, porque ela nunca é perguntada.
 */
export function placeEvolutionOf(reference: string, reviews: Review[]): PlaceEvolution | null {
  const ref = parseReference(reference);
  if (!ref) return null;
  const given = reviews
    .flatMap(({ at, place }) => (place && !place.learning ? [{ at, place }] : []))
    .sort((a, b) => a.at.localeCompare(b.at))
    .map(({ place }) => ({ place, answer: ratePlace(ref, place) }));

  const times = new Map<string, number>();
  for (const { place, answer } of given) {
    const { book, chapter, verse } = place;
    if (answer === 'byHeart' || book === '') continue; // '' é "Não lembro"
    const confused = formatReference({ book, chapter, from: verse, to: verse });
    times.set(confused, (times.get(confused) ?? 0) + 1);
  }

  return {
    answers: given.map(({ answer }) => answer),
    right: given.filter(({ answer }) => answer === 'byHeart').length,
    confusions: [...times]
      .map(([confused, count]) => ({ reference: confused, times: count }))
      .sort((a, b) => b.times - a.times),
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
