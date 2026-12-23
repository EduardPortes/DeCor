import { inject, Injectable } from '@angular/core';
import { localDay } from '../core/local-day';
import { Entry } from '../core/model';
import { buildQueue } from '../core/queue';
import { VerseStore } from '../data/verse-store';

@Injectable({ providedIn: 'root' })
export class Today {
  private readonly store = inject(VerseStore);

  async summary(now: Date): Promise<{ remaining: number; doneToday: number; next: Entry | null }> {
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const [entries, reviews] = await Promise.all([
      this.store.listEntries(),
      this.store.listReviewsSince(midnight.toISOString()),
    ]);
    const queue = buildQueue(entries, localDay(now));
    const reviewed = new Set(reviews.map((review) => review.verseId));
    const queued = new Set(queue.map(({ verse }) => verse.id));
    const done = entries.filter(({ verse }) => reviewed.has(verse.id) && !queued.has(verse.id));

    return { remaining: queue.length, doneToday: done.length, next: queue[0] ?? null };
  }
}
