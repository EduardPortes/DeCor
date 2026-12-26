import { addDays, localDay } from './local-day';
import { createMemorizer, Memorizer, newProgress } from './memorizer';
import { Answer, Entry, Progress } from './model';
import {
  askableReference,
  Exercise,
  exerciseFor,
  isPlaceActive,
  ratePlace,
  withPlace,
} from './place';
import { parseReference } from './reference';

const noonOf = (day: string) => new Date(`${day}T12:00:00`);
const today = '2026-12-23';
const now = noonOf(today);
const daysAgo = (days: number) => noonOf(addDays(today, -days)).toISOString();

function entry(progress: Partial<Progress> = {}, reference = 'João 3:16'): Entry {
  const createdAt = daysAgo(60);
  return {
    verse: {
      id: 'v',
      reference,
      translation: 'bl',
      text: 'texto de teste',
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    },
    progress: { ...newProgress('v', new Date(createdAt)), ...progress },
  };
}

let m: Memorizer;
beforeAll(async () => {
  m = await createMemorizer();
});

/** Responde o texto como a sessão faz: progresso novo e, se for a hora, a data da referência. */
function answerText({ verse, progress }: Entry, answer: Answer, at: Date): Entry {
  return { verse, progress: withPlace(verse, progress, m.answer(progress, answer, at)) };
}

function answerPlace({ verse, progress }: Entry, answer: Answer, at: Date): Entry {
  return { verse, progress: m.answerPlace(progress, answer, at) };
}

describe('ratePlace', () => {
  it.each([
    ['João 3:16', 'JHN', 3, 16, 'byHeart'],
    ['João 3:16', 'JHN', 3, 17, 'effort'],
    ['João 3:16', 'JHN', 4, 16, 'forgot'],
    ['João 3:16', 'ROM', 3, 16, 'forgot'],
    ['João 3:16-18', 'JHN', 3, 16, 'byHeart'],
    ['João 3:16-18', 'JHN', 3, 17, 'effort'],
    ['João 3:16', '', 0, 0, 'forgot'], // "Não lembro"
  ] as const)('%s, com %s %s:%s: %s', (reference, book, chapter, verse, answer) => {
    expect(ratePlace(parseReference(reference)!, { book, chapter, verse })).toBe(answer);
  });
});

describe('askableReference', () => {
  it.each(['João 3:16', 'Salmos 119:176', 'João 3:16-1618', 'João 999:999'])('%s', (text) => {
    expect(askableReference(text)).toEqual(parseReference(text));
  });

  it.each(['Ref 1', 'João 3', 'João 3:1618', 'João 1000:1'])('%s não se pergunta', (text) => {
    expect(askableReference(text)).toBeNull();
  });
});

describe('withPlace', () => {
  const step3 = { step: 3, updatedAt: daysAgo(0) } as const;

  it('a primeira recitação cria place para o dia seguinte', () => {
    for (const answer of ['effort', 'byHeart'] as const) {
      expect(answerText(entry(step3), answer, now).progress.place).toEqual({
        dueOn: '2026-12-24',
        memory: null,
      });
    }
  });

  it('não cria ao esquecer, nos passos 1 e 2, nem com referência que não se entende', () => {
    const none = [
      answerText(entry(step3), 'forgot', now),
      answerText(entry({ step: 1 }), 'byHeart', now),
      answerText(entry({ step: 2 }), 'byHeart', now),
      answerText(entry(step3, 'Ref 1'), 'byHeart', now),
      answerText(entry(step3, 'João 3:1618'), 'byHeart', now),
    ];
    for (const { progress } of none) expect(progress).not.toHaveProperty('place');
  });

  it('no versículo antigo guarda a data que já valia', () => {
    const old = entry({ step: 3, dueOn: today, updatedAt: daysAgo(9) });
    expect(answerText(old, 'effort', now).progress.place).toEqual({
      dueOn: addDays(today, -8),
      memory: null,
    });
  });

  it('não muda a referência que já tem data', () => {
    const place = { dueOn: '2026-12-20', memory: null };
    const known = entry({ step: 3, dueOn: today, place });
    for (const answer of ['forgot', 'effort', 'byHeart'] as const) {
      expect(answerText(known, answer, now).progress.place).toEqual(place);
    }
  });
});

