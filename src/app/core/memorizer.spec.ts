import { addDays, daysBetween, localDay } from './local-day';
import { createMemorizer, describeDays, Memorizer, newProgress } from './memorizer';
import { Answer, Progress, Step } from './model';

const now = new Date(2026, 11, 23, 12);
const byHeartStep: Progress = { ...newProgress('v', now), step: 3 };
const ANSWERS: Answer[] = ['forgot', 'effort', 'byHeart'];

const noonOf = (day: string) => new Date(`${day}T12:00:00`);
const minutesAfter = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);

let m: Memorizer;
beforeAll(async () => {
  m = await createMemorizer();
});

/**
 * Parte do passo 3 e responde sempre no dia marcado; devolve os dias de cada intervalo.
 * Avança em blocos de 24 h: o FSRS conta frações de dia, e o horário de verão mudaria o resultado.
 */
function play(answers: Answer[]): number[] {
  let progress = byHeartStep;
  let at = now;
  return answers.map((answer) => {
    progress = m.answer(progress, answer, at);
    const days = daysBetween(localDay(at), progress.dueOn!);
    at = minutesAfter(at, days * 24 * 60);
    expect(localDay(at)).toBe(progress.dueOn);
    return days;
  });
}

describe('newProgress', () => {
  it('começa no passo 1, sem data nem memória', () => {
    expect(newProgress('v', now)).toEqual({
      verseId: 'v',
      step: 1,
      dueOn: null,
      memory: null,
      updatedAt: now.toISOString(),
    });
  });
});

describe('Memorizer', () => {
  it('avança, repete e volta no passo 2 sem marcar data', () => {
    const p: Progress = { ...newProgress('v', now), step: 2 };
    expect(m.answer(p, 'byHeart', now)).toMatchObject({ step: 3, dueOn: null });
    expect(m.answer(p, 'effort', now)).toMatchObject({ step: 2, dueOn: null });
    expect(m.answer(p, 'forgot', now)).toMatchObject({ step: 1, dueOn: null });
  });

  it('do passo 1 sempre avança, porque o texto está à vista', () => {
    for (const answer of ANSWERS) {
      expect(m.answer(newProgress('v', now), answer, now)).toMatchObject({ step: 2, dueOn: null });
    }
  });

  it('mantém data e memória enquanto o versículo esquecido sobe de novo', () => {
    const lapsed = m.answer(byHeartStep, 'forgot', now);
    for (const step of [1, 2] as Step[]) {
      for (const answer of ANSWERS) {
        const next = m.answer({ ...lapsed, step }, answer, minutesAfter(now, 10));
        expect(next.dueOn).toBe(lapsed.dueOn);
        expect(next.memory).toEqual(lapsed.memory);
      }
    }
  });

  it('atualiza updatedAt em toda resposta', () => {
    const later = minutesAfter(now, 10);
    for (const step of [1, 2, 3] as Step[]) {
      for (const answer of ANSWERS) {
        expect(m.answer({ ...byHeartStep, step }, answer, later).updatedAt).toBe(
          later.toISOString(),
        );
      }
    }
  });

  it('não altera o argumento', () => {
    const p = m.answer(byHeartStep, 'byHeart', now);
    const before = structuredClone(p);
    for (const answer of ANSWERS) m.answer(p, answer, noonOf(p.dueOn!));
    expect(p).toEqual(before);
  });

  it('espaça cada vez mais quando sabe de cor', () =>
    expect(play(Array(6).fill('byHeart'))).toEqual([1, 8, 25, 66, 165, 180]));

  it('espaça devagar quando lembra com esforço', () =>
    expect(play(Array(7).fill('effort'))).toEqual([1, 1, 1, 1, 2, 2, 3]));

  it('esquecer volta ao passo 2 e fica para hoje', () =>
    expect(m.answer(byHeartStep, 'forgot', now)).toMatchObject({ step: 2, dueOn: localDay(now) }));

  it('recitar de novo após esquecer fica para amanhã', () => {
    const lapsed = m.answer(byHeartStep, 'forgot', now);
    const later = minutesAfter(now, 10);
    const recovered = m.answer(lapsed, 'byHeart', later);
    expect(recovered.step).toBe(3);
    expect(m.answer(recovered, 'byHeart', later).dueOn).toBe(addDays(localDay(now), 1));
  });

  it('sobrevive a JSON.parse(JSON.stringify(progress))', () => {
    const p = m.answer(byHeartStep, 'byHeart', now);
    const stored: Progress = JSON.parse(JSON.stringify(p));
    expect(stored).toEqual(p);
    const next = noonOf(p.dueOn!);
    expect(m.answer(stored, 'byHeart', next)).toEqual(m.answer(p, 'byHeart', next));
  });

  it('não falha com o relógio atrasado', () => {
    const p = m.answer(byHeartStep, 'byHeart', now);
    const yesterday = new Date(now.getTime() - 86_400_000);
    expect(m.answer(p, 'byHeart', yesterday).dueOn! > localDay(yesterday)).toBe(true);
  });
});

