import { BOOKS } from './books';
import { formatReference, parseReference } from './reference';

const reformat = (input: string) => {
  const ref = parseReference(input);
  return ref && formatReference(ref);
};

describe('parseReference', () => {
  it('separa livro, capítulo e versículos', () => {
    expect(parseReference('Salmos 23:1-3')).toEqual({ book: 'PSA', chapter: 23, from: 1, to: 3 });
    expect(parseReference('João 3:16')).toEqual({ book: 'JHN', chapter: 3, from: 16, to: 16 });
  });

  it.each([
    ['sl 23.1', 'Salmos 23:1'],
    ['1 co 13:4–7', '1 Coríntios 13:4-7'],
    ['1Coríntios 13:4-7', '1 Coríntios 13:4-7'],
    ['JOAO 3:16', 'João 3:16'],
    ['ex 20:3', 'Êxodo 20:3'],
    ['  Sl.  119 : 105 ', 'Salmos 119:105'],
    ['sl119:1', 'Salmos 119:1'],
    ['João 3:16-16', 'João 3:16'],
  ])('entende "%s"', (input, expected) => {
    expect(reformat(input)).toBe(expected);
  });

  it('distingue João de Jó pelo acento', () => {
    expect(reformat('Jo 3:16')).toBe('João 3:16');
    expect(reformat('JO 3:16')).toBe('João 3:16');
    expect(reformat('João 3:16')).toBe('João 3:16');
    expect(reformat('Jó 1:21')).toBe('Jó 1:21');
    expect(reformat('jó 1:21')).toBe('Jó 1:21');
    expect(reformat('JÓ 1:21')).toBe('Jó 1:21');
  });

  it.each([
    ['Cantares 2:4', 'Cântico dos Cânticos 2:4'],
    ['canticos 2:4', 'Cântico dos Cânticos 2:4'],
    ['Salmo 23:1', 'Salmos 23:1'],
    ['Atos dos Apóstolos 2:38', 'Atos 2:38'],
    ['Lamentações de Jeremias 3:22', 'Lamentações 3:22'],
  ])('aceita o nome alternativo em "%s"', (input, expected) => {
    expect(reformat(input)).toBe(expected);
  });

  it('aceita texto decomposto (NFD)', () => {
    expect(reformat('Jó 1:21'.normalize('NFD'))).toBe('Jó 1:21');
    expect(reformat('Êxodo 20:3'.normalize('NFD'))).toBe('Êxodo 20:3');
  });

  it('não confere se o capítulo existe', () => {
    expect(reformat('João 99:1')).toBe('João 99:1');
  });

  it.each([
    '',
    'João',
    'João 3',
    '3:16',
    'Xyz 1:1',
    'João 3:16-10',
    'João 0:1',
    'João 3:0',
    'João 3:16 e 17',
  ])('devolve null para "%s"', (input) => {
    expect(parseReference(input)).toBeNull();
  });
});

describe('formatReference', () => {
  it('volta ao mesmo valor em parseReference, em todos os livros', () => {
    for (const { code } of BOOKS) {
      for (const to of [2, 5]) {
        const ref = { book: code, chapter: 1, from: 2, to };
        expect(parseReference(formatReference(ref))).toEqual(ref);
      }
    }
  });

  it('lança erro para um código de livro desconhecido', () => {
    expect(() => formatReference({ book: 'XYZ', chapter: 1, from: 1, to: 1 })).toThrow('XYZ');
  });
});
