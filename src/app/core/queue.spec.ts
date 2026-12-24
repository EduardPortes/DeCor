import { Entry, Step } from './model';
import { buildQueue, requeue } from './queue';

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

const ids = (entries: Entry[]) => entries.map((item) => item.verse.id);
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

    expect(ids(entries)).toEqual(['b', 'a']);
  });
});

describe('requeue', () => {
  const [a, b, c, x] = ['a', 'b', 'c', 'x'].map((id) => entry(id));

  it('recoloca depois de dois versículos', () => {
    expect(ids(requeue([a, b, c], x))).toEqual(['a', 'b', 'x', 'c']);
  });

  it('vai para o fim quando há menos de dois', () => {
    expect(ids(requeue([], x))).toEqual(['x']);
    expect(ids(requeue([a], x))).toEqual(['a', 'x']);
  });
});
