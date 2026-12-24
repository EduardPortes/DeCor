import { Answer } from './model';
import { finished, forget, rate, startTyping, typeLetter, Typing } from './typing';
import { splitWords } from './words';

const start = (text: string) => startTyping(splitWords(text));

/** Digita um trecho por vez; devolve o estado final e o resultado de cada um. */
function type(state: Typing, ...letters: string[]) {
  const outcomes = letters.map((letter) => {
    const typed = typeLetter(state, letter);
    state = typed.state;
    return typed.outcome;
  });
  return { state, outcomes };
}

describe('typeLetter', () => {
  it.each([
    ['É assim', ['É', 'é', 'e', 'E', 'e\u0301']],
    ['É assim'.normalize('NFD'), ['É', 'é', 'e', 'E']],
    ['ção', ['c', 'C', 'ç', 'Ç']],
    ['1.000 anos', ['1']],
    ['“Porque sim', ['p', 'P']],
    ["d'água", ['d']],
  ])('em "%s" acertam: %s', (text, letters) => {
    for (const letter of letters) {
      const { state, outcome } = typeLetter(start(text), letter);
      expect(outcome).toBe('right');
      expect(state).toMatchObject({ position: 1, tried: '', misses: [], slips: 0 });
    }
  });

  it.each(['', ' ', '\n', ',', '“', '´', 'ˆ', 'ʼ', '\u0301', '🙂'])('ignora %j', (letter) => {
    const state = start('casa azul');
    expect(typeLetter(state, letter)).toEqual({ state, outcome: 'ignored' });
  });

  it('de um trecho com várias letras vale só a primeira', () => {
    expect(type(start('casa azul'), ' “ca').state.position).toBe(1);
    expect(type(start('casa azul'), 'xc')).toMatchObject({
      outcomes: ['retry'],
      state: { position: 0, tried: 'x' },
    });
  });

  it('perdoa a primeira letra errada', () => {
    const wrong = type(start('casa azul'), 'x');
    expect(wrong.outcomes).toEqual(['retry']);
    expect(wrong.state).toMatchObject({ position: 0, tried: 'x', misses: [], slips: 1 });

    const right = type(wrong.state, 'c');
    expect(right.outcomes).toEqual(['right']);
    expect(right.state).toMatchObject({ position: 1, tried: '', misses: [], slips: 1 });
  });

  it('na segunda errada conta o erro, guarda as duas letras e avança', () => {
    const { state, outcomes } = type(start('“Casa, azul'), 'X', 'é');

    expect(outcomes).toEqual(['retry', 'missed']);
    expect(state).toMatchObject({ position: 1, tried: '' });
    expect(state.misses).toEqual([{ index: 0, word: 'Casa', kind: 'wrong', typed: 'xe' }]);
  });

  it('o escorregão que virou erro deixa de ser perdoado', () => {
    expect(type(start('casa azul'), 'x', 'z').state.slips).toBe(0);
    expect(forget(type(start('casa azul'), 'x').state).slips).toBe(0);
  });

  describe('logo depois de um erro', () => {
    const afterWrong = () => type(start('casa azul verde'), 'x', 'z').state;
    const afterForget = () => forget(start('casa azul verde'));

    it.each([
      ['letra errada', afterWrong],
      ['"Não lembro"', afterForget],
    ])('ignora a letra certa da palavra errada (%s)', (_, missed) => {
      const { state, outcomes } = type(missed(), 'C');
      expect(outcomes).toEqual(['ignored']);
      expect(state).toMatchObject({ position: 1, tried: '', slips: 0 });
      expect(state.misses).toHaveLength(1);
    });

    it('só uma vez, e só na primeira letra', () => {
      expect(type(afterWrong(), 'c', 'c').outcomes).toEqual(['ignored', 'retry']);
      expect(type(afterWrong(), 'x', 'c').outcomes).toEqual(['retry', 'missed']);
      expect(type(afterWrong(), 'a', 'c').outcomes).toEqual(['right', 'retry']);
    });

    it('um sinal no meio não gasta a vez', () => {
      expect(type(afterWrong(), ' ', 'c').outcomes).toEqual(['ignored', 'ignored']);
    });

    it('vale como acerto se também servir na palavra pedida', () => {
      expect(type(forget(start('casa clara')), 'c').outcomes).toEqual(['right']);
    });
  });

  it('depois da última palavra ignora tudo', () => {
    const { state } = type(start('casa azul'), 'c', 'a');
    expect(finished(state)).toBe(true);
    expect(typeLetter(state, 'a')).toEqual({ state, outcome: 'ignored' });
    expect(forget(state)).toEqual(state);
  });

  it('não altera o estado recebido', () => {
    const state = type(start('casa azul'), 'x').state;
    const before = structuredClone(state);
    typeLetter(state, 'c');
    typeLetter(state, 'z');
    forget(state);
    expect(state).toEqual(before);
  });
});

describe('forget', () => {
  it('conta como esquecida, sem letras, e avança', () => {
    const state = forget(type(start('casa azul'), 'c', 'x').state);

    expect(state.misses).toEqual([{ index: 1, word: 'azul', kind: 'forgotten', typed: '' }]);
    expect(state.tried).toBe('');
    expect(finished(state)).toBe(true);
  });
});

describe('finished', () => {
  it('só depois da última palavra', () => {
    expect(finished(start('casa'))).toBe(false);
    expect(finished(type(start('casa'), 'c').state)).toBe(true);
    expect(finished(start('...'))).toBe(true);
  });
});

describe('rate', () => {
  it.each<[number, number, Answer]>([
    [0, 0, 'byHeart'],
    [12, 0, 'byHeart'],
    [30, 1, 'byHeart'],
    [20, 1, 'byHeart'],
    [19, 1, 'effort'],
    [12, 1, 'effort'],
    [3, 1, 'effort'],
    [1, 1, 'effort'],
    [20, 4, 'effort'],
    [20, 5, 'forgot'],
    [2, 2, 'forgot'],
  ])('%s palavras com %s erros: %s', (words, misses, answer) => {
    expect(rate(words, misses)).toBe(answer);
  });
});
