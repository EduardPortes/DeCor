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
  /** Tudo ou nada. */
  abstract recordReview(progress: Progress, review: Review): Promise<void>;
  /** Inclui o próprio instante `iso`. */
  abstract listReviewsSince(iso: string): Promise<Review[]>;
  abstract loadSettings(): Promise<Settings>;
  abstract saveSettings(settings: Settings): Promise<void>;
  /** Com os apagados. */
  abstract readAll(): Promise<Snapshot>;
  /** Tudo ou nada. */
  abstract replaceAll(snapshot: Snapshot): Promise<void>;
}