describe('answerPlace', () => {
  const recited: Progress = {
    ...byHeartStep,
    dueOn: '2027-01-10',
    place: { dueOn: '2026-12-23', memory: null },
  };

  it('segue os mesmos intervalos do texto em "De cor"', () => {
    let progress = recited;
    let at = now;
    const days = Array.from({ length: 4 }, () => {
      progress = m.answerPlace(progress, 'byHeart', at);
      const interval = daysBetween(localDay(at), progress.place!.dueOn);
      at = minutesAfter(at, interval * 24 * 60);
      return interval;
    });
    expect(days).toEqual([1, 8, 25, 66]);
  });

  it('"Esqueci" repete hoje', () =>
    expect(m.answerPlace(recited, 'forgot', now).place?.dueOn).toBe(localDay(now)));

  it('só muda place e updatedAt, também sem place guardado', () => {
    const later = minutesAfter(now, 10);
    const known = { ...m.answer(byHeartStep, 'byHeart', now), place: recited.place };
    const { place: _, ...old } = known;
    for (const progress of [known, old]) {
      for (const answer of ANSWERS) {
        const before = structuredClone(progress);
        expect(m.answerPlace(progress, answer, later)).toEqual({
          ...before,
          updatedAt: later.toISOString(),
          place: {
            dueOn: expect.any(String),
            memory: expect.any(Object),
            startedOn: localDay(later),
          },
        });
        expect(progress).toEqual(before);
      }
    }
  });

  it('guarda o dia da primeira resposta', () => {
    const first = m.answerPlace(recited, 'forgot', now);
    const tomorrow = minutesAfter(now, 24 * 60);
    expect(first.place?.startedOn).toBe(localDay(now));
    expect(m.answerPlace(first, 'byHeart', tomorrow).place?.startedOn).toBe(localDay(now));
  });

  it('o primeiro dia vale para quem não tem memória, e não se inventa para quem já tem', () => {
    const { place } = m.answerPlace(recited, 'byHeart', now);
    const later = minutesAfter(now, 24 * 60);
    const stale = { ...recited, place: { ...recited.place!, startedOn: '2026-01-01' } };
    expect(m.answerPlace(stale, 'byHeart', later).place?.startedOn).toBe(localDay(later));

    const { startedOn: _, ...old } = place!;
    const answered = m.answerPlace({ ...recited, place: old }, 'byHeart', later);
    expect(answered.place).not.toHaveProperty('startedOn');
  });

  it('responder o texto não muda place', () => {
    const { place } = m.answerPlace(recited, 'byHeart', now);
    for (const step of [1, 2, 3] as Step[]) {
      for (const answer of ANSWERS) {
        expect(m.answer({ ...recited, step, place }, answer, now).place).toEqual(place);
      }
    }
  });

  it('sobrevive a JSON e ao relógio atrasado', () => {
    const p: Progress = JSON.parse(JSON.stringify(m.answerPlace(recited, 'byHeart', now)));
    const yesterday = new Date(now.getTime() - 86_400_000);
    expect(m.answerPlace(p, 'byHeart', yesterday).place!.dueOn > localDay(yesterday)).toBe(true);
  });
});

describe('describeDays', () => {
  it.each([
    [0, 'hoje'],
    [1, 'amanhã'],
    [8, 'em 8 dias'],
  ])('%s: %s', (days, text) => {
    expect(describeDays(days)).toBe(text);
  });
});
