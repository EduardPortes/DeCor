export type Step = 1 | 2 | 3; // Escrever, Completar, De cor
export type Answer = 'forgot' | 'effort' | 'byHeart'; // Esqueci, Com esforço, De cor
/** De onde veio um texto buscado na API.Bible. */
export interface VerseSource {
  translationId: string;
  passageId: string;
  fumsToken: string;
  checkedAt: string;
  triedAt?: string; // última conferência que falhou
}
export interface Verse {
  id: string;
  reference: string;
  translation: string;
  text: string;
  source?: VerseSource; // ausente = texto colado
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}
export type MemoryState = Record<string, string | number | null>; // cartão do ts-fsrs, datas em ISO
export interface Progress {
  verseId: string;
  step: Step;
  dueOn: string | null; // null = ainda não chegou ao fim de De cor
  memory: MemoryState | null;
  updatedAt: string;
}
/** Uma palavra errada. `index` e `word` são os do texto na hora da tentativa. */
export interface Miss {
  index: number;
  word: string;
  kind: 'wrong' | 'forgotten';
  typed: string; // as letras erradas, minúsculas e sem acento; '' em "Não lembro"
}
/** O que foi medido ao escrever um versículo inteiro. */
export interface Attempt {
  words: number;
  misses: Miss[];
  slips: number; // letras erradas perdoadas pela segunda chance
  seconds: number;
}
export interface Review {
  id: string;
  verseId: string;
  /**
   * O passo em que a resposta foi dada. As respostas da versão 1 do banco não são convertidas:
   * sem `attempt`, o valor pode estar na numeração antiga, de 1 a 4 (Ler, Completar, Lembrar,
   * Recitar).
   */
  step: Step;
  answer: Answer;
  at: string;
  attempt?: Attempt; // ausente = resposta antiga, sem medição
}
export interface Settings {
  translationId: string; // padrão: '', ainda sem escolha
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
