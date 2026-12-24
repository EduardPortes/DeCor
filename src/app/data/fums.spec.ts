import { Fums } from './fums';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const fetchMock = vi.fn<typeof fetch>();
const sent = (call: number) => new URL(String(fetchMock.mock.calls[call][0]));

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue(new Response());
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Fums', () => {
  it('avisa com o token, o aparelho e a sessão, sem esperar resposta', () => {
    new Fums().report('token de&teste');

    const url = sent(0);
    expect(url.origin + url.pathname).toBe('https://fums.api.bible/f3');
    expect([...url.searchParams.keys()]).toEqual(['t', 'dId', 'sId']);
    expect(url.searchParams.get('t')).toBe('token de&teste');
    expect(url.searchParams.get('dId')).toMatch(uuid);
    expect(url.searchParams.get('sId')).toMatch(uuid);
    expect(fetchMock.mock.calls[0][1]).toEqual({
      mode: 'no-cors',
      keepalive: true,
      cache: 'no-store',
    });
  });

  it('mantém o aparelho entre sessões e troca a sessão', () => {
    const first = new Fums();
    first.report('a');
    first.report('b');
    new Fums().report('c');

    const [a, b, c] = [0, 1, 2].map((call) => sent(call).searchParams);
    expect(b.get('dId')).toBe(a.get('dId'));
    expect(c.get('dId')).toBe(a.get('dId'));
    expect(b.get('sId')).toBe(a.get('sId'));
    expect(c.get('sId')).not.toBe(a.get('sId'));
  });

  it('não chama a rede sem internet nem sem token', () => {
    new Fums().report('');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    new Fums().report('a');

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('nunca falha', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('sem rede'));
    expect(() => new Fums().report('a')).not.toThrow();

    fetchMock.mockImplementationOnce(() => {
      throw new TypeError('quebrou');
    });
    expect(() => new Fums().report('a')).not.toThrow();
  });

  it('avisa mesmo sem poder guardar o identificador', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    const fums = new Fums();

    fums.report('a');
    fums.report('b');

    expect(sent(0).searchParams.get('dId')).toMatch(uuid);
    expect(sent(1).searchParams.get('dId')).toBe(sent(0).searchParams.get('dId'));
  });
});
