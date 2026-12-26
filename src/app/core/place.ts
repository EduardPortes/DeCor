import { addDays, localDay } from './local-day';
import { Answer, Entry, Progress, Verse } from './model';
import { parseReference, Reference } from './reference';

/** `text`: escrever o versículo; `place`: "Onde está?", do texto para a referência. */
export type Exercise = 'text' | 'place';

/** Em um trecho, vale o versículo em que ele começa. */
export function ratePlace(
  ref: Reference,
  given: { book: string; chapter: number; verse: number },
): Answer {
  if (given.book !== ref.book || given.chapter !== ref.chapter) return 'forgot';
  return given.verse === ref.from ? 'byHeart' : 'effort';
}

/**
 * O que o versículo pede em `today` ('YYYY-MM-DD'), no máximo um exercício por dia. Se os dois
 * venceram, o mais atrasado; empate, o texto. O outro espera o dia seguinte, sem mudar de data.
 */
export function exerciseFor({ verse, progress }: Entry, today: string): Exercise | null {
  const text = isTextDue(progress, today);
  if (!isPlaceActive(progress) || !parseReference(verse.reference)) return text ? 'text' : null;

  const placeOn = placeDueOn(progress);
  const place = placeOn <= today;
  const answered = answeredOn(progress, today);
  if (answered === 'text') return text ? 'text' : null;
  if (answered === 'place') return place ? 'place' : null;
  if (text && place) return placeOn < progress.dueOn! ? 'place' : 'text';
  return text ? 'text' : place ? 'place' : null;
}

/** Só depois de recitar; se o texto volta a um passo anterior, a referência espera. */
export function isPlaceActive({ step, dueOn }: Progress): boolean {
  return step === 3 && dueOn !== null;
}

/** Venceu, ou ainda não chegou ao fim de De cor. */
export function isTextDue({ dueOn }: Progress, today: string): boolean {
  return dueOn === null || dueOn <= today;
}

/** Sem data guardada (versículo antigo), vale o dia seguinte à última resposta do texto. */
export function placeDueOn({ place, updatedAt }: Progress): string {
  return place?.dueOn ?? dayAfter(updatedAt);
}

/**
 * Marca a primeira data da referência quando o texto é recitado (passo 3, sem "Esqueci"): o dia
 * seguinte. Em um versículo antigo fica a data que já valia antes da resposta; se ela andasse
 * junto, um texto que volta todo dia adiaria a referência para sempre.
 */
export function withPlace(verse: Verse, before: Progress, after: Progress): Progress {
  const recited = before.step === 3 && after.step === 3;
  if (after.place || !recited || !parseReference(verse.reference)) return after;
  const dueOn = before.dueOn === null ? dayAfter(after.updatedAt) : placeDueOn(before);
  return { ...after, place: { dueOn, memory: null } };
}

/**
 * O exercício respondido em `today`. `updatedAt` é a última resposta de qualquer um dos dois; foi
 * a referência se a memória dela não é anterior; com o relógio atrasado, ela fica até à frente. A
 * memória do texto não basta: ela não muda ao subir de novo os passos 1 e 2, nem existe em todo
 * versículo antigo.
 */
function answeredOn({ updatedAt, place }: Progress, today: string): Exercise | null {
  if (localDay(new Date(updatedAt)) !== today) return null;
  const last = place?.memory?.['lastReviewAt'];
  return last && String(last) >= updatedAt ? 'place' : 'text';
}

function dayAfter(iso: string): string {
  return addDays(localDay(new Date(iso)), 1);
}
