import { Entry, Progress, Review, Settings, Snapshot, Verse } from '../core/model';

/** Contrato de dados do app. É classe abstrata para também servir de token de injeção. */
export abstract class VerseStore {
  /** Sem os apagados. */
  abstract listEntries(): Promise<Entry[]>;
  abstract getEntry(id: string): Promise<Entry | null>;
  /** Tudo ou nada. */
  abstract saveEntries(entries: Entry[]): Promise<void>;
  /** Não toca no progresso. */
  abstract saveVerse(verse: Verse): Promise<void>;
  /**
   * Lê e grava sem que outra gravação entre no meio. `change` recebe o que está guardado e
   * devolve o que gravar, ou `null` para não gravar; não é chamada se o versículo não existe ou
   * foi apagado. Não toca no progresso.
   */
  abstract updateVerse(id: string, change: (verse: Verse) => Verse | null): Promise<void>;
  /** Tudo ou nada. */
  abstract recordReview(progress: Progress, review: Review): Promise<void>;
  /** Inclui o próprio instante `iso`. */
  abstract listReviewsSince(iso: string): Promise<Review[]>;
  /** Da mais antiga à mais recente. */
  abstract listReviews(verseId: string): Promise<Review[]>;
  abstract loadSettings(): Promise<Settings>;
  abstract saveSettings(settings: Settings): Promise<void>;
  /** Com os apagados. */
  abstract readAll(): Promise<Snapshot>;
  /** Tudo ou nada. */
  abstract replaceAll(snapshot: Snapshot): Promise<void>;
}
