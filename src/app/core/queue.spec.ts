import { Entry, Step } from './model';
import { Progress } from './model';
import { buildQueue, FIRST_PLACES_PER_DAY, QueueItem, requeue } from './queue';

const today = '2026-12-23';

function entry(
  id: string,
  { step = 1 as Step, dueOn = null as string | null, createdAt = '2026-12-01T12:00:00.000Z' } = {},
): Entry {
  return {
    verse: {
      id,
      reference: id,
      translation: 'bl',
      text: 'texto de teste',
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    },
    progress: { verseId: id, step, dueOn, memory: null, updatedAt: createdAt },
  };
}

const ids = (queue: QueueItem[]) => queue.map(({ entry }) => entry.verse.id);
const asked = (queue: QueueItem[]) =>
  queue.map(({ entry: { verse }, exercise }) => [verse.id, exercise]);
const created = (second: number) => `2026-12-01T12:00:0${second}.000Z`;

describe('buildQueue', () => {
  it('põe os vencidos, depois os novos já começados, depois os novos, sem os de amanhã', () => {
    const entries = [
      entry('novo-2', { createdAt: created(2) }),
      entry('amanha', { step: 3, dueOn: '2026-12-24' }),
      entry('comecado-2', { step: 2, createdAt: created(4) }),
      entry('vence-hoje', { step: 3, dueOn: today }),
      entry('novo-1', { createdAt: created(1) }),
      entry('comecado-1', { step: 3, createdAt: created(3) }),
      entry('atrasado', { step: 2, dueOn: '2026-12-20' }),
    ];

    expect(ids(buildQueue(entries, today))).toEqual([
      'atrasado',
      'vence-hoje',
      'comecado-1',
      'comecado-2',
      'novo-1',
      'novo-2',
    ]);
  });

  it('desempata vencidos do mesmo dia pela criação', () => {
    const entries = [
      entry('b', { step: 3, dueOn: today, createdAt: created(2) }),
      entry('a', { step: 3, dueOn: today, createdAt: created(1) }),
    ];

    expect(ids(buildQueue(entries, today))).toEqual(['a', 'b']);
  });

  it('não altera a lista recebida', () => {
    const entries = [entry('b', { createdAt: created(2) }), entry('a', { createdAt: created(1) })];

    buildQueue(entries, today);

    expect(entries.map(({ verse }) => verse.id)).toEqual(['b', 'a']);
  });

  it('põe cada um na ordem da data do exercício que ele pede', () => {
    const place = (dueOn: string) => ({ dueOn, memory: null });
    const recited = (reference: string, dueOn: string, placeOn: string) => {
      const item = entry(reference, { step: 3, dueOn });
      return { ...item, progress: { ...item.progress, place: place(placeOn) } };
    };
    const entries = [
      recited('João 1:1', '2026-12-22', '2026-12-30'),
      recited('João 1:2', '2026-12-23', '2026-12-20'),
      recited('João 1:3', '2026-12-30', '2026-12-21'),
      entry('novo'),
    ];
    expect(asked(buildQueue(entries, today))).toEqual([
      ['João 1:2', 'place'],
      ['João 1:3', 'place'],
      ['João 1:1', 'text'],
      ['novo', 'text'],
    ]);
  });
});

describe('referências perguntadas pela primeira vez', () => {
  const memory = { reps: 1, lastReviewAt: '2026-12-10T12:00:00.000Z' };
  /** Um versículo já recitado; sem `progress`, só a referência dele venceu, e é inédita. */
  const recited = (verse: number, progress: Partial<Progress> = {}): Entry => {
    const item = entry(`João 1:${verse}`, { step: 3, dueOn: '2027-01-10' });
    return { ...item, progress: { ...item.progress, ...progress } };
  };
  /** Vencida há mais tempo quanto menor o dia. */
  const first = (day: number, dueOn = '2027-01-10') =>
    recited(day, { dueOn, place: { dueOn: `2026-12-0${day}`, memory: null } });
  const answeredToday = (verse: number, dueOn = '2026-12-24') =>
    recited(verse, {
      updatedAt: `${today}T12:00:00.000Z`,
      place: {
        dueOn,
        memory: { ...memory, lastReviewAt: `${today}T12:00:00.000Z` },
        startedOn: today,
      },
    });
  const DAYS = [1, 2, 3, 4, 5, 6, 7];
  const places = (...verses: number[]) => verses.map((verse) => [`João 1:${verse}`, 'place']);

  it('são no máximo 5 por dia, as mais atrasadas', () => {
    expect(FIRST_PLACES_PER_DAY).toBe(5);
    const entries = DAYS.map((day) => first(day)).reverse();
    expect(asked(buildQueue(entries, today))).toEqual(places(1, 2, 3, 4, 5));
  });

  it('as já respondidas hoje contam, e nenhuma volta quando passaram de 5', () => {
    const rest = DAYS.map((day) => first(day));
    const done = (count: number) => Array.from({ length: count }, (_, i) => answeredToday(20 + i));
    expect(asked(buildQueue([...rest, ...done(3)], today))).toEqual(places(1, 2));
    expect(asked(buildQueue([...rest, ...done(6)], today))).toEqual([]);
    expect(asked(buildQueue([...rest, ...done(5)], '2026-12-24'))).toHaveLength(10);
  });

  it('as repetições não entram no limite', () => {
    const forgotten = answeredToday(30, today);
    const known = Array.from({ length: 7 }, (_, i) =>
      recited(40 + i, { place: { dueOn: today, memory, startedOn: '2026-12-10' } }),
    );
    const queue = buildQueue([...DAYS.map((day) => first(day)), forgotten, ...known], today);
    // 4 inéditas, porque a esquecida de hoje já foi a primeira das 5.
    expect(asked(queue)).toEqual(places(1, 2, 3, 4, 30, 40, 41, 42, 43, 44, 45, 46));
  });

  it('a que ficou de fora não esconde o texto vencido, na ordem da data dele', () => {
    const entries = [
      ...DAYS.slice(0, 5).map((day) => first(day)),
      first(6, '2026-12-15'),
      first(7),
      recited(50, { dueOn: '2026-12-12' }),
    ];
    entries[7].progress.place = { dueOn: '2027-01-10', memory };
    expect(asked(buildQueue(entries, today))).toEqual([
      ...places(1, 2, 3, 4, 5),
      ['João 1:50', 'text'],
      ['João 1:6', 'text'],
    ]);
  });
});

describe('requeue', () => {
  const [a, b, c, x] = ['a', 'b', 'c', 'x'].map((id): QueueItem => ({
    entry: entry(id),
    exercise: 'text',
  }));

  it('recoloca depois de dois versículos', () => {
    expect(ids(requeue([a, b, c], x))).toEqual(['a', 'b', 'x', 'c']);
  });

  it('vai para o fim quando há menos de dois', () => {
    expect(ids(requeue([], x))).toEqual(['x']);
    expect(ids(requeue([a], x))).toEqual(['a', 'x']);
  });
});
