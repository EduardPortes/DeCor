import { openDB } from 'idb';
import { BibleCache } from './bible-cache';

let databases = 0;
const newName = () => `decor-bible-test-${++databases}`;
const newCache = () => new BibleCache(newName());
const day = 24 * 60 * 60 * 1000;
const start = new Date('2026-12-23T12:00:00.000Z');

const loader = (...values: string[]) => {
  const load = vi.fn<() => Promise<string>>();
  for (const value of values) load.mockResolvedValueOnce(value);
  return load;
};

/** Uma carga que só termina quando o teste manda. */
function pending() {
  let resolve!: (value: string) => void;
  const promise = new Promise<string>((done) => (resolve = done));
  return { load: vi.fn(() => promise), resolve };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(start);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

async function savedKeys(name: string): Promise<IDBValidKey[]> {
  const db = await openDB(name);
  const keys = await db.getAllKeys('responses');
  db.close();
  return keys;
}

describe('BibleCache', () => {
  it('purge abre o banco e apaga os vencidos, também com o app aberto há dias', async () => {
    const name = newName();
    await new BibleCache(name).read('velha', loader('a'));

    const cache = new BibleCache(name);
    vi.setSystemTime(start.getTime() + 30 * day);
    await cache.purge();
    expect(await savedKeys(name)).toEqual([]);

    await cache.read('outra', loader('b'));
    vi.setSystemTime(start.getTime() + 60 * day);
    await cache.purge();
    expect(await savedKeys(name)).toEqual([]);
  });

  it('purge não falha quando o banco não abre', async () => {
    const name = newName();
    (await openDB(name, 2)).close();

    await expect(new BibleCache(name).purge()).resolves.toBeUndefined();
  });

  it('carrega uma vez e depois lê do banco, mesmo em outra instância', async () => {
    const name = newName();
    const load = loader('a', 'b');

    expect(await new BibleCache(name).read('k', load)).toBe('a');
    expect(await new BibleCache(name).read('k', load)).toBe('a');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('usa o banco decor-bible por padrão', async () => {
    await new BibleCache().read('k', loader('a'));

    expect((await indexedDB.databases()).map((db) => db.name)).toContain('decor-bible');
  });

  it('vale por 30 dias e depois carrega de novo', async () => {
    const cache = newCache();
    const load = loader('a', 'b');
    await cache.read('k', load);

    vi.setSystemTime(start.getTime() + 30 * day - 1);
    expect(await cache.read('k', load)).toBe('a');

    vi.setSystemTime(start.getTime() + 30 * day);
    expect(await cache.read('k', load)).toBe('b');
    expect(await cache.read('k', load)).toBe('b');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('não guarda falhas', async () => {
    const cache = newCache();
    const load = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('falhou'))
      .mockResolvedValueOnce('a');

    await expect(cache.read('k', load)).rejects.toThrow('falhou');

    expect(await cache.read('k', load)).toBe('a');
  });

  it('divide uma carga entre pedidos simultâneos', async () => {
    const cache = newCache();
    const { load, resolve } = pending();

    const both = Promise.all([cache.read('k', load), cache.read('k', load)]);
    resolve('a');

    expect(await both).toEqual(['a', 'a']);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('com fresh ignora o que está guardado e guarda o resultado novo', async () => {
    const cache = newCache();
    const load = loader('a', 'b');
    await cache.read('k', load);

    expect(await cache.read('k', load, { fresh: true })).toBe('b');
    expect(await cache.read('k', load)).toBe('b');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('clear apaga tudo', async () => {
    const cache = newCache();
    const load = loader('a', 'b');
    await cache.read('k', load);

    await cache.clear();

    expect(await cache.read('k', load)).toBe('b');
  });

  it('não guarda nem reaproveita uma carga que começou antes de clear', async () => {
    const cache = newCache();
    const old = pending();
    const first = cache.read('k', old.load);
    await vi.waitFor(() => expect(old.load).toHaveBeenCalled());

    await cache.clear();
    const second = cache.read('k', loader('nova'));
    old.resolve('velha');

    expect(await first).toBe('velha');
    expect(await second).toBe('nova');
    expect(await cache.read('k', loader('outra'))).toBe('nova');
  });

  it('lê da rede quando o banco não abre', async () => {
    const name = newName();
    (await openDB(name, 2)).close(); // versão mais nova: a abertura falha
    const cache = new BibleCache(name);

    expect(await cache.read('k', loader('a'))).toBe('a');
    await expect(cache.clear()).resolves.toBeUndefined();
  });

  it('apaga os vencidos quando o banco é aberto', async () => {
    const name = newName();
    await new BibleCache(name).read('velha', loader('a'));
    vi.setSystemTime(start.getTime() + day);
    await new BibleCache(name).read('recente', loader('b'));

    vi.setSystemTime(start.getTime() + 30 * day);
    await new BibleCache(name).read('outra', loader('c'));

    expect(await savedKeys(name)).toEqual(['outra', 'recente']);
  });

  it('continua lendo quando não consegue apagar os vencidos', async () => {
    const name = newName();
    await new BibleCache(name).read('k', loader('a'));
    vi.spyOn(IDBObjectStore.prototype, 'openCursor').mockImplementation(() => {
      throw new Error('falhou');
    });

    expect(await new BibleCache(name).read('k', loader('b'))).toBe('a');
  });

  it('não lê o que ficou de antes de um clear que não conseguiu apagar', async () => {
    const name = newName();
    const cache = new BibleCache(name);
    await cache.read('k', loader('velha'));
    vi.spyOn(IDBObjectStore.prototype, 'clear').mockImplementation(() => {
      throw new Error('falhou');
    });

    await cache.clear();

    expect(await savedKeys(name)).toEqual(['k']);
    expect(await new BibleCache(name).read('k', loader('nova'))).toBe('nova');
  });

  it('não usa o banco quando o localStorage está bloqueado', async () => {
    const cache = newCache();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    const load = loader('a', 'b');

    expect(await cache.read('k', load)).toBe('a');
    expect(await cache.read('k', load)).toBe('b');
    await expect(cache.clear()).resolves.toBeUndefined();
  });

  it('não guarda listas vazias', async () => {
    const cache = newCache();
    const load = vi
      .fn<() => Promise<string[]>>()
      .mockResolvedValueOnce([])
      .mockResolvedValue(['a']);

    expect(await cache.read('k', load)).toEqual([]);
    expect(await cache.read('k', load)).toEqual(['a']);
    expect(await cache.read('k', load)).toEqual(['a']);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