describe('exerciseFor', () => {
  const place = (dueOn: string) => ({ dueOn, memory: null });
  const updatedAt = daysAgo(30);

  it('passos 1 e 2 pedem só o texto, mesmo com a referência vencida', () => {
    for (const step of [1, 2] as const) {
      expect(exerciseFor(entry({ step }), today)).toBe('text');
      expect(exerciseFor(entry({ step, dueOn: today, place: place('2026-12-01') }), today)).toBe(
        'text',
      );
    }
  });

  it('no passo 3 sem nenhuma recitação pede o texto', () => {
    expect(exerciseFor(entry({ step: 3 }), today)).toBe('text');
  });

  it.each([
    ['nenhum venceu', '2026-12-24', '2026-12-24', null],
    ['só o texto', today, '2026-12-24', 'text'],
    ['só a referência', '2026-12-24', today, 'place'],
    ['os dois, texto mais atrasado', '2026-12-20', '2026-12-21', 'text'],
    ['os dois, referência mais atrasada', '2026-12-21', '2026-12-20', 'place'],
    ['empate', '2026-12-20', '2026-12-20', 'text'],
  ] as const)('%s', (_, dueOn, placeOn, expected) => {
    const item = entry({ step: 3, dueOn, updatedAt, place: place(placeOn) });
    expect(exerciseFor(item, today)).toBe(expected);
  });

  it('versículo antigo sem place conta como vencido desde o dia seguinte a updatedAt', () => {
    const answered = (days: number, dueOn = '2027-01-30') =>
      entry({ step: 3, dueOn, updatedAt: daysAgo(days) });

    expect(exerciseFor(answered(0), today)).toBeNull();
    expect(exerciseFor(answered(1), today)).toBe('place');
    expect(exerciseFor(answered(8, addDays(today, -6)), today)).toBe('place');
    expect(exerciseFor(answered(8, addDays(today, -7)), today)).toBe('text');
  });

  it('nunca pergunta uma referência que não se entende', () => {
    const free = (dueOn: string) =>
      entry({ step: 3, dueOn, updatedAt, place: place('2026-12-01') }, 'Ref 1');
    expect(exerciseFor(free('2026-12-24'), today)).toBeNull();
    expect(exerciseFor(free(today), today)).toBe('text');
  });

  it('nem uma que o formulário não sabe escrever, mesmo com data guardada', () => {
    for (const reference of ['João 3:1618', 'João 1234:5']) {
      for (const step of [1, 2] as const) {
        expect(exerciseFor(entry({ step }, reference), today)).toBe('text');
      }
      const known = (dueOn: string) =>
        entry({ step: 3, dueOn, updatedAt, place: place('2026-12-01') }, reference);
      expect(exerciseFor(known('2026-12-24'), today)).toBeNull();
      expect(exerciseFor(known(today), today)).toBe('text');
      expect(isPlaceActive(known(today))).toBe(false);
    }
  });

  it('quem foi respondido hoje impede o outro hoje, mas não amanhã', () => {
    const both = (dueOn: string, placeOn: string) =>
      entry({ step: 3, dueOn, updatedAt, place: place(placeOn) });

    const textDone = answerText(both('2026-12-20', '2026-12-21'), 'effort', now);
    expect(exerciseFor(textDone, today)).toBeNull();
    expect(exerciseFor(textDone, '2026-12-24')).toBe('place');

    const placeDone = answerPlace(both('2026-12-21', '2026-12-20'), 'effort', now);
    expect(exerciseFor(placeDone, today)).toBeNull();
    expect(exerciseFor(placeDone, '2026-12-24')).toBe('text');
  });

  it('com o relógio atrasado, a resposta da referência não passa por resposta do texto', () => {
    const start = entry({ step: 3, dueOn: '2026-12-20', updatedAt, place: place('2026-12-01') });
    const ahead = answerPlace(start, 'byHeart', noonOf('2026-12-27'));
    // O relógio voltou quatro dias: a memória da referência fica com o instante mais novo.
    const back = answerPlace(ahead, 'forgot', now);
    expect(back.progress.place?.memory?.['lastReviewAt']).toBe(noonOf('2026-12-27').toISOString());
    expect(exerciseFor(back, today)).toBe('place');
  });

  it('a referência esquecida continua sendo o exercício de hoje', () => {
    const item = entry({ step: 3, dueOn: today, updatedAt, place: place('2026-12-20') });
    expect(exerciseFor(answerPlace(item, 'forgot', now), today)).toBe('place');
  });

  it('esquecer o texto pausa a referência até voltar ao passo 3', () => {
    let item = entry({ step: 3, dueOn: '2026-12-10', updatedAt, place: place('2026-12-12') });
    const yesterday = noonOf('2026-12-22');
    item = answerText(item, 'forgot', yesterday);
    expect(item.progress.step).toBe(2);
    expect(exerciseFor(item, today)).toBe('text');

    // Subiu hoje: ainda é o dia do texto, embora a referência esteja mais atrasada.
    item = answerText(item, 'byHeart', now);
    expect(item.progress.step).toBe(3);
    expect(exerciseFor(item, today)).toBe('text');

    item = answerText(item, 'byHeart', now);
    expect(exerciseFor(item, today)).toBeNull();
    expect(exerciseFor(item, '2026-12-24')).toBe('place');
  });
});

