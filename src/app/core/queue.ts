import { Entry } from './model';

/**
 * O que revisar em `today` ('YYYY-MM-DD'): os vencidos, do mais antigo ao mais novo;
 * depois os novos já começados; depois os novos. Empates vão pela ordem de criação.
 */
export function buildQueue(entries: Entry[], today: string): Entry[] {
  const byCreation = (a: Entry, b: Entry) => a.verse.createdAt.localeCompare(b.verse.createdAt);
  const due = entries
    .filter(({ progress }) => progress.dueOn !== null && progress.dueOn <= today)
    .sort((a, b) => a.progress.dueOn!.localeCompare(b.progress.dueOn!) || byCreation(a, b));
  const fresh = entries.filter(({ progress }) => progress.dueOn === null).sort(byCreation);
  const started = fresh.filter(({ progress }) => progress.step > 1);
  const untouched = fresh.filter(({ progress }) => progress.step === 1);
  return [...due, ...started, ...untouched];
}

/** Devolve à fila um versículo que ainda é de hoje, depois de até dois outros. */
export function requeue(queue: Entry[], entry: Entry): Entry[] {
  return [...queue.slice(0, 2), entry, ...queue.slice(2)];
}
