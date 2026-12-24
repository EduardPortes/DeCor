import { TestBed } from '@angular/core/testing';
import { ApiKeyStore, BibleError, BibleSource, Translation } from '../data/bible-source';
import { Connection } from './connection';

const KEY = 'chave-de-teste';
const translations: Translation[] = [
  { id: 't1', name: 'Bíblia de Teste', abbreviation: 'BT', copyright: '' },
];

describe('Connection', () => {
  let saved: string | null;
  const checkKey = vi.fn<(key: string) => Promise<Translation[]>>();
  let connection: Connection;

  beforeEach(() => {
    saved = null;
    checkKey.mockReset().mockResolvedValue(translations);
    const keys: ApiKeyStore = {
      load: async () => saved,
      save: async (key) => void (saved = key),
      clear: async () => void (saved = null),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiKeyStore, useValue: keys },
        { provide: BibleSource, useValue: { checkKey } },
      ],
    });
    connection = TestBed.inject(Connection);
  });

  it('testa a chave, sem espaços em volta, guarda e devolve as traduções', async () => {
    expect(await connection.hasKey()).toBe(false);

    expect(await connection.connect(`  ${KEY}\n`)).toEqual(translations);

    expect(checkKey).toHaveBeenCalledWith(KEY);
    expect(saved).toBe(KEY);
    expect(await connection.hasKey()).toBe(true);
  });

  it('só guarda depois que o teste dá certo', async () => {
    checkKey.mockImplementation(async () => {
      expect(saved).toBeNull();
      return translations;
    });

    await connection.connect(KEY);

    expect(saved).toBe(KEY);
  });

  it.each(['invalid-key', 'offline', 'limit'] as const)(
    'com %s repassa o erro e mantém a chave anterior',
    async (kind) => {
      saved = 'chave-anterior-de-teste';
      checkKey.mockRejectedValue(new BibleError(kind));

      await expect(connection.connect(KEY)).rejects.toMatchObject({ kind });

      expect(saved).toBe('chave-anterior-de-teste');
    },
  );

  it('guarda a chave que funciona mesmo sem tradução em português', async () => {
    checkKey.mockResolvedValue([]);

    expect(await connection.connect(KEY)).toEqual([]);
    expect(saved).toBe(KEY);
  });

  it('disconnect apaga a chave', async () => {
    saved = KEY;

    await connection.disconnect();

    expect(saved).toBeNull();
    expect(await connection.hasKey()).toBe(false);
  });
});
