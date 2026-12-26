import { inject, Injectable } from '@angular/core';
import { Evolution, evolutionOf, PlaceEvolution, placeEvolutionOf } from '../core/evolution';
import { Entry } from '../core/model';
import { VerseStore } from '../data/verse-store';

export interface FoundVerse {
  entry: Entry;
  evolution: Evolution;
  place: PlaceEvolution | null; // `null` = referência que nunca é perguntada
}

/** Um versículo e o que as tentativas dele mostram. */
@Injectable({ providedIn: 'root' })
export class VerseEvolution {
  private readonly store = inject(VerseStore);

  /** `null` se o versículo não existe ou foi apagado. */
  async of(id: string): Promise<FoundVerse | null> {
    const [entry, reviews] = await Promise.all([
      this.store.getEntry(id),
      this.store.listReviews(id),
    ]);
    if (!entry) return null;
    const { text, reference } = entry.verse;
    return {
      entry,
      evolution: evolutionOf(text, reviews),
      place: placeEvolutionOf(reference, reviews),
    };
  }
}
