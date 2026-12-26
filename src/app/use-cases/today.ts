import { inject, Injectable } from '@angular/core';
import { localDay } from '../core/local-day';
import { Entry } from '../core/model';
import { Exercise } from '../core/place';
import { buildQueue } from '../core/queue';
import { VerseStore } from '../data/verse-store';

export interface Summary {
  remaining: number;
  doneToday: number;
  next: Entry | null;
  exercise: Exercise | null; // o de `next`
}

@Injectable({ providedIn: 'root' })
export class Today {
  private readonly store = inject(VerseStore);

  /** `withPlaces` deve ser o mesmo que a tela de revisão passa a `ReviewSession.start`. */
  async summary(now: Date, withPlaces = false): Promise<Summary> {
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const [entries, reviews] = await Promise.all([
      this.store.listEntries(),
      this.store.listReviewsSince(midnight.toISOString()),
    ]);
    const queue = buildQueue(entries, localDay(now), withPlaces);
    // A referência respondida ao aprender é só um registro, não uma revisão feita.
    const reviewed = new Set(
      reviews.filter(({ place }) => !place?.learning).map(({ verseId }) => verseId),
    );
    const queued = new Set(queue.map(({ entry }) => entry.verse.id));
    // Um versículo pede no máximo um exercício por dia: contar versículos é contar exercícios.
    const done = entries.filter(({ verse }) => reviewed.has(verse.id) && !queued.has(verse.id));

    return {
      remaining: queue.length,
      doneToday: done.length,
      next: queue[0]?.entry ?? null,
      exercise: queue[0]?.exercise ?? null,
    };
  }
}
