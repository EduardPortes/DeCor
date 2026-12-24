import { evolutionOf } from './evolution';
import { Miss, Review, Step } from './model';

const TEXT = '“Casa azul, porta verde.”';
const miss = (index: number, word: string): Miss => ({ index, word, kind: 'wrong', typed: 'xz' });
const day = (date: number) => `2026-12-0${date}T12:00:00.000Z`;

function review(date: number, step: Step, misses: Miss[] | null, words = 4): Review {
  return {
    id: `r${date}`,
    verseId: 'v1',
    step,
    answer: 'effort',
    at: day(date),
    ...(misses && { attempt: { words, misses, slips: 0, seconds: 9 } }),
  };
}

describe('evolutionOf', () => {
  it('sem tentativas medidas não tem nada a mostrar', () => {
    const empty = { points: [], first: null, latest: null, hardWords: [] };
    expect(evolutionOf(TEXT, [])).toEqual(empty);
    expect(evolutionOf(TEXT, [review(1, 3, null)])).toEqual(empty);
  });

  it('dá a precisão de cada tentativa, da mais antiga à mais recente, sem as respostas antigas', () => {
    const reviews = [
      review(3, 2, []),
      review(1, 3, null),
      review(2, 1, [miss(0, 'Casa')]),
      review(4, 3, [miss(0, 'Casa'), miss(1, 'azul')]),
    ];

    expect(evolutionOf(TEXT, reviews).points).toEqual([
      { at: day(2), step: 1, accuracy: 0.75 },
      { at: day(3), step: 2, accuracy: 1 },
      { at: day(4), step: 3, accuracy: 0.5 },
    ]);
  });

  it('compara só as tentativas de De cor', () => {
    const reviews = [
      review(1, 2, []),
      review(2, 3, [miss(0, 'Casa'), miss(1, 'azul')]),
      review(3, 3, [miss(0, 'Casa')]),
      review(4, 2, []),
    ];
    expect(evolutionOf(TEXT, reviews)).toMatchObject({ first: 0.5, latest: 0.75 });
  });

  it('sem nenhuma de De cor, compara as de Completar, e nunca as de Escrever', () => {
    const typed = review(1, 1, [miss(0, 'Casa')]);
    expect(evolutionOf(TEXT, [typed])).toMatchObject({ first: null, latest: null });
    expect(
      evolutionOf(TEXT, [
        typed,
        review(2, 2, [miss(0, 'Casa'), miss(1, 'azul')]),
        review(3, 2, []),
      ]),
    ).toMatchObject({ first: 0.5, latest: 1 });
  });

  it('soma os erros por palavra, as mais erradas primeiro', () => {
    const reviews = [
      review(1, 1, [miss(0, 'Casa'), miss(3, 'verde')]),
      review(2, 2, [miss(3, 'verde'), miss(1, 'azul')]),
    ];
    expect(evolutionOf(TEXT, reviews).hardWords).toEqual([
      { index: 3, word: 'verde', misses: 2 },
      { index: 0, word: 'Casa', misses: 1 },
      { index: 1, word: 'azul', misses: 1 },
    ]);
  });

  it('não conta o erro de uma palavra que mudou de lugar ou saiu do texto', () => {
    const reviews = [review(1, 3, [miss(0, 'azul'), miss(1, 'azul'), miss(9, 'fim')])];
    expect(evolutionOf(TEXT, reviews).hardWords).toEqual([{ index: 1, word: 'azul', misses: 1 }]);
  });

  it('uma tentativa sem palavras vale precisão inteira', () => {
    expect(evolutionOf('...', [review(1, 3, [], 0)]).latest).toBe(1);
  });
});
