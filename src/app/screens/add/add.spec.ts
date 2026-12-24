import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { IndexedDbStore } from '../../data/indexeddb-store';
import { VerseStore } from '../../data/verse-store';
import { Verses } from '../../use-cases/verses';

describe('tela Adicionar', () => {
  let store: IndexedDbStore;
  let element: HTMLElement;

  beforeEach(async () => {
    store = new IndexedDbStore(`decor-adicionar-${crypto.randomUUID()}`);
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), { provide: VerseStore, useValue: store }],
    });
    const harness = await RouterTestingHarness.create('/adicionar');
    element = harness.routeNativeElement!;
  });

  afterEach(() => vi.restoreAllMocks());

  const fill = (name: string, value: string) =>
    (element.querySelector<HTMLInputElement>(`[name="${name}"]`)!.value = value);
  const fillAll = () => {
    fill('reference', 'Ref 1');
    fill('translation', 'bl');
    fill('text', 'texto de teste');
  };
  const submit = () => element.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const shows = (expected: string) =>
    vi.waitFor(() => expect(element.textContent).toContain(expected));
  const goesHome = () => vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/'));

  it('salva referência, tradução e texto e volta para Hoje', async () => {
    fillAll();

    submit().click();

    await goesHome();
    expect((await store.listEntries()).map(({ verse }) => verse)).toMatchObject([
      { reference: 'Ref 1', translation: 'bl', text: 'texto de teste' },
    ]);
  });

  it('com campo vazio mostra a mensagem do caso de uso', async () => {
    fill('reference', 'Ref 1');

    submit().click();

    await shows('Preencha a referência e o texto.');
    expect(submit().disabled).toBe(false);
    expect(await store.listEntries()).toEqual([]);
  });

  it('versículo repetido avisa e fica na tela com os campos', async () => {
    await TestBed.inject(Verses).add(
      [{ reference: 'Ref 1', translation: 'bl', text: 'texto antigo' }],
      new Date(),
    );
    fillAll();

    submit().click();

    await shows('Este versículo já está na sua lista.');
    expect(TestBed.inject(Router).url).toBe('/adicionar');
    expect(element.querySelector<HTMLInputElement>('[name="reference"]')!.value).toBe('Ref 1');
    expect(element.querySelector<HTMLInputElement>('[name="translation"]')!.value).toBe('bl');
    expect(element.querySelector<HTMLTextAreaElement>('[name="text"]')!.value).toBe(
      'texto de teste',
    );
    expect(submit().disabled).toBe(false);
    expect(await store.listEntries()).toHaveLength(1);
  });

  it('desativa Salvar enquanto grava', async () => {
    let finish!: () => void;
    const save = vi
      .spyOn(store, 'saveEntries')
      .mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    fillAll();

    submit().click();
    submit().click();

    await vi.waitFor(() => expect(submit().disabled).toBe(true));
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    finish();
    await goesHome();
  });

  it('sair enquanto grava não navega de novo', async () => {
    let finish!: () => void;
    const save = vi
      .spyOn(store, 'saveEntries')
      .mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    fillAll();
    submit().click();
    await vi.waitFor(() => expect(save).toHaveBeenCalled());
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    const navigate = vi.spyOn(router, 'navigateByUrl');

    finish();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(navigate).not.toHaveBeenCalled();
  });

  it('falha ao gravar avisa em português, mantém os campos e permite tentar de novo', async () => {
    vi.spyOn(store, 'saveEntries').mockRejectedValueOnce(new Error('quota exceeded'));
    fillAll();

    submit().click();

    await shows('Não consegui salvar. Tente de novo.');
    expect(element.querySelector<HTMLTextAreaElement>('[name="text"]')!.value).toBe(
      'texto de teste',
    );
    expect(submit().disabled).toBe(false);

    submit().click();
    await goesHome();
  });

  it('leva à conexão com a API.Bible, que volta para cá', () => {
    const link = element.querySelector('a')!;

    expect(link.textContent).toContain('Conectar à API.Bible');
    expect(link.getAttribute('href')).toBe('/conexao?voltar=adicionar');
  });

  it('o botão Fechar volta para Hoje sem salvar', async () => {
    fillAll();

    element.querySelector<HTMLButtonElement>('[aria-label="Fechar"]')!.click();

    await goesHome();
    expect(await store.listEntries()).toEqual([]);
  });
});
