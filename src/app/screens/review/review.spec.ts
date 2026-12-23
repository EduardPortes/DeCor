import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { newProgress } from '../../core/memorizer';
import { Entry, Step } from '../../core/model';
import { IndexedDbStore } from '../../data/indexeddb-store';
import { VerseStore } from '../../data/verse-store';
import { ReviewSession } from '../../use-cases/review-session';

const now = new Date(2026, 11, 23, 12, 0);
const verseText = '“Primeira segunda, terceira quarta.”';

function entry(step: Step, id = 'v1', second = 0): Entry {
  const createdAt = new Date(2026, 11, 1, 12, 0, second).toISOString();
  return {
    verse: {
      id,
      reference: `Ref ${id}`,
      translation: 'bl',
      text: verseText,
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    },
    progress: { ...newProgress(id, now), step },
  };
}

describe('tela Revisão', () => {
  let store: IndexedDbStore;
  let element: HTMLElement;
  let clock: number; // performance.now(), parado até o teste avançar

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    // Sem sorteio: a lacuna do passo 2 é sempre a primeira palavra.
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    store = new IndexedDbStore(`decor-revisao-${crypto.randomUUID()}`);
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), { provide: VerseStore, useValue: store }],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function open(...entries: Entry[]): Promise<void> {
    await store.saveEntries(entries);
    const harness = await RouterTestingHarness.create('/revisao');
    element = harness.routeNativeElement!;
  }

  const text = () => element.textContent!.replace(/\s+/g, ' ').trim();
  const verse = () =>
    element.querySelector('app-verse-text')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const gaps = () => element.querySelectorAll('[aria-label="palavra escondida"]');
  const shows = (expected: string) => vi.waitFor(() => expect(text()).toContain(expected));
  const button = (name: string) =>
    [...element.querySelectorAll('button')].find(
      (item) =>
        (item.getAttribute('aria-label') ??
          (item.querySelector('strong') ?? item).textContent!.trim()) === name,
    );
  /** Toca no botão assim que ele existe, sem deixar o tempo passar. */
  const tapAtOnce = async (name: string) => {
    await vi.waitFor(() => expect(button(name)).toBeDefined());
    button(name)!.click();
  };
  /** Passa a janela em que o rodapé recém-mudado ignora toques. */
  const settle = () => (clock += 350);
  const click = async (name: string) => {
    await vi.waitFor(() => expect(button(name)).toBeDefined());
    settle();
    button(name)!.click();
  };
  const idle = () => new Promise((resolve) => setTimeout(resolve, 20));
  const answers = () => [...element.querySelectorAll<HTMLButtonElement>('.answers button')];
  const url = () => TestBed.inject(Router).url;
  const goesHome = () => vi.waitFor(() => expect(url()).toBe('/'));

  it('passo 1 mostra o texto completo e "Continuar", que avança', async () => {
    await open(entry(1));

    await shows('Continuar');
    expect(text()).toContain('Ref v1');
    expect(verse()).toBe(verseText);
    expect(button('Revelar')).toBeUndefined();

    await click('Continuar');

    await shows('Revelar');
    expect((await store.readAll()).reviews).toMatchObject([{ step: 1, answer: 'byHeart' }]);
  });

  it('passo 2 mostra lacunas com a pontuação visível', async () => {
    await open(entry(2));

    await shows('Revelar');
    expect(gaps()).toHaveLength(1);
    expect(verse()).toBe('“ segunda, terceira quarta.”');
    expect(element.innerHTML).not.toContain('Primeira');
  });

  it('passo 3 mostra só as primeiras letras', async () => {
    await open(entry(3));

    await shows('Revelar');
    expect(verse()).toBe('“P s, t q.”');
    for (const word of ['rimeira', 'egunda', 'erceira', 'uarta']) {
      expect(element.innerHTML).not.toContain(word);
    }
  });

  it('passo 4 mostra só a referência', async () => {
    await open(entry(4));

    await shows('Revelar');
    expect(text()).toContain('Ref v1');
    expect(verse()).toBe('');
    for (const piece of ['rimeira', 'egunda', 'erceira', 'uarta', '“', '”']) {
      expect(element.innerHTML).not.toContain(piece);
    }
  });

  it('revelar mostra o texto, a pergunta e as três respostas com dicas', async () => {
    await open(entry(2));

    await click('Revelar');

    await shows('Como foi?');
    expect(verse()).toBe(verseText);
    expect(gaps()).toHaveLength(0);
    expect(answers().map((item) => item.textContent!.replace(/\s+/g, ' ').trim())).toEqual([
      'Esqueci volta um passo',
      'Com esforço repete',
      'De cor avança',
    ]);
    expect(button('Revelar')).toBeUndefined();
  });

  it('cada apresentação começa escondida e com lacunas novas, mesmo no mesmo passo', async () => {
    await open(entry(2));
    await shows('Revelar');
    expect(verse()).toBe('“ segunda, terceira quarta.”');
    await click('Revelar');
    await shows('Como foi?');

    vi.mocked(Math.random).mockReturnValue(0);
    settle();
    answers()[1].click(); // Com esforço

    await shows('Revelar');
    expect(text()).not.toContain('Como foi?');
    expect(verse()).toBe('“Primeira , terceira quarta.”');
  });

  it('desativa as respostas enquanto grava e conta um toque só', async () => {
    await open(entry(4));
    await click('Revelar');
    await shows('Como foi?');
    let finish!: () => void;
    const save = vi
      .spyOn(store, 'recordReview')
      .mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));

    settle();
    answers()[2].click();
    answers()[2].click();

    await vi.waitFor(() => expect(answers().every((item) => item.disabled)).toBe(true));
    expect(save).toHaveBeenCalledTimes(1);
    finish();
    await goesHome();
  });

  it('falha ao gravar avisa, mantém os três botões e permite tentar de novo', async () => {
    await open(entry(4));
    await click('Revelar');
    await shows('Como foi?');
    vi.spyOn(store, 'recordReview').mockRejectedValueOnce(new Error('sem espaço'));

    await click('De cor');

    await shows('Não consegui salvar. Tente de novo.');
    expect(answers()).toHaveLength(3);
    expect(answers().some((item) => item.disabled)).toBe(false);
    expect(verse()).toBe(verseText);
    expect(url()).toBe('/revisao');

    await click('De cor');
    await goesHome();
  });

  it('ignora toques até 350 ms depois da primeira apresentação', async () => {
    await open(entry(1));
    const save = vi.spyOn(store, 'recordReview');
    await shows('Continuar');

    clock += 349;
    button('Continuar')!.click();
    expect(save).not.toHaveBeenCalled();
    expect(button('Continuar')!.disabled).toBe(false);

    clock += 1;
    button('Continuar')!.click();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('toque duplo em "Revelar" não responde', async () => {
    await open(entry(2));
    const save = vi.spyOn(store, 'recordReview');
    await click('Revelar');
    await shows('Como foi?');

    clock += 300;
    answers()[1].click();

    expect(save).not.toHaveBeenCalled();
    expect(answers().some((item) => item.disabled)).toBe(false);

    clock += 50;
    answers()[1].click();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('toque duplo em "De cor" não aperta o "Continuar" do próximo', async () => {
    await open(entry(4, 'a', 1), entry(1, 'b', 2));
    await click('Revelar');
    await click('De cor');
    await shows('Ref b');
    const save = vi.spyOn(store, 'recordReview');

    await tapAtOnce('Continuar');
    await idle();
    expect(save).not.toHaveBeenCalled();

    await click('Continuar');
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('toque duplo em "De cor" não revela o próximo', async () => {
    await open(entry(4, 'a', 1), entry(2, 'b', 2));
    await click('Revelar');
    await click('De cor');
    await shows('Ref b');

    await tapAtOnce('Revelar');
    await idle();
    expect(text()).not.toContain('Como foi?');

    await click('Revelar');
    await shows('Como foi?');
  });

  it('começa a sessão uma vez só por visita', async () => {
    const start = vi.spyOn(ReviewSession.prototype, 'start');
    await open(entry(1, 'a', 1), entry(1, 'b', 2));
    await click('Continuar');
    await shows('Ref b');

    expect(start).toHaveBeenCalledTimes(1);
  });

  it('volta para Hoje quando a sessão acaba', async () => {
    await open(entry(1));
    await click('Continuar');
    await click('Revelar');
    await click('Esqueci'); // passo 2 → 1
    await click('Continuar');
    for (let step = 2; step <= 4; step++) {
      await click('Revelar');
      await click('De cor');
    }

    await goesHome();
  });

  it('sem nada a revisar volta para Hoje', async () => {
    await open();

    await goesHome();
  });

  it('o botão Fechar volta para Hoje', async () => {
    await open(entry(1));

    await click('Fechar');

    await goesHome();
  });

  it('avisa quando não consegue carregar e tenta de novo', async () => {
    vi.spyOn(store, 'listEntries').mockRejectedValueOnce(new Error('banco fechado'));
    await open(entry(1));
    await shows('Não consegui carregar. Tente de novo.');

    await click('Tentar de novo');

    await shows('Continuar');
    expect(text()).not.toContain('Não consegui carregar');
  });
});
