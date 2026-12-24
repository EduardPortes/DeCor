import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { ApiKeyStore, BibleError, BibleSource, Translation } from '../../data/bible-source';
import { IndexedDbStore } from '../../data/indexeddb-store';
import { VerseStore } from '../../data/verse-store';
import { ConnectionScreen } from './connection';

const KEY = 'chave-de-teste';
const OLD_KEY = 'chave-anterior-de-teste';
const translations: Translation[] = [
  { id: 't1', name: 'Bíblia de Teste', abbreviation: 'BT', copyright: '' },
  { id: 't2', name: 'Outra de Teste', abbreviation: 'OT', copyright: '' },
];

describe('tela Conexão', () => {
  let saved: string | null;
  let keys: ApiKeyStore;
  const checkKey = vi.fn<(key: string) => Promise<Translation[]>>();
  let harness: RouterTestingHarness;
  let element: HTMLElement;
  let clock: number; // performance.now(), parado até o teste avançar

  beforeEach(() => {
    clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    saved = null;
    checkKey.mockReset().mockResolvedValue(translations);
    keys = {
      load: async () => saved,
      save: async (key) => void (saved = key),
      clear: async () => void (saved = null),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: ApiKeyStore, useValue: keys },
        { provide: BibleSource, useValue: { checkKey, translations: async () => translations } },
        {
          provide: VerseStore,
          useValue: new IndexedDbStore(`decor-conexao-${crypto.randomUUID()}`),
        },
      ],
    });
  });

  afterEach(() => vi.restoreAllMocks());

  const url = () => TestBed.inject(Router).url;
  const shows = (expected: string) =>
    vi.waitFor(() => expect(element.textContent).toContain(expected));
  const goesTo = (expected: string) => vi.waitFor(() => expect(url()).toBe(expected));
  const input = () => element.querySelector<HTMLInputElement>('input');
  const button = (label: string) =>
    [...element.querySelectorAll('button')].find(
      (found) => (found.getAttribute('aria-label') ?? found.textContent!.trim()) === label,
    );

  async function open(address = '/conexao'): Promise<ConnectionScreen> {
    harness = await RouterTestingHarness.create();
    const screen = await harness.navigateByUrl(address, ConnectionScreen);
    element = harness.routeNativeElement!;
    await vi.waitFor(() => expect(button('Testar e salvar') ?? button('Trocar')).toBeDefined());
    return screen;
  }

  const type = (key: string) => {
    input()!.value = key;
    input()!.dispatchEvent(new Event('input'));
  };
  const connect = (key = KEY) => {
    type(key);
    button('Testar e salvar')!.click();
  };
  const press = async (label: string) => {
    await vi.waitFor(() => expect(button(label)).toBeDefined());
    button(label)!.click();
  };

  it('sem chave mostra o campo de senha, onde obtê-la e que fica só no aparelho', async () => {
    await open();

    const field = input()!;
    expect(field.type).toBe('password');
    expect(field.getAttribute('autocomplete')).toBe('off');
    expect(field.getAttribute('autocapitalize')).toBe('off');
    expect(field.getAttribute('spellcheck')).toBe('false');
    expect(element.querySelector(`label[for="${field.id}"]`)!.textContent).toContain(
      'Chave da API.Bible',
    );
    expect(element.querySelector('a[href="https://api.bible"]')).not.toBeNull();
    expect(element.textContent).toContain('só neste aparelho');
  });

  it('com sucesso lista as traduções e só sai ao tocar em Continuar', async () => {
    await open('/conexao?voltar=adicionar');

    connect();

    await shows('Bíblia de Teste');
    expect(element.textContent).toContain('BT');
    expect(element.textContent).toContain('Outra de Teste');
    expect(element.textContent).toContain('OT');
    expect(saved).toBe(KEY);
    expect(input()).toBeNull();
    expect(element.innerHTML).not.toContain(KEY);
    expect(url()).toBe('/conexao?voltar=adicionar');

    clock += 400;
    button('Continuar')!.click();
    await goesTo('/adicionar');
  });

  it('o segundo toque em "Testar e salvar" não aperta Continuar', async () => {
    await open('/conexao?voltar=pacotes');
    connect();
    await shows('Conectado');

    button('Continuar')!.click();
    clock += 399;
    button('Continuar')!.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(url()).toBe('/conexao?voltar=pacotes');

    clock += 1;
    button('Continuar')!.click();
    await goesTo('/pacotes');
  });

  it.each([
    ['', '/'],
    ['?voltar=revisao', '/revisao'],
    ['?voltar=pacotes', '/pacotes'],
    ['?voltar=versiculos', '/versiculos'],
    ['?voltar=pacotes%2Ffe', '/pacotes/fe'],
    ['?voltar=pacotes%2Fnao-existe', '/'],
    ['?voltar=pacotes%2F:id', '/'],
    ['?voltar=nao-existe', '/'],
    ['?voltar=https:%2F%2Fexemplo.test', '/'],
    ['?voltar=%2Fadicionar', '/'],
    ['?voltar=conexao', '/'],
  ])('o botão Voltar com "%s" leva a %s', async (query, expected) => {
    await open(`/conexao${query}`);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');

    button('Voltar')!.click();

    expect(navigate).toHaveBeenCalledWith(expected);
  });

  it('chave recusada avisa, mantém o que foi digitado e não guarda', async () => {
    saved = OLD_KEY;
    checkKey.mockRejectedValue(new BibleError('invalid-key'));
    await open();
    await press('Trocar');
    await vi.waitFor(() => expect(input()).not.toBeNull());

    connect();

    await shows('A API.Bible não aceitou esta chave.');
    expect(input()!.value).toBe(KEY);
    expect(saved).toBe(OLD_KEY);
    expect(button('Testar e salvar')!.disabled).toBe(false);
  });

  it.each(['offline', 'limit'] as const)(
    'com %s mostra a mensagem, mantém o campo e permite tentar de novo',
    async (kind) => {
      checkKey.mockRejectedValueOnce(new BibleError(kind));
      await open();

      connect();

      await shows(new BibleError(kind).message);
      expect(input()!.value).toBe(KEY);
      expect(saved).toBeNull();

      button('Testar e salvar')!.click();
      await shows('Bíblia de Teste');
      expect(saved).toBe(KEY);
    },
  );

  it('falha ao guardar avisa em português e mantém o campo', async () => {
    keys.save = () => Promise.reject(new DOMException('cheio', 'QuotaExceededError'));
    await open();

    connect();

    await shows('Não consegui salvar a chave neste aparelho. Tente de novo.');
    expect(input()!.value).toBe(KEY);
  });

  it('campo vazio pede a chave sem consultar a API', async () => {
    await open();

    connect('   ');

    await shows('Cole a chave da API.Bible.');
    expect(checkKey).not.toHaveBeenCalled();
  });

  it('chave sem tradução em português é salva e explica o que fazer', async () => {
    checkKey.mockResolvedValue([]);
    await open();

    connect();

    await shows('Chave salva. Escolha suas traduções no painel da API.Bible.');
    expect(saved).toBe(KEY);
    expect(button('Continuar')).toBeDefined();
  });

  it('testa uma vez só com toque duplo', async () => {
    let finish!: (found: Translation[]) => void;
    checkKey.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await open();
    type(KEY);
    const submit = button('Testar e salvar')!;

    submit.click();
    submit.click();

    await vi.waitFor(() => expect(submit.disabled).toBe(true));
    expect(checkKey).toHaveBeenCalledTimes(1);
    finish(translations);
    await shows('Bíblia de Teste');
  });

  it('com chave salva não a mostra e oferece Trocar e Remover', async () => {
    saved = KEY;

    await open();

    expect(element.textContent).toContain('Chave salva neste aparelho');
    expect(button('Trocar')).toBeDefined();
    expect(button('Remover')).toBeDefined();
    expect(input()).toBeNull();
    expect(element.innerHTML).not.toContain(KEY);
  });

  it('Remover pede confirmação na tela e pode ser cancelado', async () => {
    saved = KEY;
    await open();

    await press('Remover');

    await shows('Remover a chave deste aparelho?');
    expect(element.textContent).toContain('versículos salvos continuam');
    expect(saved).toBe(KEY);

    await press('Cancelar');
    await shows('Chave salva neste aparelho');
    expect(saved).toBe(KEY);
  });

  it('confirmar a remoção apaga a chave e volta ao campo', async () => {
    saved = KEY;
    await open();

    await press('Remover');
    await shows('Remover a chave deste aparelho?');
    await press('Remover');

    await vi.waitFor(() => expect(input()).not.toBeNull());
    expect(saved).toBeNull();
    expect(input()!.value).toBe('');
  });

  it('falha ao remover avisa e continua na confirmação', async () => {
    saved = KEY;
    keys.clear = () => Promise.reject(new Error('bloqueado'));
    await open();

    await press('Remover');
    await shows('Remover a chave deste aparelho?');
    await press('Remover');

    await shows('Não consegui remover a chave. Tente de novo.');
    expect(element.textContent).toContain('Remover a chave deste aparelho?');
  });

  it('esquece a chave digitada ao sair', async () => {
    const screen = await open();
    type(KEY);
    const typed = () => (screen as unknown as { key: () => string }).key();
    expect(typed()).toBe(KEY);

    await harness.navigateByUrl('/');

    expect(typed()).toBe('');
  });
});