describe('trinta dias', () => {
  /** Responde o que cada dia pede, sempre com a mesma resposta em cada exercício. */
  function month(start: Entry, answers: Record<Exercise, Answer>): (Exercise | null)[] {
    let item = start;
    return Array.from({ length: 30 }, (_, i) => {
      const at = noonOf(addDays(today, i));
      const exercise = exerciseFor(item, localDay(at));
      if (exercise === 'text') item = answerText(item, answers['text'], at);
      if (exercise === 'place') item = answerPlace(item, answers['place'], at);
      expect(exercise && exerciseFor(item, localDay(at))).toBeNull(); // no máximo um por dia
      return exercise;
    });
  }
  const count = (days: (Exercise | null)[], exercise: Exercise) =>
    days.filter((day) => day === exercise).length;
  const recent = () => entry({ step: 3, updatedAt: daysAgo(0) });
  const old = () => entry({ step: 3, dueOn: today, updatedAt: daysAgo(1) });

  it('o texto difícil não adia a referência, também no versículo antigo', () => {
    // No dia seguinte à primeira recitação os dois vencem juntos: empate, o texto.
    for (const [start, firstPlace] of [
      [recent(), 2],
      [old(), 1],
    ] as const) {
      const days = month(start, { text: 'effort', place: 'byHeart' });
      expect(days.indexOf('place')).toBe(firstPlace);
      expect(count(days, 'place')).toBeGreaterThanOrEqual(3); // 1, 8 e 25 dias
    }
  });

  it('a referência difícil não adia o texto', () => {
    const days = month(recent(), { text: 'byHeart', place: 'effort' });
    expect(count(days, 'text')).toBeGreaterThanOrEqual(3);
    expect(count(days, 'place')).toBeGreaterThan(8);
  });

  it('com os dois difíceis, eles se revezam', () => {
    const days = month(recent(), { text: 'effort', place: 'effort' });
    expect(days.slice(0, 7)).toEqual(['text', 'text', 'place', 'text', 'place', 'text', 'place']);
  });
});
