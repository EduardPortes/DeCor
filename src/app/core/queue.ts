import { Entry } from './model';
import { Exercise, exerciseFor, isTextDue, placeDueOn } from './place';

export interface QueueItem {
  entry: Entry;
  exercise: Exercise;
}

/**
 * O que revisar em `today` ('YYYY-MM-DD'): os vencidos, do mais antigo ao mais novo;
 * depois os novos já começados; depois os novos. Empates vão pela ordem de criação.
 * Sem `withPlaces`, para telas que não conhecem "Onde está?", a fila só tem textos.
 */
export function buildQueue(entries: Entry[], today: string, withPlaces = false): QueueItem[] {
  const items = entries.flatMap((entry): QueueItem[] => {
    const textOnly = isTextDue(entry.progress, today) ? 'text' : null;
    const exercise = withPlaces ? exerciseFor(entry, today) : textOnly;
    return exercise ? [{ entry, exercise }] : [];
  });

  const byCreation = (a: QueueItem, b: QueueItem) =>
    a.entry.verse.createdAt.localeCompare(b.entry.verse.createdAt);
  const due = items
    .filter(({ entry }) => entry.progress.dueOn !== null)
    .sort((a, b) => dueDay(a).localeCompare(dueDay(b)) || byCreation(a, b));
  const fresh = items.filter(({ entry }) => entry.progress.dueOn === null).sort(byCreation);
  const started = fresh.filter(({ entry }) => entry.progress.step > 1);
  const untouched = fresh.filter(({ entry }) => entry.progress.step === 1);
  return [...due, ...started, ...untouched];
}

/** Devolve à fila um versículo que ainda é de hoje, depois de até dois outros. */
export function requeue(queue: QueueItem[], item: QueueItem): QueueItem[] {
  return [...queue.slice(0, 2), item, ...queue.slice(2)];
}

/** Desde quando o exercício está vencido; só para versículos já recitados. */
function dueDay({ entry, exercise }: QueueItem): string {
  return exercise === 'place' ? placeDueOn(entry.progress) : entry.progress.dueOn!;
}
