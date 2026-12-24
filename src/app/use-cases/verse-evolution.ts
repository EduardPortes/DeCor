import { inject, Injectable } from '@angular/core';
import { Evolution, evolutionOf } from '../core/evolution';
import { Entry } from '../core/model';
import { VerseStore } from '../data/verse-store';

/** Um versículo e o que as tentativas dele mostram. */
@Injectable({ providedIn: 'root' })
export class VerseEvolution {
  private readonly store = inject(VerseStore);

  /** `null` se o versículo não existe ou foi apagado. */
  async of(id: string): Promise<{ entry: Entry; evolution: Evolution } | null> {
    const [entry, reviews] = await Promise.all([
      this.store.getEntry(id),
      this.store.listReviews(id),
    ]);
    return entry && { entry, evolution: evolutionOf(entry.verse.text, reviews) };
  }
}
