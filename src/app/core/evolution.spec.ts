import { evolutionOf, hardestWords, percent, placeEvolutionOf } from './evolution';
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
    const empty = {
      attempts: 0,
      seconds: null,
      points: [],
      compared: 0,
      comparedStep: null,
      first: null,
      latest: null,
      hardWords: [],
    };
    expect(evolutionOf(TEXT, [])).toEqual(empty);
    expect(evolutionOf(TEXT, [review(1, 3, null)])).toEqual(empty);
  });

  it('dá a precisão das tentativas, da mais antiga à mais recente, sem Escrever nem as respostas antigas', () => {
    const reviews = [
      review(3, 2, []),
      review(1, 3, null),
      review(2, 1, [miss(0, 'Casa')]),
      review(4, 3, [miss(0, 'Casa'), miss(1, 'azul')]),
    ];

    expect(evolutionOf(TEXT, reviews).points).toEqual([
      { at: day(3), step: 2, accuracy: 1 },
      { at: day(4), step: 3, accuracy: 0.5 },
    ]);
  });

  it('conta também as de Escrever em tentativas, no tempo da mais recente e nos erros', () => {
    const last = review(3, 1, [miss(0, 'Casa')]);
    last.attempt!.seconds = 42;
    const reviews = [last, review(1, 3, null), review(2, 2, [])];

    expect(evolutionOf(TEXT, reviews)).toMatchObject({
      attempts: 2,
      seconds: 42,
      points: [{ at: day(2) }],
      hardWords: [{ word: 'Casa', misses: 1 }],
    });
  });

  it('compara só as tentativas de De cor', () => {
    const reviews = [
      review(1, 2, []),
      review(2, 3, [miss(0, 'Casa'), miss(1, 'azul')]),
      review(3, 3, [miss(0, 'Casa')]),
      review(4, 2, []),
    ];
    expect(evolutionOf(TEXT, reviews)).toMatchObject({
      compared: 2,
      comparedStep: 3,
      first: 0.5,
      latest: 0.75,
    });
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
    ).toMatchObject({ comparedStep: 2, first: 0.5, latest: 1 });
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

  it('ignora as respostas sobre a referência', () => {
    const text = review(1, 3, [miss(0, 'Casa')]);
    const place = { book: 'JHN', chapter: 3, verse: 16, seconds: 5 };
    const reviews = [
      text,
      { ...review(2, 3, null), place: { ...place, learning: false } },
      { ...review(3, 2, null), place: { ...place, learning: true } },
    ];
    expect(evolutionOf(TEXT, reviews)).toEqual(evolutionOf(TEXT, [text]));
  });

  it('uma tentativa sem palavras vale precisão inteira', () => {
    expect(evolutionOf('...', [review(1, 3, [], 0)]).latest).toBe(1);
  });
});

describe('placeEvolutionOf', () => {
  const answered = (
    date: number,
    [book, chapter, verse]: [string, number, number],
    learning = false,
  ): Review => ({
    ...review(date, 3, null),
    place: { book, chapter, verse, seconds: 5, learning },
  });
  const DONT_KNOW: [string, number, number] = ['', 0, 0];

  it('sem respostas não tem nada a mostrar; ao aprender e do texto não contam', () => {
    const empty = { answers: [], right: 0, confusions: [] };
    expect(placeEvolutionOf('Salmos 119:11', [])).toEqual(empty);
    const others = [review(1, 3, []), answered(2, ['PSA', 119, 105], true)];
    expect(placeEvolutionOf('Salmos 119:11', others)).toEqual(empty);
  });

  it('é null para uma referência que o app não entende', () => {
    expect(placeEvolutionOf('Ref 1', [answered(1, ['PSA', 119, 11])])).toBeNull();
    expect(placeEvolutionOf('João 3:1618', [answered(1, ['JHN', 3, 161])])).toBeNull();
  });

  it('julga as respostas da mais antiga à mais recente; só conta como certa a inteira', () => {
    const reviews = [
      answered(4, ['PSA', 119, 11]),
      answered(2, ['PSA', 119, 105]),
      answered(1, DONT_KNOW),
      answered(3, ['PSA', 118, 11]),
    ];
    expect(placeEvolutionOf('Salmos 119:11', reviews)).toMatchObject({
      answers: ['forgot', 'effort', 'forgot', 'byHeart'],
      right: 1,
    });
  });

  it('junta as confusões iguais, as mais repetidas primeiro, sem "Não lembro"', () => {
    const reviews = [
      answered(1, ['PRO', 3, 5]),
      answered(2, ['PSA', 119, 105]),
      answered(3, DONT_KNOW),
      answered(4, DONT_KNOW),
      answered(5, ['PSA', 119, 11]),
      answered(6, ['PSA', 119, 105]),
    ];
    expect(placeEvolutionOf('Salmos 119:11', reviews)!.confusions).toEqual([
      { reference: 'Salmos 119:105', times: 2 },
      { reference: 'Provérbios 3:5', times: 1 },
    ]);
  });

  it('compara com a referência de agora e, em um trecho, com o começo dele', () => {
    const reviews = [answered(1, ['JHN', 3, 16]), answered(2, ['JHN', 3, 17])];
    expect(placeEvolutionOf('João 3:16-18', reviews)).toEqual({
      answers: ['byHeart', 'effort'],
      right: 1,
      confusions: [{ reference: 'João 3:17', times: 1 }],
    });
    expect(placeEvolutionOf('João 3:17', reviews)!.answers).toEqual(['effort', 'byHeart']);
  });
});

describe('hardestWords', () => {
  it('junta a mesma palavra em lugares diferentes e ordena pela soma', () => {
    const words = [
      { index: 4, word: 'porta', misses: 3 },
      { index: 0, word: 'Que', misses: 2 },
      { index: 7, word: 'que', misses: 2 },
    ];
    expect(hardestWords(words, 5)).toEqual([
      { word: 'Que', misses: 4, indexes: [0, 7] },
      { word: 'porta', misses: 3, indexes: [4] },
    ]);
    expect(hardestWords(words, 1)).toHaveLength(1);
  });
});

describe('percent', () => {
  it.each([
    [0, '0%'],
    [0.666, '67%'],
    [0.996, '99%'],
    [1, '100%'],
  ])('%s vira %s: só sem erros chega a 100%%', (accuracy, expected) => {
    expect(percent(accuracy)).toBe(expected);
  });
});
