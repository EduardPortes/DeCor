import { forceCloseDatabase } from 'fake-indexeddb';
import { openDB } from 'idb';
import { Entry, Review, Verse } from '../core/model';
import { IndexedDbStore } from './indexeddb-store';

let databases = 0;
const newName = () => `decor-test-${++databases}`;
const newStore = () => new IndexedDbStore(newName());

const at = '2026-12-23T12:00:00.000Z';
const unclonable = () => 1;

function entry(id: string, verse: Partial<Verse> = {}): Entry {
  return {
    verse: {
      id,
      reference: 'Jo 3:16',
      translation: 'bl',
      text: 'texto de teste',
      createdAt: at,
      updatedAt: at,
      deletedAt: null,
      ...verse,
    },
    progress: { verseId: id, step: 1, dueOn: null, memory: null, updatedAt: at },
  };
}

function review(id: string, instant = at): Review {
  return { id, verseId: 'v1', step: 1, answer: 'byHeart', at: instant };
}

function stubStorage(storage: unknown): void {
  Object.defineProperty(navigator, 'storage', { configurable: true, value: storage });
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'storage');
  vi.restoreAllMocks();
});

describe('IndexedDbStore', () => {
  it('altera um versículo a partir do que está guardado, sem tocar no progresso', async () => {
    const store = newStore();
    await store.saveEntries([entry('v1')]);

    await store.updateVerse('v1', (verse) => ({ ...verse, text: `${verse.text} novo` }));
    await store.updateVerse('v1', () => null);

    expect(await store.getEntry('v1')).toEqual(entry('v1', { text: 'texto de teste novo' }));
  });

  it('não altera um versículo apagado ou que não existe', async () => {
    const store = newStore();
    await store.saveEntries([entry('v1', { deletedAt: at })]);
    const change = vi.fn(() => entry('v1').verse);

    await store.updateVerse('v1', change);
    await store.updateVerse('nada', change);

    expect(change).not.toHaveBeenCalled();
    expect((await store.readAll()).verses).toEqual([entry('v1', { deletedAt: at }).verse]);
  });

  it('não deixa outra gravação entrar entre ler e alterar', async () => {
    const store = newStore();
    await store.saveEntries([entry('v1')]);

    const update = store.updateVerse('v1', (verse) => ({ ...verse, text: 'conferido' }));
    const erase = store.saveVerse(entry('v1', { deletedAt: at }).verse);
    await Promise.all([update, erase]);

    expect((await store.readAll()).verses).toEqual([entry('v1', { deletedAt: at }).verse]);
  });

  it('mostra as entradas salvas a outra instância do mesmo banco', async () => {
    const name = newName();
    await new IndexedDbStore(name).saveEntries([entry('v1'), entry('v2')]);

    const other = new IndexedDbStore(name);

    expect(await other.listEntries()).toEqual([entry('v1'), entry('v2')]);
    expect(await other.getEntry('v2')).toEqual(entry('v2'));
    expect(await other.getEntry('nada')).toBeNull();
  });

  it('esconde o verso apagado das entradas, mas o mantém em readAll', async () => {
    const store = newStore();
    await store.saveEntries([entry('v1'), entry('v2', { deletedAt: at })]);

    expect(await store.listEntries()).toEqual([entry('v1')]);
    expect(await store.getEntry('v2')).toBeNull();
    const snapshot = await store.readAll();
    expect(snapshot.verses.map((verse) => verse.id)).toEqual(['v1', 'v2']);
    expect(snapshot.progress).toHaveLength(2);
  });

  it('ignora verso sem progresso e progresso sem verso', async () => {
    const store = newStore();
    await store.saveVerse(entry('so-verso').verse);
    await store.recordReview(entry('so-progresso').progress, review('r1'));

    expect(await store.listEntries()).toEqual([]);
    expect(await store.getEntry('so-verso')).toBeNull();
    expect(await store.getEntry('so-progresso')).toBeNull();
  });

  it('saveVerse troca o verso sem tocar no progresso', async () => {
    const store = newStore();
    await store.saveEntries([entry('v1')]);

    await store.saveVerse(entry('v1', { text: 'outro texto' }).verse);

    expect(await store.getEntry('v1')).toEqual(entry('v1', { text: 'outro texto' }));
  });

  it('saveEntries grava tudo ou nada', async () => {
    const store = newStore();
    const broken = entry('v2', { text: unclonable as unknown as string });

    await expect(store.saveEntries([entry('v1'), broken])).rejects.toMatchObject({
      name: 'DataCloneError',
    });

    expect((await store.readAll()).verses).toEqual([]);
    expect((await store.readAll()).progress).toEqual([]);
  });

  it('recordReview grava o progresso e a revisão', async () => {
    const store = newStore();
    await store.saveEntries([entry('v1')]);
    const progress = { ...entry('v1').progress, step: 2 as const };

    await store.recordReview(progress, review('r1'));

    expect((await store.getEntry('v1'))?.progress).toEqual(progress);
    expect((await store.readAll()).reviews).toEqual([review('r1')]);
  });

  it('recordReview não muda o progresso quando a revisão não pode ser gravada', async () => {
    const store = newStore();
    await store.saveEntries([entry('v1')]);
    const progress = { ...entry('v1').progress, step: 2 as const };
    const broken = { ...review('r1'), at: unclonable } as unknown as Review;

    await expect(store.recordReview(progress, broken)).rejects.toMatchObject({
      name: 'DataCloneError',
    });

    expect((await store.getEntry('v1'))?.progress).toEqual(entry('v1').progress);
    expect((await store.readAll()).reviews).toEqual([]);
  });

  it('listReviewsSince inclui o instante exato e exclui o anterior', async () => {
    const store = newStore();
    const before = review('r1', '2026-12-23T11:59:59.999Z');
    const exact = review('r2', at);
    const after = review('r3', '2026-12-23T12:00:00.001Z');
    for (const item of [after, before, exact]) {
      await store.recordReview(entry('v1').progress, item);
    }

    expect(await store.listReviewsSince(at)).toEqual([exact, after]);
  });

  it('usa a tradução padrão em banco vazio e guarda a escolhida', async () => {
    const store = newStore();
    expect(await store.loadSettings()).toEqual({ translationId: '' });

    await store.saveSettings({ translationId: 'onbv' });

    expect(await store.loadSettings()).toEqual({ translationId: 'onbv' });
  });

  it('copia tudo para outro banco, substituindo o que havia', async () => {
    const source = newStore();
    await source.saveEntries([entry('v1'), entry('v2', { deletedAt: at })]);
    await source.recordReview(entry('v1').progress, review('r1'));
    await source.saveSettings({ translationId: 'onbv' });
    const target = newStore();
    await target.saveEntries([entry('antigo')]);
    await target.recordReview(entry('antigo').progress, review('r-antigo'));

    await target.replaceAll(await source.readAll());

    expect(await target.readAll()).toEqual(await source.readAll());
  });

  it('replaceAll mantém os dados antigos quando falha', async () => {
    const store = newStore();
    await store.saveEntries([entry('v1')]);
    await store.saveSettings({ translationId: 'onbv' });
    const before = await store.readAll();
    const broken = { ...review('r1'), at: unclonable } as unknown as Review;

    await expect(
      store.replaceAll({
        verses: [entry('v2').verse],
        progress: [],
        reviews: [broken],
        settings: { translationId: 'bl' },
      }),
    ).rejects.toMatchObject({ name: 'DataCloneError' });

    expect(await store.readAll()).toEqual(before);
  });

  it('tenta abrir o banco de novo depois de uma abertura que falhou', async () => {
    const name = newName();
    (await openDB(name, 2)).close(); // versão mais nova que a do app: abrir falha
    const store = new IndexedDbStore(name);
    await expect(store.listEntries()).rejects.toMatchObject({ name: 'VersionError' });

    await new Promise((resolve) => (indexedDB.deleteDatabase(name).onsuccess = resolve));

    expect(await store.listEntries()).toEqual([]);
  });

  it('reabre o banco quando o navegador fecha a conexão', async () => {
    const open = vi.spyOn(indexedDB, 'open');
    const store = newStore();
    await store.saveEntries([entry('v1')]);
    const connection = open.mock.results[0].value.result;
    const closed = new Promise((resolve) => connection.addEventListener('close', resolve));

    forceCloseDatabase(connection);
    await closed;

    expect(await store.listEntries()).toEqual([entry('v1')]);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('pede armazenamento persistente uma única vez', async () => {
    const persist = vi.fn().mockResolvedValue(false);
    stubStorage({ persist });
    const store = newStore();

    await store.saveEntries([entry('v1')]);
    await store.saveEntries([entry('v2')]);

    expect(persist).toHaveBeenCalledTimes(1);
    expect(await store.listEntries()).toHaveLength(2);
  });

  it.each([
    ['não existe', undefined],
    ['não tem persist', {}],
    ['rejeita', { persist: () => Promise.reject(new Error('negado')) }],
    [
      'lança',
      {
        persist: () => {
          throw new Error('negado');
        },
      },
    ],
  ])('salva mesmo quando navigator.storage %s', async (_, storage) => {
    stubStorage(storage);
    const store = newStore();

    await store.saveEntries([entry('v1')]);

    expect(await store.listEntries()).toEqual([entry('v1')]);
  });
});
