import { inject, Injectable } from '@angular/core';
import { VerseSource } from '../core/model';
import { BibleSource } from '../data/bible-source';

/** O aviso de exibição que a API.Bible exige: um por vez que um texto dela aparece na tela. */
@Injectable({ providedIn: 'root' })
export class UsageReport {
  private readonly bible = inject(BibleSource);

  /** Texto colado não tem origem e não é avisado. Nunca falha. */
  viewed(source: VerseSource | undefined): void {
    if (!source) return;
    try {
      this.bible.viewed(source);
    } catch {
      // O aviso não pode atrapalhar a leitura.
    }
  }
}
