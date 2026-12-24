import { ApiBibleSource } from './api-bible-source';
import { BibleCache } from './bible-cache';
import { ApiKeyStore, BibleError, BibleErrorKind } from './bible-source';
import { Fums } from './fums';

const KEY = 'chave-de-teste';
const BASE = 'https://rest.api.bible/v1';
const TEXT_PARAMS =
  'content-type=text&include-verse-numbers=false&include-titles=false&include-notes=false';
const jn316 = { book: 'JHN', chapter: 3, from: 16, to: 16 };

class MemoryKeys extends ApiKeyStore {
  constructor(public key: string | null = KEY) {
    super();
  }
  async load() {
    return this.key;
  }
  async save(key: string) {
    this.key = key;
  }
  async clear() {
    this.key = null;
  }
}

const fetchMock = vi.fn<typeof fetch>();
const fums = { report: vi.fn() } as unknown as Fums;
let databases = 0;

function newSource(keys = new MemoryKeys()) {
  return new ApiBibleSource(keys, new BibleCache(`bible-source-${++databases}`), fums);
}

function answer(data: unknown, meta?: unknown, status = 200): void {
  fetchMock.mockImplementation(
    async () => new Response(JSON.stringify({ data, meta }), { status }),
  );
}

const passageData = (content: string, extra: object = {}) => ({
  id: 'JHN.3.16',
  reference: 'João 3:16',
  content,
  copyright: 'Créditos de teste',
  ...extra,
});

async function failure(promise: Promise<unknown>, kind: BibleErrorKind): Promise<void> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(BibleError);
  const bible = error as BibleError;
  expect(bible.kind).toBe(kind);
  expect(`${bible.message} ${bible.stack} ${JSON.stringify(bible)}`).not.toContain(KEY);
  expect(bible.cause).toBeUndefined();
}

