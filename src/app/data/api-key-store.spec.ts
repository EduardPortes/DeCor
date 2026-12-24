import { LocalApiKeyStore } from './api-key-store';

const newStore = () => {
  const changed = vi.fn(async () => {});
  return { changed, store: new LocalApiKeyStore(changed) };
};

afterEach(() => localStorage.clear());

describe('LocalApiKeyStore', () => {
  it('não tem chave no começo', async () => {
    expect(await newStore().store.load()).toBeNull();
  });

  it('guarda a chave sem os espaços das pontas em decor.api-bible-key', async () => {
    const { store } = newStore();

    await store.save('  chave-de-teste \n');

    expect(await store.load()).toBe('chave-de-teste');
    expect(localStorage.getItem('decor.api-bible-key')).toBe('chave-de-teste');
  });

  it('recusa chave vazia e mantém a anterior', async () => {
    const { store, changed } = newStore();
    await store.save('chave-de-teste');
    changed.mockClear();

    await expect(store.save('   ')).rejects.toThrow('Cole a chave da API.Bible.');

    expect(await store.load()).toBe('chave-de-teste');
    expect(changed).not.toHaveBeenCalled();
  });

  it('avisa quando a chave é criada, trocada ou apagada, já com o valor novo', async () => {
    const seen: (string | null)[] = [];
    const store = new LocalApiKeyStore(async () => {
      seen.push(localStorage.getItem('decor.api-bible-key'));
    });

    await store.save('chave-de-teste');
    await store.save('chave-de-teste-2');
    await store.clear();

    expect(seen).toEqual(['chave-de-teste', 'chave-de-teste-2', null]);
    expect(await store.load()).toBeNull();
  });

  it('avisa também quando a mesma chave é salva de novo, para renovar o que foi buscado', async () => {
    const { store, changed } = newStore();
    await store.save('chave-de-teste');

    await store.save(' chave-de-teste ');

    expect(changed).toHaveBeenCalledTimes(2);
  });
});
