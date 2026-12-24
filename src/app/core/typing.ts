import { Answer, Miss } from './model';
import { firstLetter, Word } from './words';

/** Um versículo sendo escrito pela primeira letra de cada palavra. */
export interface Typing {
  words: Word[];
  position: number; // a palavra pedida agora
  tried: string; // a letra errada já perdoada nesta palavra, ou ''
  misses: Miss[];
  slips: number; // letras erradas perdoadas pela segunda chance
}

export function startTyping(words: Word[]): Typing {
  return { words, position: 0, tried: '', misses: [], slips: 0 };
}

/** De um trecho com várias letras vale só a primeira; o que não é letra nem número é ignorado. */
export function typeLetter(
  state: Typing,
  letter: string,
): { state: Typing; outcome: 'right' | 'retry' | 'missed' | 'ignored' } {
  const typed = plainLetter(letter);
  if (!typed || finished(state)) return { state, outcome: 'ignored' };

  if (typed === plainLetter(firstLetter(state.words[state.position]))) {
    return { state: next(state), outcome: 'right' };
  }
  if (!state.tried) {
    return { state: { ...state, tried: typed, slips: state.slips + 1 }, outcome: 'retry' };
  }
  return { state: miss(state, 'wrong', state.tried + typed), outcome: 'missed' };
}

/** "Não lembro": conta a palavra como erro e passa à próxima. */
export function forget(state: Typing): Typing {
  return finished(state) ? state : miss(state, 'forgotten', '');
}

export function finished(state: Typing): boolean {
  return state.position >= state.words.length;
}

/** Até 5% de erros, de cor; acima de 20%, esqueci, mas nunca por um erro só. */
export function rate(words: number, misses: number): Answer {
  if (misses * 20 <= words) return 'byHeart';
  return misses > 1 && misses * 5 > words ? 'forgot' : 'effort';
}

function next(state: Typing): Typing {
  return { ...state, position: state.position + 1, tried: '' };
}

function miss(state: Typing, kind: Miss['kind'], typed: string): Typing {
  const { position: index, words, misses, slips, tried } = state;
  return {
    ...next(state),
    misses: [...misses, { index, word: words[index].core, kind, typed }],
    // O escorregão desta palavra virou erro: não foi perdoado.
    slips: tried ? slips - 1 : slips,
  };
}

/** A primeira letra ou número, minúscula e sem acento; '' se não houver. */
function plainLetter(text: string): string {
  return /[\p{L}\p{N}]/u.exec(text.toLowerCase().normalize('NFD'))?.[0] ?? '';
}
