export type Step = 1 | 2 | 3 | 4; // Ler, Completar, Lembrar, Recitar
export type Answer = 'forgot' | 'effort' | 'byHeart'; // Esqueci, Com esforço, De cor
export interface Verse {
  id: string;
  reference: string;
  translation: string;
  text: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}
export type MemoryState = Record<string, string | number | null>; // cartão do ts-fsrs, datas em ISO
export interface Progress {
  verseId: string;
  step: Step;
  dueOn: string | null; // null = ainda não recitado
  memory: MemoryState | null;
  updatedAt: string;
}
export interface Review {
  id: string;
  verseId: string;
  step: Step;
  answer: Answer;
  at: string;
}
export interface Settings {
  translationId: string; // padrão: 'bl'
}
export interface Entry {
  verse: Verse;
  progress: Progress;
}
export interface Snapshot {
  verses: Verse[];
  progress: Progress[];
  reviews: Review[];
  settings: Settings;
}
