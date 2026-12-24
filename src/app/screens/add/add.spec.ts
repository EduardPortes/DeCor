import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FakeBible, FakeKeys, provideFakeBible } from '../../../testing/fake-bible';
import { routes } from '../../app.routes';
import { BibleError } from '../../data/bible-source';
import { IndexedDbStore } from '../../data/indexeddb-store';
import { VerseStore } from '../../data/verse-store';
import { Verses } from '../../use-cases/verses';

describe('tela Adicionar', () => {
  let store: IndexedDbStore;
  let bible: FakeBible;
  let keys: FakeKeys;
  let element: HTMLElement;
  let clock: number;
  let frozen: boolean; // performance.now() parado, para o toque duplo

  beforeEach(() => {
    clock = 1000;
    frozen = false;
    vi.spyOn(performance, 'now').mockImplementation(() => (frozen ? clock : (clock += 1000)));
    store = new IndexedDbStore(`decor-adicionar-${crypto.randomUUID()}`);
    bible = new FakeBible();
    keys = new FakeKeys();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideFakeBible(bible, keys),
        { provide: VerseStore, useValue: store },
      ],
    });
  });

  afterEach(() => vi.restoreAllMocks());

  const text = () => element.textContent!.replace(/\s+/g, ' ');
  const shows = (expected: string) => vi.waitFor(() => expect(text()).toContain(expected));
  const url = () => TestBed.inject(Router).url;
  const goesHome = () => vi.waitFor(() => expect(url()).toBe('/'));
  const idle = () => new Promise((resolve) => setTimeout(resolve, 20));
  const title = () => element.querySelector('h1')!.textContent!.trim();
  const button = (name: string) =>
    [...element.querySelectorAll('button')].find(
      (item) => (item.getAttribute('aria-label') ?? item.textContent!.trim()) === name,
    );
  const press = async (name: string) => {
    await vi.waitFor(() => {
      expect(button(name)).toBeDefined();
      expect(button(name)!.disabled).toBe(false);
    });
    button(name)!.click();
  };
  const field = (name: string) => element.querySelector<HTMLInputElement>(`[name="${name}"]`);
  const fill = async (name: string, value: string) => {
    await vi.waitFor(() => expect(field(name)).not.toBeNull());
    field(name)!.value = value;
    field(name)!.dispatchEvent(new Event('input'));
  };
  const choose = async (label: string) => {
    const select = () => element.querySelector('select')!;
    await vi.waitFor(() => expect(select().options.length).toBeGreaterThan(1));
    const option = [...select().options].find((item) => item.text.includes(label))!;
    select().value = option.value;
    select().dispatchEvent(new Event('change'));
  };
  const saved = async () => (await store.listEntries()).map(({ verse }) => verse);

  async function open(): Promise<void> {
    const harness = await RouterTestingHarness.create('/adicionar');
    element = harness.routeNativeElement!;
  }
  async function pick(...verses: number[]): Promise<void> {
    await press('João');
    await press('Capítulo 3');
    for (const verse of verses) await press(`Versículo ${verse}`);
    await vi.waitFor(() => expect(text()).toContain('Usar João 3:'));
    [...element.querySelectorAll('button')]
      .find((item) => item.textContent!.includes('Usar'))!
      .click();
  }

  describe('com chave', () => {
    it('abre direto no seletor; o texto escolhido aparece com os créditos e é salvo', async () => {
      const viewed = vi.spyOn(bible, 'viewed');
      const passage = vi.spyOn(bible, 'passage');
      await open();
      await shows('Antigo Testamento');

      await pick(16, 18);

      await shows('Texto BT de João 3:16-18');
      expect(title()).toBe('João 3:16-18');
      expect(text()).toContain('Créditos da BT');
      expect(element.querySelector('a[href="https://api.bible"]')).not.toBeNull();
      expect(viewed).toHaveBeenCalledTimes(1);
      expect(viewed.mock.calls[0][0].fumsToken).toBe('t1 João 3:16-18');

      await press('Salvar');
      await shows('1 versículo adicionado');
      expect(await saved()).toMatchObject([
        {
          reference: 'João 3:16-18',
          translation: 'BT',
          text: 'Texto BT de João 3:16-18',
          source: { translationId: 't1' },
        },
      ]);
      expect(passage).toHaveBeenCalledTimes(1);
      expect(viewed).toHaveBeenCalledTimes(1);

      await press('Ir para Hoje');
      await goesHome();
    });

    it('"Adicionar outro" volta ao começo do seletor', async () => {
      await open();
      await pick(16);
      await press('Salvar');

      await press('Adicionar outro');

      await shows('Antigo Testamento');
      expect(title()).toBe('Livro');
    });

    it('Trocar reabre o seletor onde estava', async () => {
      await open();
      await pick(16);
      await shows('Texto BT');

      await press('Trocar');

      await shows('Usar João 3:16');
      expect(title()).toBe('João 3');
      await press('Versículo 17');
      await shows('Usar João 3:16-17');
    });

    it('trocar a tradução atualiza o texto e a guarda', async () => {
      await open();
      await pick(16);
      await shows('Texto BT de João 3:16');

      await choose('OT');

      await shows('Texto OT de João 3:16');
      expect(text()).not.toContain('Texto BT');
      expect(text()).toContain('Créditos da OT');
      expect((await store.loadSettings()).translationId).toBe('t2');
      await press('Salvar');
      await shows('1 versículo adicionado');
      expect(await saved()).toMatchObject([{ translation: 'OT', source: { translationId: 't2' } }]);
    });

    it('um texto atrasado da tradução anterior não aparece nem é avisado', async () => {
      const viewed = vi.spyOn(bible, 'viewed');
      const late = await bible.passage('t1', { book: 'JHN', chapter: 3, from: 16, to: 16 });
      let finish!: () => void;
      vi.spyOn(bible, 'passage').mockReturnValueOnce(
        new Promise((resolve) => (finish = () => resolve(late))),
      );
      await open();
      await pick(16);
      await choose('OT');
      await shows('Texto OT');

      finish();
      await idle();

      expect(text()).toContain('Texto OT');
      expect(text()).not.toContain('Texto BT');
      expect(viewed).toHaveBeenCalledTimes(1);
    });

    it('um texto que chega depois de "Trocar" não é avisado nem guardado', async () => {
      const viewed = vi.spyOn(bible, 'viewed');
      const late = await bible.passage('t1', { book: 'JHN', chapter: 3, from: 16, to: 16 });
      let finish!: () => void;
      vi.spyOn(bible, 'passage').mockReturnValueOnce(
        new Promise((resolve) => (finish = () => resolve(late))),
      );
      await open();
      await pick(16);
      await shows('Carregando…');
      await press('Trocar');
      await shows('Usar João 3:16');

      finish();
      await idle();

      expect(viewed).not.toHaveBeenCalled();
    });

    it('o segundo toque em "Tentar de novo" não salva', async () => {
      vi.spyOn(bible, 'passage').mockRejectedValueOnce(new BibleError('offline'));
      await open();
      await pick(16);
      await vi.waitFor(() => expect(button('Tentar de novo')).toBeDefined());
      frozen = true;
      clock += 400;
      button('Tentar de novo')!.click();

      await press('Salvar');
      await idle();
      expect(await saved()).toEqual([]);

      clock += 400;
      await press('Salvar');
      await shows('1 versículo adicionado');
    });

    it('se não consegue guardar a troca, avisa e mantém a tradução anterior', async () => {
      await open();
      await pick(16);
      await shows('Texto BT');
      vi.spyOn(store, 'saveSettings').mockRejectedValueOnce(new Error('quota exceeded'));

      await choose('OT');

      await shows('Não consegui trocar a tradução. Tente de novo.');
      expect(element.querySelector('select')!.value).toBe('t1');
      await press('Tentar de novo');
      await shows('Texto BT');
    });

    it('"Outra tradução" usa a referência do seletor e pede nome e texto', async () => {
      await open();
      await pick(16);
      await choose('Outra tradução');

      await fill('translation', 'Minha');
      await fill('text', 'Texto colado');
      expect(field('reference')).toBeNull();
      expect(title()).toBe('João 3:16');
      await press('Salvar');

      await shows('1 versículo adicionado');
      const [verse] = await saved();
      expect(verse).toMatchObject({
        reference: 'João 3:16',
        translation: 'Minha',
        text: 'Texto colado',
      });
      expect(verse.source).toBeUndefined();
    });

    it.each(['offline', 'limit', 'invalid-key'] as const)(
      'erro %s ao buscar o texto aparece em português e permite tentar de novo',
      async (kind) => {
        const message = new BibleError(kind).message;
        vi.spyOn(bible, 'passage').mockRejectedValueOnce(new BibleError(kind));
        await open();
        await pick(16);

        await shows(message);
        await press('Tentar de novo');

        await shows('Texto BT de João 3:16');
        expect(text()).not.toContain(message);
      },
    );

    it('sem conseguir carregar os livros ainda dá para colar o texto', async () => {
      vi.spyOn(bible, 'books').mockRejectedValue(new BibleError('offline'));
      await open();
      await shows('Não consegui carregar. Tente de novo.');
      expect(text()).toContain('Sem internet');

      await press('Colar o texto');

      await vi.waitFor(() => expect(field('reference')).not.toBeNull());
    });

    it('chave sem nenhuma tradução diz o que fazer', async () => {
      bible.list = [];
      await open();

      await shows('Escolha uma tradução no painel da API.Bible.');
    });

    it('versículo repetido avisa e continua com o texto', async () => {
      await TestBed.inject(Verses).add(
        [{ reference: 'Jo 3:16', translation: 'BT', text: 'texto antigo' }],
        new Date(),
      );
      await open();
      await pick(16);

      await press('Salvar');

      await shows('Este versículo já está na sua lista.');
      expect(text()).toContain('Texto BT de João 3:16');
      expect(await saved()).toHaveLength(1);
    });

    it('o segundo toque em "Usar" não salva', async () => {
      await open();
      await press('João');
      await press('Capítulo 3');
      await press('Versículo 16');
      await shows('Usar João 3:16');
      frozen = true;
      button('Usar João 3:16')!.click();

      await press('Salvar');
      await idle();
      expect(await saved()).toEqual([]);

      clock += 400;
      await press('Salvar');
      await shows('1 versículo adicionado');
    });

    it('o segundo toque em "Salvar" não sai da tela', async () => {
      await open();
      await pick(16);
      await vi.waitFor(() => expect(button('Salvar')?.disabled).toBe(false));
      frozen = true;
      clock += 400;
      button('Salvar')!.click();

      await press('Ir para Hoje');
      await idle();
      expect(url()).toBe('/adicionar');

      clock += 400;
      await press('Ir para Hoje');
      await goesHome();
    });

    it('leva o foco ao título quando o texto aparece no lugar do seletor', async () => {
      await open();
      await pick(16);

      await vi.waitFor(() => expect(title()).toBe('João 3:16'));
      await vi.waitFor(() => expect(document.activeElement).toBe(element.querySelector('h1')));
    });
  });

  describe('sem chave', () => {
    beforeEach(() => (keys.key = null));

    const fillAll = async () => {
      await fill('reference', 'Ref 1');
      await fill('translation', 'bl');
      await fill('text', 'texto de teste');
    };
    const paste = async () => {
      await open();
      await press('Colar o texto');
      await vi.waitFor(() => expect(field('text')).not.toBeNull());
    };

    it('oferece conectar, voltando para cá, ou colar o texto', async () => {
      const books = vi.spyOn(bible, 'books');
      await open();

      await shows('Conectar à API.Bible');
      expect(element.querySelector('a')!.getAttribute('href')).toBe('/conexao?voltar=adicionar');
      expect(button('Colar o texto')).toBeDefined();
      expect(books).not.toHaveBeenCalled();
    });

    it('salva a referência digitada no formato canônico', async () => {
      await paste();
      await fillAll();
      await fill('reference', 'jo 3.16');

      await press('Salvar');

      await shows('1 versículo adicionado');
      expect(text()).toContain('João 3:16');
      expect(await saved()).toMatchObject([
        { reference: 'João 3:16', translation: 'bl', text: 'texto de teste' },
      ]);
    });

    it.each(['reference', 'translation', 'text'])('sem %s avisa e não salva', async (missing) => {
      await paste();
      await fillAll();
      await fill(missing, '  ');

      await press('Salvar');

      await shows('Preencha a referência, a tradução e o texto.');
      expect(await saved()).toEqual([]);
    });

    it('versículo repetido avisa e fica na tela com os campos', async () => {
      await TestBed.inject(Verses).add(
        [{ reference: 'Ref 1', translation: 'bl', text: 'texto antigo' }],
        new Date(),
      );
      await paste();
      await fillAll();

      await press('Salvar');

      await shows('Este versículo já está na sua lista.');
      expect(field('reference')!.value).toBe('Ref 1');
      expect(field('translation')!.value).toBe('bl');
      expect(field('text')!.value).toBe('texto de teste');
      expect(button('Salvar')!.disabled).toBe(false);
      expect(await saved()).toHaveLength(1);
    });

    it('desativa Salvar enquanto grava', async () => {
      let finish!: () => void;
      const save = vi
        .spyOn(store, 'saveEntries')
        .mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
      await paste();
      await fillAll();

      button('Salvar')!.click();
      button('Salvar')!.click();

      await vi.waitFor(() => expect(button('Salvar')!.disabled).toBe(true));
      await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
      finish();
      await shows('1 versículo adicionado');
      expect(save).toHaveBeenCalledTimes(1);
    });

    it('falha ao gravar avisa, mantém os campos e permite tentar de novo', async () => {
      vi.spyOn(store, 'saveEntries').mockRejectedValueOnce(new Error('quota exceeded'));
      await paste();
      await fillAll();

      await press('Salvar');

      await shows('Não consegui salvar. Tente de novo.');
      expect(field('text')!.value).toBe('texto de teste');
      await press('Salvar');
      await shows('1 versículo adicionado');
    });

    it('Voltar do formulário volta às duas opções', async () => {
      await paste();

      await press('Voltar');

      await shows('Conectar à API.Bible');
    });
  });

  it('Fechar volta para Hoje sem salvar', async () => {
    await open();
    await shows('Antigo Testamento');

    await press('Fechar');

    await goesHome();
    expect(await saved()).toEqual([]);
  });
});
