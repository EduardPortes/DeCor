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

  it('mantém palavras com hífen inteiras', () => {
    expect(splitWords('Bem-aventurados os mansos')[0].core).toBe('Bem-aventurados');
  });

  it('não perde nada do texto', () => {
    expect(join(splitWords(TEXT))).toBe(collapse(TEXT));
    expect(join(splitWords(QUOTED))).toBe(collapse(QUOTED));
  });
});

describe('pickHidden', () => {
  it('esconde um quarto das palavras, preferindo as de 4 letras ou mais', () => {
    const words = splitWords(TEXT);
    const hidden = pickHidden(words, () => 0.5);
    expect(hidden).toHaveLength(words.length);
    expect(hidden.filter(Boolean)).toHaveLength(3);
    words.forEach((w, i) => {
      if (hidden[i]) expect(w.core.length).toBeGreaterThanOrEqual(4);
    });
  });

  it('completa com palavras curtas só o que faltar', () => {
    const hidden = pickHidden(splitWords('Eu sou o pão da vida, e eu sou'), () => 0);
    expect(hidden.filter(Boolean)).toHaveLength(3);
    expect(hidden[5]).toBe(true); // "vida", a única longa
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
