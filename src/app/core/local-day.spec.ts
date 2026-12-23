import { addDays, daysBetween, localDay } from './local-day';

describe('localDay', () => {
  it('separa 23h59 de 0h01 no fuso do aparelho', () => {
    expect(localDay(new Date(2026, 11, 23, 23, 59))).toBe('2026-12-23');
    expect(localDay(new Date(2026, 11, 24, 0, 1))).toBe('2026-12-24');
  });

  it('completa mês e dia com zero', () => {
    expect(localDay(new Date(2027, 0, 5, 12))).toBe('2027-01-05');
  });
});

describe('addDays', () => {
  it('vira o mês e o ano', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });
});

describe('daysBetween', () => {
  it('desfaz addDays', () => {
    // Um ano inteiro de partidas atravessa qualquer mudança de horário de verão.
    for (let start = 0; start < 366; start++) {
      const day = addDays('2026-01-01', start);
      for (const days of [-30, -1, 0, 1, 180]) {
        expect(daysBetween(day, addDays(day, days))).toBe(days);
      }
    }
  });
});
