import { Entry } from './model';
import { Exercise, exerciseFor, isTextDue, placeDueOn } from './place';

export interface QueueItem {
  entry: Entry;
  exercise: Exercise;
}

/** Sem limite, a coleção inteira venceria no dia em que as referências começam. */
export const FIRST_PLACES_PER_DAY = 5;

/**
 * O que revisar em `today` ('YYYY-MM-DD'): os vencidos, do mais antigo ao mais novo;
 * depois os novos já começados; depois os novos. Empates vão pela ordem de criação.
 */
export function buildQueue(entries: Entry[], today: string): QueueItem[] {
  const items = limitFirstPlaces(
    entries.flatMap((entry): QueueItem[] => {
      const exercise = exerciseFor(entry, today);
      return exercise ? [{ entry, exercise }] : [];
    }),
    entries,
    today,
  );

  const due = items.filter(({ entry }) => entry.progress.dueOn !== null).sort(byDueDay);
  const fresh = items.filter(({ entry }) => entry.progress.dueOn === null).sort(byCreation);
  const started = fresh.filter(({ entry }) => entry.progress.step > 1);
  const untouched = fresh.filter(({ entry }) => entry.progress.step === 1);
  return [...due, ...started, ...untouched];
}

/** Devolve à fila um versículo que ainda é de hoje, depois de até dois outros. */
export function requeue(queue: QueueItem[], item: QueueItem): QueueItem[] {
  return [...queue.slice(0, 2), item, ...queue.slice(2)];
}

/**
 * Deixa para outro dia as referências nunca perguntadas que passam do limite, contando as que já
 * estrearam hoje; ficam as mais atrasadas. Se o texto de uma que saiu também venceu, vai o texto.
 */
function limitFirstPlaces(items: QueueItem[], entries: Entry[], today: string): QueueItem[] {
  const started = entries.filter(({ progress }) => progress.place?.startedOn === today).length;
  const waiting = items
    .filter(({ entry, exercise }) => exercise === 'place' && !entry.progress.place?.memory)
    .sort(byDueDay);
  const held = new Set(waiting.slice(Math.max(0, FIRST_PLACES_PER_DAY - started)));

  return items.flatMap((item): QueueItem[] => {
    if (!held.has(item)) return [item];
    return isTextDue(item.entry.progress, today) ? [{ ...item, exercise: 'text' }] : [];
  });
}

function byCreation(a: QueueItem, b: QueueItem): number {
  return a.entry.verse.createdAt.localeCompare(b.entry.verse.createdAt);
}

function byDueDay(a: QueueItem, b: QueueItem): number {
  return dueDay(a).localeCompare(dueDay(b)) || byCreation(a, b);
}

/** Desde quando o exercício está vencido; só para versículos já recitados. */
function dueDay({ entry, exercise }: QueueItem): string {
  return exercise === 'place' ? placeDueOn(entry.progress) : entry.progress.dueOn!;
}
