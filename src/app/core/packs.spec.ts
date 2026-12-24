import { PACKS } from './packs';
import { formatReference, parseReference } from './reference';

describe('PACKS', () => {
  it('tem os seis temas, cada um com seu id', () => {
    expect(PACKS.map((pack) => pack.title)).toEqual([
      'Primeiros passos',
      'Ansiedade e paz',
      'Fé',
      'Oração',
      'Sabedoria',
      'Salmos conhecidos',
    ]);
    expect(new Set(PACKS.map((pack) => pack.id)).size).toBe(PACKS.length);
  });

  it.each(PACKS)('$title tem de 8 a 12 referências, sem repetição', ({ references }) => {
    expect(references.length).toBeGreaterThanOrEqual(8);
    expect(references.length).toBeLessThanOrEqual(12);
    expect(new Set(references).size).toBe(references.length);
  });

  it.each(PACKS)('$title está no formato de formatReference', ({ references }) => {
    for (const reference of references) {
      const parsed = parseReference(reference);
      expect(parsed, reference).not.toBeNull();
      expect(formatReference(parsed!)).toBe(reference);
    }
  });
});