function expectCall(path: string): void {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe(`${BASE}${path}`);
  expect(String(url)).not.toContain(KEY);
  expect(new Headers(init?.headers).get('api-key')).toBe(KEY);
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.mocked(fums.report).mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ApiBibleSource.purgeExpired', () => {
  it('apaga o que venceu sem usar a rede nem precisar de chave', async () => {
    const cache = new BibleCache(`bible-source-${++databases}`);
    const purge = vi.spyOn(cache, 'purge');

    await new ApiBibleSource(new MemoryKeys(null), cache, fums).purgeExpired();

    expect(purge).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('ApiBibleSource.translations', () => {
  it('lista as traduções em português, preferindo os nomes locais', async () => {
    answer([
      {
        id: 't1',
        name: 'Test Bible',
        nameLocal: 'Bíblia de Teste',
        abbreviation: 'TB',
        abbreviationLocal: 'BT',
        copyright: '<p>Créditos &amp; direitos</p><p>de teste</p>',
      },
      { id: 't2', name: 'Outra', abbreviation: 'OU' },
    ]);

    expect(await newSource().translations()).toEqual([
      {
        id: 't1',
        name: 'Bíblia de Teste',
        abbreviation: 'BT',
        copyright: 'Créditos & direitos de teste',
      },
      { id: 't2', name: 'Outra', abbreviation: 'OU', copyright: '' },
    ]);
    expectCall('/bibles?language=por&include-full-details=true');
  });
});

describe('ApiBibleSource.checkKey', () => {
  it('lista com a chave candidata, sem guardá-la e sem usar o cache', async () => {
    answer([{ id: 't1', name: 'Uma', abbreviation: 'UM' }]);
    const keys = new MemoryKeys(null);
    const source = newSource(keys);

    await source.checkKey(KEY);
    expect(await source.checkKey(KEY)).toEqual([
      { id: 't1', name: 'Uma', abbreviation: 'UM', copyright: '' },
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get('api-key')).toBe(KEY);
    expect(String(fetchMock.mock.calls[0][0])).not.toContain(KEY);
    expect(keys.key).toBeNull();
  });

  it('usa a candidata mesmo com outra chave salva e a lista dela no cache', async () => {
    answer([{ id: 't1', name: 'Uma', abbreviation: 'UM' }]);
    const source = newSource(new MemoryKeys('chave-anterior-de-teste'));
    await source.translations();
    fetchMock.mockImplementation(async () => new Response('', { status: 401 }));

    await failure(source.checkKey(KEY), 'invalid-key');

    expect(new Headers(fetchMock.mock.calls[1][1]?.headers).get('api-key')).toBe(KEY);
  });

  it('chave vazia não chama a rede nem usa a salva', async () => {
    await failure(newSource().checkKey(''), 'no-key');

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('ApiBibleSource.books', () => {
  it('devolve só os 66 livros, na ordem canônica, sem capítulos sem número', async () => {
    answer([
      { id: 'JHN', chapters: [{ number: 'intro' }, { number: '1' }, { number: '2' }] },
      { id: 'TOB', chapters: [{ number: '1' }] },
      { id: 'GEN', chapters: [{ number: '1' }] },
    ]);

    expect(await newSource().books('t1')).toEqual([
      { book: 'GEN', chapters: [1] },
      { book: 'JHN', chapters: [1, 2] },
    ]);
    expectCall('/bibles/t1/books?include-chapters=true');
  });
});

describe('ApiBibleSource.verses', () => {
  it('devolve os números, abrindo os versículos unidos', async () => {
    answer([{ id: 'JHN.3.15' }, { id: 'JHN.3.16-JHN.3.17' }, { id: 'JHN.3.18' }]);

    expect(await newSource().verses('t1', 'JHN', 3)).toEqual([15, 16, 17, 18]);
    expectCall('/bibles/t1/chapters/JHN.3/verses');
  });
});

describe('ApiBibleSource.passage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-23T12:00:00.000Z'));
  });

  it('busca um versículo e limpa o texto', async () => {
    answer(passageData('  ¶ [16] Texto   de\n teste.  '), { fumsToken: 'token-1' });

    expect(await newSource().passage('t1', jn316)).toEqual({
      text: 'Texto de teste.',
      copyright: 'Créditos de teste',
      source: {
        translationId: 't1',
        passageId: 'JHN.3.16',
        fumsToken: 'token-1',
        checkedAt: '2026-12-23T12:00:00.000Z',
      },
    });
    expectCall(`/bibles/t1/verses/JHN.3.16?${TEXT_PARAMS}`);
  });

  it('busca um intervalo como passagem', async () => {
    answer(passageData('Texto.', { id: 'JHN.3.16-JHN.3.18' }), { fumsToken: 'token-1' });

    const passage = await newSource().passage('t1', { ...jn316, to: 18 });

    expect(passage.source.passageId).toBe('JHN.3.16-JHN.3.18');
    expectCall(`/bibles/t1/passages/JHN.3.16-JHN.3.18?${TEXT_PARAMS}`);
  });

  it('lê do cache na segunda vez e da rede com fresh', async () => {
    answer(passageData('Primeiro.'), { fumsToken: 'token-1' });
    const source = newSource();
    await source.passage('t1', jn316);
    answer(passageData('Segundo.'), { fumsToken: 'token-2' });

    expect((await source.passage('t1', jn316)).text).toBe('Primeiro.');
    expect((await source.passage('t1', jn316, { fresh: true })).text).toBe('Segundo.');
    expect((await source.passage('t1', jn316)).text).toBe('Segundo.');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('não guarda texto vazio', async () => {
    answer(passageData(' ¶ '), { fumsToken: 'token-1' });
    const source = newSource();

    await failure(source.passage('t1', jn316), 'failed');
    await failure(source.passage('t1', jn316), 'failed');

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('ApiBibleSource: falhas', () => {
  it('sem chave não chama a rede', async () => {
    await failure(newSource(new MemoryKeys(null)).translations(), 'no-key');

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [401, 'invalid-key'],
    [403, 'forbidden'],
    [404, 'not-found'],
    [429, 'limit'],
    [400, 'failed'],
    [500, 'failed'],
    [504, 'offline'], // o service worker responde assim quando não há rede
  ] as const)('status %i vira %s e não fica no cache', async (status, kind) => {
    fetchMock.mockImplementation(async () => new Response(KEY, { status }));
    const source = newSource();

    await failure(source.translations(), kind);
    await failure(source.translations(), kind);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('armazenamento bloqueado vira failed', async () => {
    const keys = new MemoryKeys();
    keys.load = () => Promise.reject(new DOMException('bloqueado', 'SecurityError'));

    await failure(newSource(keys).translations(), 'failed');

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('lista vazia de traduções é resposta válida e não fica no cache', async () => {
    answer([]);
    const source = newSource();

    expect(await source.translations()).toEqual([]);
    expect(await source.translations()).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['books', [], (source: ApiBibleSource) => source.books('t1')],
    ['books', [{ id: 'TOB', chapters: [] }], (source: ApiBibleSource) => source.books('t1')],
    ['verses', [], (source: ApiBibleSource) => source.verses('t1', 'JHN', 3)],
  ])('%s vazio vira failed e não fica no cache', async (_name, data, call) => {
    answer(data);
    const source = newSource();

    await failure(call(source), 'failed');
    await failure(call(source), 'failed');

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('sem conexão vira offline sem chamar a rede', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    await failure(newSource().translations(), 'offline');

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('TypeError do fetch vira offline', async () => {
    fetchMock.mockRejectedValue(new TypeError(`Failed to fetch ${KEY}`));

    await failure(newSource().translations(), 'offline');
  });

  it('chave que não cabe num cabeçalho vira invalid-key', async () => {
    await failure(newSource(new MemoryKeys('chave\u2019de-teste')).translations(), 'invalid-key');

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([['isto não é JSON'], ['{}'], ['{"data":{}}']])(
    'resposta inesperada (%s) vira failed',
    async (body) => {
      fetchMock.mockImplementation(async () => new Response(body));

      await failure(newSource().translations(), 'failed');
    },
  );

  it('desiste em 15 segundos', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let called!: (signal: AbortSignal) => void;
    const calledWith = new Promise<AbortSignal>((resolve) => (called = resolve));
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          const signal = init!.signal!;
          signal.addEventListener('abort', () => reject(signal.reason));
          called(signal);
        }),
    );
    const result = failure(newSource().translations(), 'failed');
    const signal = await calledWith;

    vi.advanceTimersByTime(14_999);
    expect(signal.aborted).toBe(false);
    vi.advanceTimersByTime(1);

    expect(signal.aborted).toBe(true);
    await result;
  });
});

describe('ApiBibleSource.viewed', () => {
  it('avisa o FUMS com o token do texto', () => {
    newSource().viewed({
      translationId: 't1',
      passageId: 'JHN.3.16',
      fumsToken: 'token-1',
      checkedAt: '2026-12-23T12:00:00.000Z',
    });

    expect(fums.report).toHaveBeenCalledWith('token-1');
  });
});
