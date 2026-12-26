import { Entry, Step } from './model';
import { buildQueue, QueueItem, requeue } from './queue';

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

  it('só pede referências quando a tela aceita, na ordem da data do exercício', () => {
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
    const asked = (queue: QueueItem[]) =>
      queue.map(({ entry: { verse }, exercise }) => [verse.id, exercise]);

    expect(asked(buildQueue(entries, today))).toEqual([
      ['João 1:1', 'text'],
      ['João 1:2', 'text'],
      ['novo', 'text'],
    ]);
    expect(asked(buildQueue(entries, today, true))).toEqual([
      ['João 1:2', 'place'],
      ['João 1:3', 'place'],
      ['João 1:1', 'text'],
      ['novo', 'text'],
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
