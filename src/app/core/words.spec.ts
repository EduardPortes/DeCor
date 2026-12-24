import { firstLetter, pickHidden, splitWords, Word } from './words';

const TEXT = 'Guardo tua palavra em meu coração, para eu não pecar contra ti.';
const QUOTED = '  “Eu sou o caminho”, disse — \n\t e a verdade;  “e a vida” ...';

const join = (words: Word[]) => words.map((w) => w.lead + w.core + w.trail).join(' ');
const collapse = (text: string) => text.trim().replace(/\s+/g, ' ');

describe('splitWords', () => {
  it('separa a pontuação da palavra', () => {
    const words = splitWords(TEXT);
    expect(words).toHaveLength(12);
    expect(words[5]).toEqual({ lead: '', core: 'coração', trail: ',' });
  });

  it('junta sinais soltos à palavra anterior e aceita quebras de linha', () => {
    expect(splitWords('“Eu sou —\n o caminho”')).toEqual([
      { lead: '“', core: 'Eu', trail: '' },
      { lead: '', core: 'sou', trail: ' —' },
      { lead: '', core: 'o', trail: '' },
      { lead: '', core: 'caminho', trail: '”' },
    ]);
  });

  it('junta sinais antes da primeira palavra ao começo dela', () => {
    expect(splitWords('— ... “Eu')).toEqual([{ lead: '— ... “', core: 'Eu', trail: '' }]);
  });

  it('devolve lista vazia quando não há palavras', () => {
    expect(splitWords('')).toEqual([]);
    expect(splitWords(' \n ')).toEqual([]);
    expect(splitWords('— ... “”')).toEqual([]);
  });

  it('um acento solto não é letra', () => {
    expect(splitWords('ʼEste ˆ dia')).toEqual([
      { lead: 'ʼ', core: 'Este', trail: ' ˆ' },
      { lead: '', core: 'dia', trail: '' },
    ]);
  });

  it('mantém palavras com hífen inteiras', () => {
    expect(splitWords('Bem-aventurados os mansos')[0].core).toBe('Bem-aventurados');
  });

  it('não perde nada do texto', () => {
    expect(join(splitWords(TEXT))).toBe(collapse(TEXT));
    expect(join(splitWords(QUOTED))).toBe(collapse(QUOTED));
  });
});

describe('pickHidden', () => {
  const indices = (hidden: boolean[]) => hidden.flatMap((is, i) => (is ? [i] : []));

  it('esconde metade das palavras, arredondada para cima', () => {
    expect(pickHidden(splitWords(TEXT), Math.random).filter(Boolean)).toHaveLength(6);
    const nine = splitWords('Eu sou o pão da vida, e eu sou');
    expect(pickHidden(nine, Math.random).filter(Boolean)).toHaveLength(5);
  });

  it('sem difíceis, sorteia entre todas, curtas ou longas', () => {
    const words = splitWords('Eu sou o caminho');
    const seen = new Set<string>();
    // Todos os sorteios possíveis de quatro palavras: 4 x 3 x 2.
    for (let i = 0; i < 24; i++) {
      const draws = [(i % 4) / 4, (i % 3) / 3, (i % 2) / 2];
      seen.add(String(indices(pickHidden(words, () => draws.shift()!))));
    }
    expect([...seen].sort()).toEqual(['0,1', '0,2', '0,3', '1,2', '1,3', '2,3']);
  });

  it('esconde primeiro as difíceis, mesmo curtas', () => {
    const words = splitWords(TEXT);
    for (const random of [() => 0, () => 0.5, () => 0.99]) {
      const hidden = pickHidden(words, random, [3, 8]); // "em" e "eu"
      expect(hidden.filter(Boolean)).toHaveLength(6);
      expect(hidden[3] && hidden[8]).toBe(true);
    }
  });

  it('com mais difíceis que vagas, sorteia entre elas', () => {
    const words = splitWords('um dois três quatro');
    const hard = [0, 1, 3];
    const picks = [0, 0.5, 0.99].map((value) => indices(pickHidden(words, () => value, hard)));
    for (const pick of picks) {
      expect(pick).toHaveLength(2);
      expect(pick.every((i) => hard.includes(i))).toBe(true);
    }
    expect(new Set(picks.map(String)).size).toBeGreaterThan(1);
    expect(hard).toEqual([0, 1, 3]);
  });

  it('ignora difíceis repetidas ou fora do texto', () => {
    const hidden = pickHidden(splitWords('um dois três quatro'), () => 0, [0, 0, 9]);
    expect(hidden).toHaveLength(4);
    expect(hidden.filter(Boolean)).toHaveLength(2);
    expect(hidden[0]).toBe(true);
  });

  it('esconde ao menos uma palavra, mesmo só com palavras curtas', () => {
    expect(pickHidden(splitWords('Eu sou'), () => 0).filter(Boolean)).toHaveLength(1);
  });

  it('não esconde nada quando não há palavras', () => {
    expect(pickHidden([], () => 0)).toEqual([]);
  });
});

describe('firstLetter', () => {
  it('dá a primeira letra com acento', () => {
    expect(firstLetter({ lead: '', core: 'Água', trail: '.' })).toBe('Á');
  });

  it('mantém o acento em texto decomposto (NFD)', () => {
    expect(firstLetter(splitWords('Água'.normalize('NFD'))[0])).toBe('Á'.normalize('NFD'));
  });
});
