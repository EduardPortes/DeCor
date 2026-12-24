import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FakeBible, FakeKeys, provideFakeBible } from '../../../testing/fake-bible';
import { routes } from '../../app.routes';
import { PACKS } from '../../core/packs';
import { BibleError } from '../../data/bible-source';
import { IndexedDbStore } from '../../data/indexeddb-store';
import { VerseStore } from '../../data/verse-store';
import { PackCatalog } from '../../use-cases/pack-catalog';
import { Verses } from '../../use-cases/verses';

const pack = PACKS[0];

describe('tela de um pacote', () => {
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
    store = new IndexedDbStore(`decor-pacote-${crypto.randomUUID()}`);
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

  async function open(id = pack.id): Promise<void> {
    const harness = await RouterTestingHarness.create(`/pacotes/${id}`);
    element = harness.routeNativeElement!;
  }

  const text = () => element.textContent!.replace(/\s+/g, ' ');
  const shows = (expected: string) => vi.waitFor(() => expect(text()).toContain(expected));
  const primary = () => element.querySelector<HTMLButtonElement>('footer .primary')!;
  const says = (label: string) =>
    vi.waitFor(() => expect(primary().textContent!.trim()).toBe(label));
  const mark = (reference: string) =>
    element.querySelector<HTMLButtonElement>(`[aria-label="Escolher ${reference}"]`)!;
  const row = (reference: string) =>
    [...element.querySelectorAll('li')].find((item) => item.textContent!.includes(reference))!;
  const read = (reference: string) =>
    row(reference).querySelector<HTMLButtonElement>('.read')!.click();
  const translate = (id: string) => {
    const select = element.querySelector('select')!;
    select.value = id;
    select.dispatchEvent(new Event('change'));
  };
  const saved = async () => (await store.listEntries()).map(({ verse }) => verse.reference);

  it('os novos vêm marcados; os da lista dizem isso e não podem ser marcados', async () => {
    await TestBed.inject(Verses).add(
      [{ reference: 'Jo 3:16', translation: 'BT', text: 'texto de teste' }],
      new Date(),
    );
    await open();

    await says('Adicionar 9 versículos');
    expect(row('João 3:16').textContent).toContain('Na sua lista');
    expect(mark('João 3:16').disabled).toBe(true);
    expect(mark('João 3:16').getAttribute('aria-pressed')).toBe('false');
    expect(mark('Romanos 3:23').disabled).toBe(false);
    expect(mark('Romanos 3:23').getAttribute('aria-pressed')).toBe('true');
  });

  it('o botão acompanha a seleção e fica inativo em zero', async () => {
    await open();
    await says('Adicionar 10 versículos');

    for (const reference of pack.references.slice(1)) mark(reference).click();
    await says('Adicionar 1 versículo');
    expect(primary().disabled).toBe(false);
    mark(pack.references[0]).click();
    await says('Adicionar versículos');
    expect(primary().disabled).toBe(true);
  });

  it('mostra as referências na hora e só deixa adicionar quando sabe o que já está na lista', async () => {
    let finish!: () => void;
    const catalog = TestBed.inject(PackCatalog);
    const known = await catalog.open(pack.id);
    vi.spyOn(catalog, 'open').mockReturnValue(
      new Promise((resolve) => (finish = () => resolve(known))),
    );
    await open();

    expect(element.querySelectorAll('li')).toHaveLength(10);
    expect(text()).toContain('João 3:16');
    expect(primary().disabled).toBe(true);
    expect(mark('João 3:16').disabled).toBe(true);

    finish();
    await says('Adicionar 10 versículos');
    expect(primary().disabled).toBe(false);
  });

  it('adiciona os escolhidos, diz quantos foram e leva a Hoje', async () => {
    const passage = vi.spyOn(bible, 'passage');
    await open();
    await says('Adicionar 10 versículos');
    for (const reference of pack.references.slice(2)) mark(reference).click();
    await says('Adicionar 2 versículos');

    primary().click();
    primary().click();

    await shows('2 versículos adicionados');
    expect((await saved()).sort()).toEqual(['João 3:16', 'Romanos 3:23']);
    expect(passage).toHaveBeenCalledTimes(2);
    expect(row('João 3:16').textContent).toContain('Na sua lista');
    await says('Ir para Hoje');
    primary().click();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/'));
  });

  it('depois de adicionar, o segundo toque não sai da tela e dá para escolher mais', async () => {
    await open();
    await says('Adicionar 10 versículos');
    mark('João 3:16').click();
    await says('Adicionar 9 versículos');
    let finish!: () => void;
    const add = vi
      .spyOn(TestBed.inject(PackCatalog), 'add')
      .mockReturnValue(
        new Promise((resolve) => (finish = () => resolve({ added: 9, skipped: 0 }))),
      );
    primary().click();
    await vi.waitFor(() => expect(primary().disabled).toBe(true));
    expect(add).toHaveBeenCalledTimes(1);
    frozen = true;
    finish();
    await says('Ir para Hoje');

    primary().click();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(TestBed.inject(Router).url).toBe('/pacotes/primeiros-passos');

    mark('João 3:16').click();
    await says('Adicionar 1 versículo');
  });

  it('só busca o texto ao tocar no versículo, avisa cada exibição e o guarda', async () => {
    const passage = vi.spyOn(bible, 'passage');
    const viewed = vi.spyOn(bible, 'viewed');
    await open();
    await says('Adicionar 10 versículos');
    expect(passage).not.toHaveBeenCalled();

    read('João 3:16');
    await shows('Texto BT de João 3:16');
    read('João 3:16');
    await vi.waitFor(() => expect(text()).not.toContain('Texto BT'));
    expect(viewed).toHaveBeenCalledTimes(1);
    read('João 3:16');
    await shows('Texto BT de João 3:16');
    expect(viewed).toHaveBeenCalledTimes(2);
    expect(passage).toHaveBeenCalledTimes(1);
    expect(mark('João 3:16').getAttribute('aria-pressed')).toBe('true');

    primary().click();
    await shows('10 versículos adicionados');
    expect(passage).toHaveBeenCalledTimes(10);
    expect(viewed).toHaveBeenCalledTimes(2);
  });

  it('trocar a tradução troca os textos abertos e refaz o que já está na lista', async () => {
    await TestBed.inject(Verses).add(
      [{ reference: 'Romanos 3:23', translation: 'OT', text: 'texto de teste' }],
      new Date(),
    );
    const passage = vi.spyOn(bible, 'passage');
    await open();
    await says('Adicionar 10 versículos');
    mark('Romanos 6:23').click();
    read('João 3:16');
    await shows('Texto BT de João 3:16');

    translate('t2');

    await shows('Texto OT de João 3:16');
    expect(text()).not.toContain('Texto BT');
    await says('Adicionar 8 versículos'); // um já está na lista e outro foi desmarcado
    expect(row('Romanos 3:23').textContent).toContain('Na sua lista');
    expect(passage).toHaveBeenCalledTimes(2);
  });

  it('um texto atrasado da tradução anterior é descartado', async () => {
    const viewed = vi.spyOn(bible, 'viewed');
    const late = await bible.passage('t1', { book: 'JHN', chapter: 3, from: 16, to: 16 });
    let finish!: () => void;
    vi.spyOn(bible, 'passage').mockReturnValueOnce(
      new Promise((resolve) => (finish = () => resolve(late))),
    );
    await open();
    await says('Adicionar 10 versículos');
    read('João 3:16');
    translate('t2');
    await shows('Texto OT de João 3:16');

    finish();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(text()).not.toContain('Texto BT');
    expect(viewed).toHaveBeenCalledTimes(1);
  });

  it('erro ao ler um texto aparece nele e permite tentar de novo', async () => {
    vi.spyOn(bible, 'passage').mockRejectedValueOnce(new BibleError('offline'));
    await open();
    await says('Adicionar 10 versículos');

    read('João 3:16');
    await shows('Sem internet');
    row('João 3:16').querySelector<HTMLButtonElement>('.text button')!.click();

    await shows('Texto BT de João 3:16');
  });

  it('erro ao adicionar avisa, não salva nada e mantém a seleção', async () => {
    vi.spyOn(bible, 'passage').mockRejectedValueOnce(new BibleError('limit'));
    await open();
    await says('Adicionar 10 versículos');

    primary().click();

    await shows('O limite mensal de consultas da API.Bible acabou.');
    expect(await saved()).toEqual([]);
    await says('Adicionar 10 versículos');
    primary().click();
    await shows('10 versículos adicionados');
  });

  it('sem chave mostra as referências e oferece conectar, voltando para cá', async () => {
    keys.key = null;
    await open();

    await says('Conectar à API.Bible');
    expect(primary().getAttribute('href')).toBe('/conexao?voltar=pacotes%2Fprimeiros-passos');
    expect(element.querySelectorAll('li')).toHaveLength(10);
  });

  it('falha do banco avisa e tenta de novo', async () => {
    vi.spyOn(store, 'listEntries').mockRejectedValueOnce(new Error('banco fechado'));
    await open();
    await shows('Não consegui carregar. Tente de novo.');

    primary().click();

    await says('Adicionar 10 versículos');
  });

  it('o segundo toque em "Tentar de novo" não adiciona', async () => {
    vi.spyOn(store, 'listEntries').mockRejectedValueOnce(new Error('banco fechado'));
    const add = vi.spyOn(TestBed.inject(PackCatalog), 'add');
    await open();
    await says('Tentar de novo');
    frozen = true;
    primary().click();
    await says('Adicionar 10 versículos');

    primary().click();
    expect(add).not.toHaveBeenCalled();

    clock += 400;
    primary().click();
    expect(add).toHaveBeenCalledTimes(1);
    await shows('10 versículos adicionados');
  });

  it('não abre um versículo enquanto a troca de tradução é guardada', async () => {
    const passage = vi.spyOn(bible, 'passage');
    await open();
    await says('Adicionar 10 versículos');
    let finish!: () => void;
    vi.spyOn(store, 'saveSettings').mockReturnValue(new Promise((resolve) => (finish = resolve)));
    translate('t2');

    read('João 3:16');
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(passage).not.toHaveBeenCalled();
    expect(row('João 3:16').querySelector('.text')).toBeNull();
    finish();
    await says('Adicionar 10 versículos');
  });

  it('se a lista falha depois da troca, não fica o "Na sua lista" da outra tradução', async () => {
    await TestBed.inject(Verses).add(
      [{ reference: 'João 3:16', translation: 'BT', text: 'texto de teste' }],
      new Date(),
    );
    await open();
    await says('Adicionar 9 versículos');
    vi.spyOn(store, 'listEntries').mockRejectedValueOnce(new Error('banco fechado'));

    translate('t2');

    await says('Tentar de novo');
    expect(text()).not.toContain('Na sua lista');
  });

  it('um pacote que não existe leva à lista', async () => {
    await open('nada');

    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/pacotes'));
  });
});
