import { forceCloseDatabase } from 'fake-indexeddb';
import { openDB } from 'idb';
import { Attempt, Entry, Review, Verse } from '../core/model';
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

/** Um banco como a versão 1 do app deixou: um versículo em cada um dos quatro passos antigos. */
async function openVersion1(name: string) {
  const old = await openDB(name, 1, {
    upgrade(db) {
      db.createObjectStore('verses', { keyPath: 'id' });
      db.createObjectStore('progress', { keyPath: 'verseId' });
      db.createObjectStore('reviews', { keyPath: 'id' }).createIndex('at', 'at');
      db.createObjectStore('settings');
    },
  });
  for (const step of [1, 2, 3, 4]) {
    await old.put('verses', entry(`v${step}`).verse);
    await old.put('progress', oldProgress(step));
    await old.put('reviews', oldReview(step));
  }
  await old.put('settings', { translationId: 'onbv' }, 'settings');
  return old;
}

const oldProgress = (step: number) => ({
  verseId: `v${step}`,
  step,
  dueOn: step > 2 ? `2026-12-2${step}` : null,
  memory: step > 2 ? { stability: step + 0.5, dueAt: at, lastReviewAt: null } : null,
  updatedAt: `2026-12-1${step}T12:00:00.000Z`,
});
const oldReview = (step: number) => ({
  id: `r${step}`,
  verseId: `v${step}`,
  step,
  answer: 'byHeart',
  at,
});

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
    (await openDB(name, 3)).close(); // versão mais nova que a do app: abrir falha
    const store = new IndexedDbStore(name);
    await expect(store.listEntries()).rejects.toMatchObject({ name: 'VersionError' });

    await new Promise((resolve) => (indexedDB.deleteDatabase(name).onsuccess = resolve));

    expect(await store.listEntries()).toEqual([]);
  });

  describe('banco da versão 1', () => {
    it('converte os passos e mantém todo o resto', async () => {
      const name = newName();
      (await openVersion1(name)).close();

      const { verses, progress, reviews, settings } = await new IndexedDbStore(name).readAll();

      expect(progress).toEqual([
        { ...oldProgress(1), step: 1 },
        { ...oldProgress(2), step: 2 },
        { ...oldProgress(3), step: 2 },
        { ...oldProgress(4), step: 3 },
      ]);
      expect(verses).toEqual(['v1', 'v2', 'v3', 'v4'].map((id) => entry(id).verse));
      expect(reviews).toEqual([1, 2, 3, 4].map(oldReview));
      expect(settings).toEqual({ translationId: 'onbv' });
      expect(await new IndexedDbStore(name).listReviews('v4')).toEqual([oldReview(4)]);
    });

    it('converte uma vez só', async () => {
      const name = newName();
      (await openVersion1(name)).close();
      const converted = await new IndexedDbStore(name).readAll();

      expect(await new IndexedDbStore(name).readAll()).toEqual(converted);
    });

    it('se a conversão falha no meio, nada muda e a próxima abertura converte', async () => {
      const name = newName();
      (await openVersion1(name)).close();
      const put = IDBObjectStore.prototype.put;
      let puts = 0;
      const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
        this: IDBObjectStore,
        ...args
      ) {
        if (++puts === 3) throw new Error('sem espaço');
        return put.apply(this, args);
      });
      const store = new IndexedDbStore(name);

      await expect(store.readAll()).rejects.toMatchObject({ name: 'AbortError' });
      spy.mockRestore();
      const old = await openDB(name);
      expect(old.version).toBe(1);
      expect(await old.getAll('progress')).toEqual([1, 2, 3, 4].map(oldProgress));
      old.close();

      const steps = (await store.readAll()).progress.map(({ step }) => step);
      expect(steps).toEqual([1, 2, 2, 3]);
    });

    it('espera a janela com a versão antiga fechar e então converte', async () => {
      const name = newName();
      const old = await openVersion1(name);
      const entries = new IndexedDbStore(name).listEntries();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect((await old.get('progress', 'v4')).step).toBe(4);

      old.close();

      expect((await entries).map(({ progress }) => progress.step)).toEqual([1, 2, 2, 3]);
    });
  });

  it('fecha a conexão para uma versão mais nova do app poder abrir', async () => {
    const name = newName();
    const store = new IndexedDbStore(name);
    await store.saveEntries([entry('v1')]);

    const newer = await openDB(name, 3);

    expect(newer.version).toBe(3);
    newer.close();
    await expect(store.listEntries()).rejects.toMatchObject({ name: 'VersionError' });
  });

  it('listReviews dá as do versículo, da mais antiga à mais recente, com a tentativa', async () => {
    const store = newStore();
    const attempt: Attempt = {
      words: 3,
      misses: [{ index: 1, word: 'de', kind: 'wrong', typed: 'xz' }],
      slips: 1,
      seconds: 12,
    };
    const late = { ...review('r1', '2026-12-24T12:00:00.000Z'), attempt };
    const early = review('r2', '2026-12-22T12:00:00.000Z');
    const other = { ...review('r3'), verseId: 'v10' };
    for (const item of [late, other, early]) {
      await store.recordReview(entry(item.verseId).progress, item);
    }
    const byIndex = vi.spyOn(IDBIndex.prototype, 'getAll');

    expect(await store.listReviews('v1')).toEqual([early, late]);
    expect(await store.listReviews('nada')).toEqual([]);
    expect(byIndex).toHaveBeenCalledTimes(2);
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
