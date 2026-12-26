import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { newProgress } from '../../core/memorizer';
import { Entry, Step } from '../../core/model';
import { IndexedDbStore } from '../../data/indexeddb-store';
import { VerseStore } from '../../data/verse-store';
import { FakeBible, provideFakeBible } from '../../../testing/fake-bible';
import { ReviewSession } from '../../use-cases/review-session';

const now = new Date(2026, 11, 23, 12, 0);
const verseText = '“Quinta segunda, terceira quarta.”';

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

const source = {
  translationId: 't1',
  passageId: 'p1',
  fumsToken: 'fums-de-teste',
  checkedAt: now.toISOString(),
};

function setVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('tela Revisão', () => {
  let store: IndexedDbStore;
  let element: HTMLElement;
  let bible: FakeBible;
  let clock: number; // performance.now(), parado até o teste avançar

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    // Sem sorteio: as lacunas do passo 2 são sempre as primeiras palavras, salvo as difíceis.
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    store = new IndexedDbStore(`decor-revisao-${crypto.randomUUID()}`);
    bible = new FakeBible();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideFakeBible(bible),
        { provide: VerseStore, useValue: store },
      ],
    });
  });

  afterEach(() => {
    setVisibility('visible');
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function open(...entries: Entry[]): Promise<void> {
    await store.saveEntries(entries);
    const harness = await RouterTestingHarness.create('/revisao');
    element = harness.routeNativeElement!;
  }

  const plain = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const text = () => plain(element);
  const verse = () => plain(element.querySelector('app-verse-text'));
  const caption = () =>
    [...element.querySelectorAll('.caption p:not(.spoken)')].map(plain).join(' ').trim();
  const alert = () => plain(element.querySelector('footer [role="alert"]'));
  const announced = () => plain(element.querySelector('[role="status"] .spoken'));
  const gaps = () => element.querySelectorAll('[aria-label="palavra escondida"]');
  const current = () => element.querySelector('[aria-current]');
  const missed = () => [...element.querySelectorAll('.missed')].map(plain);
  const lit = () =>
    [...element.querySelectorAll('app-word-arc .tick')].map((tick) =>
      tick.classList.contains('lit'),
    );
  const field = () => element.querySelector('input')!;
  const button = (name: string) =>
    [...element.querySelectorAll('button')].find(
      (item) => (item.getAttribute('aria-label') ?? plain(item)) === name,
    );
  const has = (name: string) => vi.waitFor(() => expect(button(name)).toBeDefined());
  const captioned = (expected: string) => vi.waitFor(() => expect(caption()).toBe(expected));
  /** Passa a janela em que o rodapé recém-mudado ignora toques. */
  const settle = () => (clock += 350);
  const tap = async (name: string) => {
    await has(name);
    settle();
    button(name)!.click();
  };
  const update = () => new Promise((resolve) => setTimeout(resolve, 20));
  /** Como o teclado do telefone: só o evento `input`, uma letra por vez. */
  const type = async (letters: string) => {
    for (const letter of letters) {
      field().value += letter;
      field().dispatchEvent(new InputEvent('input', { data: letter }));
    }
    await update();
  };
  const pressReturn = (init: KeyboardEventInit = {}) =>
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ...init }));
  const url = () => TestBed.inject(Router).url;
  const goesHome = () => vi.waitFor(() => expect(url()).toBe('/'));
  const reviews = async () => (await store.readAll()).reviews;
  const LETTERS = 'qstq'; // Quinta segunda, terceira quarta

  /** Abre o teclado e escreve o versículo; `wrong` são os índices das palavras a errar. */
  async function writeAll(...wrong: number[]): Promise<void> {
    await vi.waitFor(() => expect(button('Escrever') ?? button('Não lembro')).toBeDefined());
    button('Escrever')?.click();
    await type([...LETTERS].map((letter, i) => (wrong.includes(i) ? 'xx' : letter)).join(''));
  }

  describe('escrever', () => {
    it('passo 1: texto à vista, legenda do passo e depois o progresso', async () => {
      await open(entry(1));
      await captioned('Escrever: digite a primeira letra de cada palavra');
      expect(text()).toContain('Ref v1');
      expect(verse()).toBe(verseText);
      expect(element.querySelectorAll('.later')).toHaveLength(4);
      expect(plain(current())).toBe('“Quinta');
      expect(lit()).toEqual([false, false, false, false]);

      await tap('Escrever');
      await type('q');

      expect(caption()).toBe('1 de 4 palavras');
      expect(lit()).toEqual([true, false, false, false]);
      expect(element.querySelectorAll('.later')).toHaveLength(3);
      expect(plain(current())).toBe('segunda,');
      expect(field().value).toBe('');
    });

    it('a legenda explica o passo só na primeira apresentação dele', async () => {
      await open(entry(1, 'a', 1), entry(1, 'b', 2));
      await captioned('Escrever: digite a primeira letra de cada palavra');
      await writeAll();
      await tap('Continuar');

      await vi.waitFor(() => expect(text()).toContain('Ref b'));
      expect(caption()).toBe('0 de 4 palavras');
    });

    it('com uma palavra só, a legenda fica no singular', async () => {
      const single = entry(1);
      await open({ ...single, verse: { ...single.verse, text: 'Alegrai-vos.' } });
      await tap('Escrever');
      await type('x');
      expect(caption()).toBe('Quase. Tente de novo.');
      await type('a');
      expect(caption()).toContain('Você acertou 1 de 1');
    });

    it('passo 2: metade em lacunas, que aparecem ao digitar', async () => {
      await open(entry(2));
      await captioned('Completar: digite a primeira letra de cada palavra');
      expect(gaps()).toHaveLength(2);
      expect(verse()).toBe('“ , terceira quarta.”');
      expect(element.innerHTML).not.toMatch(/quinta|segunda/i);

      await tap('Escrever');
      await type('q');

      expect(verse()).toBe('“Quinta , terceira quarta.”');
      expect(current()!.contains(gaps()[0])).toBe(true);
    });

    it('passo 2: some primeiro o que errou da última vez', async () => {
      await store.recordReview(entry(2).progress, {
        id: 'r1',
        verseId: 'v1',
        step: 2,
        answer: 'effort',
        at: now.toISOString(),
        attempt: {
          words: 4,
          misses: [{ index: 3, word: 'quarta', kind: 'forgotten', typed: '' }],
          slips: 0,
          seconds: 9,
        },
      });
      await open(entry(2));

      await vi.waitFor(() => expect(verse()).toBe('“ segunda, terceira .”'));
    });

    it('sem conseguir ler os erros, o passo 2 abre assim mesmo', async () => {
      vi.spyOn(store, 'listReviews').mockRejectedValue(new Error('banco fechado'));
      await open(entry(2));

      await has('Escrever');
      expect(gaps()).toHaveLength(2);
    });

    it('passo 3: só um bloco, igual para qualquer palavra, e nada do que falta no HTML', async () => {
      await open(entry(3));
      await captioned('De cor: digite a primeira letra de cada palavra');
      expect(verse()).toBe('');
      expect(gaps()).toHaveLength(1);
      const width = (gaps()[0] as HTMLElement).style.width;
      expect(element.innerHTML).not.toMatch(/quinta|segunda|terceira|quarta|“|”/i);

      await tap('Escrever');
      await type('qs');

      expect(verse()).toBe('“Quinta segunda,');
      expect(gaps()).toHaveLength(1);
      expect((gaps()[0] as HTMLElement).style.width).toBe(width);
      expect(element.innerHTML).not.toMatch(/terceira|quarta/i);
    });

    it('errar uma vez treme e avisa; a segunda mostra a palavra marcada', async () => {
      await open(entry(3));
      await tap('Escrever');
      await type('x');

      expect(caption()).toBe('Quase. Tente de novo.');
      expect(element.querySelector('.caption')!.getAttribute('role')).toBe('status');
      expect(current()!.classList).toContain('shake');
      expect(verse()).toBe('');

      await type('z');

      expect(caption()).toBe('1 de 4 palavras');
      expect(missed()).toEqual(['“Quinta']);
      expect(lit()).toEqual([false, false, false, false]);
      expect(element.querySelector('.shake')).toBeNull();
    });

    it('avisa ao leitor de tela qual palavra errou, até a próxima letra certa', async () => {
      await open(entry(3));
      await tap('Escrever');
      expect(announced()).toBe('');
      await type('xz');
      expect(announced()).toBe('Quinta, errada.');
      expect(element.innerHTML).not.toMatch(/segunda/i);

      await type('q'); // corrige a palavra que acabou de ver
      expect(caption()).toBe('1 de 4 palavras');
      expect(announced()).toBe('Quinta, errada.');

      await type('s');
      expect(announced()).toBe('');
      await type('txx');
      expect(announced()).toBe('quarta, errada.'); // a última, já no resultado
      expect(caption()).toContain('Você acertou 2 de 4');
    });

    it('depois de se corrigir, a repetição da letra já conta', async () => {
      await open(entry(1));
      await tap('Escrever');
      await type('xzqq');
      expect(caption()).toBe('Quase. Tente de novo.');
      expect(announced()).toBe('');
    });

    it('a palavra errada só ganha o destaque no resultado', async () => {
      await open(entry(1));
      const writing = () =>
        element.querySelector('app-verse-text')!.classList.contains('unfinished');
      await tap('Escrever');
      await type('xz');
      expect(writing()).toBe(true);
      await type('stq');
      expect(writing()).toBe(false);
      expect(missed()).toEqual(['“Quinta']);
    });

    it('acertar na segunda chance não marca erro', async () => {
      await open(entry(1));
      await tap('Escrever');
      await type('xq');

      expect(missed()).toEqual([]);
      expect(lit()[0]).toBe(true);
    });

    it('"Não lembro" mostra a palavra, guarda o foco e conta um toque duplo só uma vez', async () => {
      await open(entry(3));
      await tap('Escrever');
      await has('Não lembro');
      button('Não lembro')!.click(); // o segundo toque em "Escrever"
      await update();
      expect(missed()).toEqual([]);

      await tap('Não lembro');
      clock += 349;
      button('Não lembro')!.click();
      await update();

      expect(missed()).toEqual(['“Quinta']);
      expect(document.activeElement).toBe(field());

      await tap('Não lembro');
      await update();
      expect(missed()).toEqual(['“Quinta', 'segunda,']);
    });

    it('tocar em qualquer parte da tela não tira o foco do campo', async () => {
      await open(entry(1));
      await tap('Escrever');
      await has('Não lembro');
      for (const selector of ['.veiled', 'app-verse-text', 'h1', 'svg', '.caption', '.icon']) {
        const target = element.querySelector(selector)!;
        const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
        target.dispatchEvent(down);
        expect(down.defaultPrevented).toBe(true);
      }
    });

    it('sem foco mostra "Escrever"; com foco, "Não lembro"', async () => {
      await open(entry(1));
      await has('Escrever');
      expect(button('Escrever')!.classList).toContain('primary');
      expect(button('Não lembro')).toBeUndefined();

      button('Escrever')!.click();
      expect(document.activeElement).toBe(field()); // no próprio toque
      await has('Não lembro');
      expect(button('Não lembro')!.classList).toContain('veiled');
      expect(button('Escrever')).toBeUndefined();

      field().blur();
      await has('Escrever');

      element.querySelector<HTMLElement>('app-verse-text')!.click();
      expect(document.activeElement).toBe(field());
    });

    it('"Não lembro" continua ali quando recebe o foco pela tecla Tab', async () => {
      await open(entry(1));
      await tap('Escrever');
      await has('Não lembro');
      button('Não lembro')!.focus();
      await update();
      expect(button('Não lembro')).toBeDefined();

      await tap('Não lembro');
      expect(document.activeElement).toBe(field());
    });

    it('fechar o teclado no meio não perde o que foi escrito', async () => {
      await open(entry(1));
      await tap('Escrever');
      await type('q');
      field().blur();
      await tap('Escrever');
      await type('s');

      expect(caption()).toBe('2 de 4 palavras');
    });

    it('sair no meio não registra a tentativa', async () => {
      await open(entry(1));
      await tap('Escrever');
      await type('qs');
      await tap('Fechar');

      await goesHome();
      expect(await reviews()).toEqual([]);
    });
  });

  describe('resultado', () => {
    const good = () => element.classList.contains('good');

    it('mostra os acertos, o texto com os erros marcados e a próxima data', async () => {
      await open(entry(3));
      await writeAll(1);
      await captioned('Você acertou 3 de 4 Próxima revisão: amanhã');

      expect(good()).toBe(true);
      expect(verse()).toBe(verseText);
      expect(missed()).toEqual(['segunda,']);
      expect(lit()).toEqual([true, false, true, true]);
      expect(current()).toBeNull();
      expect(button('Continuar')!.classList).toContain('primary');
    });

    it.each([
      [1, [], true, 'Você acertou 4 de 4 A seguir: Completar'],
      [1, [0, 1], false, 'Você acertou 2 de 4 A seguir: Completar'],
      [2, [], true, 'Você acertou 4 de 4 A seguir: De cor'],
      [2, [0], true, 'Você acertou 3 de 4 A seguir: Completar'],
      [2, [0, 1], false, 'Você acertou 2 de 4 Sem pressa. A seguir: Escrever'],
      [3, [0, 1], false, 'Você acertou 2 de 4 Sem pressa. Próxima revisão: hoje'],
    ] as const)('passo %s errando %j: verde %s, "%s"', async (step, wrong, green, expected) => {
      await open(entry(step));
      await writeAll(...wrong);

      await captioned(expected);
      expect(good()).toBe(green);
    });

    it('grava erros, escorregões e a duração desde a primeira letra', async () => {
      await open(entry(3));
      await has('Escrever');
      clock += 60_000; // antes de começar não conta
      await tap('Escrever');
      await type('xq');
      clock += 5_000;
      await type('zw');
      await tap('Não lembro'); // mais 0,35 s
      clock += 2_000;
      await type('q');
      await captioned('Você acertou 2 de 4 Sem pressa. Próxima revisão: hoje');

      expect(await reviews()).toMatchObject([
        {
          step: 3,
          answer: 'forgot',
          attempt: {
            words: 4,
            misses: [
              { index: 1, word: 'segunda', kind: 'wrong', typed: 'zw' },
              { index: 2, word: 'terceira', kind: 'forgotten', typed: '' },
            ],
            slips: 1,
            seconds: 7,
          },
        },
      ]);
    });

    it('o tempo com o app fora da tela não conta, e o teclado fecha', async () => {
      await open(entry(1));
      await tap('Escrever');
      await type('q');
      clock += 3_000;
      setVisibility('hidden');
      expect(document.activeElement).not.toBe(field());
      clock += 600_000;
      setVisibility('visible');
      await has('Escrever');
      clock += 2_000;
      await type('stq');

      await vi.waitFor(async () => expect((await reviews())[0]?.attempt?.seconds).toBe(5));
    });

    it('a duração recomeça a cada versículo', async () => {
      await open(entry(1, 'a', 1), entry(1, 'b', 2));
      await tap('Escrever');
      await type('q');
      clock += 8_000;
      await type('stq');
      await tap('Continuar');
      await captioned('0 de 4 palavras');
      await type('q');
      clock += 2_000;
      await type('stq');

      await vi.waitFor(async () =>
        expect((await reviews()).map(({ attempt }) => attempt!.seconds).sort()).toEqual([2, 8]),
      );
    });

    it('"Continuar" foca o campo no próprio toque, sem esperar a gravação', async () => {
      await open(entry(1, 'a', 1), entry(1, 'b', 2));
      let finish!: () => void;
      const save = vi
        .spyOn(store, 'recordReview')
        .mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
      await writeAll();
      field().blur();

      await tap('Continuar');
      expect(document.activeElement).toBe(field());
      settle();
      button('Continuar')!.click();
      await update();
      expect(text()).toContain('Ref a');

      finish();
      await vi.waitFor(() => expect(text()).toContain('Ref b'));
      expect(save).toHaveBeenCalledTimes(1);
      expect(button('Não lembro')).toBeDefined();
      expect(document.activeElement).toBe(field());
    });

    it('na última revisão do dia "Continuar" não abre o teclado à toa', async () => {
      await open(entry(3));
      await writeAll();
      await has('Continuar');
      field().blur();
      const focus = vi.spyOn(field(), 'focus');

      await tap('Continuar');

      expect(focus).not.toHaveBeenCalled();
      await goesHome();
    });

    it('uma letra ou um retorno atrasados não pulam o resultado', async () => {
      await open(entry(1, 'a', 1), entry(1, 'b', 2));
      await writeAll();
      await type('q');
      clock += 349;
      pressReturn();
      button('Continuar')!.click();
      await update();
      expect(caption()).toContain('Você acertou 4 de 4');

      clock += 1;
      pressReturn();
      await vi.waitFor(() => expect(text()).toContain('Ref b'));
      expect(caption()).toBe('0 de 4 palavras');
    });

    it('o toque duplo em "Continuar" não vira "Não lembro" no próximo', async () => {
      await open(entry(1, 'a', 1), entry(1, 'b', 2));
      await writeAll();
      await tap('Continuar');
      await has('Não lembro');
      button('Não lembro')!.click();
      await update();

      expect(missed()).toEqual([]);
      expect(caption()).toBe('0 de 4 palavras');
    });

    it('o retorno não faz nada enquanto se escreve', async () => {
      await open(entry(1));
      await tap('Escrever');
      await type('q');
      settle();
      pressReturn();
      await update();

      expect(caption()).toBe('1 de 4 palavras');
    });

    it('falha ao gravar avisa e guarda a tentativa para repetir', async () => {
      await open(entry(3));
      const save = vi.spyOn(store, 'recordReview').mockRejectedValueOnce(new Error('sem espaço'));
      await writeAll(1);

      await has('Tentar de novo');
      expect(alert()).toBe('Não consegui salvar. Tente de novo.');
      expect(verse()).toBe(verseText);
      const [, failed] = save.mock.calls[0];
      vi.setSystemTime(new Date(+now + 60_000));

      await tap('Tentar de novo');
      button('Continuar')?.click(); // o segundo toque
      await captioned('Você acertou 3 de 4 Próxima revisão: amanhã');

      expect(alert()).toBe('');
      expect(url()).toBe('/revisao');
      expect(await reviews()).toEqual([{ ...failed, id: expect.any(String) }]);

      await tap('Continuar');
      await goesHome();
    });

    it('se a gravação falha depois de "Continuar", fica no resultado', async () => {
      await open(entry(3));
      let fail!: (error: Error) => void;
      vi.spyOn(store, 'recordReview').mockReturnValueOnce(
        new Promise<void>((_, reject) => (fail = reject)),
      );
      await writeAll();
      await tap('Continuar');
      fail(new Error('sem espaço'));

      await has('Tentar de novo');
      settle();
      pressReturn(); // o retorno também repete
      await captioned('Você acertou 4 de 4 Próxima revisão: amanhã');
      expect(await reviews()).toHaveLength(1);
    });
  });

  describe('a referência', () => {
    const TEXT = 'Quinta segunda, terceira quarta.';
    /** Só a referência venceu, se `step` não disser outra coisa. */
    const placed = (reference = 'Salmos 119:11', id = 'v1', second = 0): Entry => {
      const item = entry(3, id, second);
      return {
        verse: { ...item.verse, reference, text: TEXT },
        progress: {
          ...item.progress,
          dueOn: '2027-01-10',
          updatedAt: new Date(2026, 11, 20, 12, 0).toISOString(),
          place: { dueOn: '2026-12-22', memory: null },
        },
      };
    };
    const learning = (step: Step, reference = 'Salmos 119:11', id = 'v1', second = 0): Entry => {
      const item = entry(step, id, second);
      return { ...item, verse: { ...item.verse, reference } };
    };
    const part = (name: string) =>
      element.querySelector<HTMLInputElement>(`[data-part="${name}"]`)!;
    const title = () => plain(element.querySelector('h1'));
    const titled = (expected: string) => vi.waitFor(() => expect(title()).toBe(expected));
    const answer = () => [...element.querySelectorAll('.answer p')].map(plain).join(' ');
    const good = () => element.classList.contains('good');
    /** Nem à vista, nem em atributo, nem no título da página. */
    const hidesReference = () => {
      expect(element.outerHTML).not.toMatch(/salmos|119/i);
      const values = [...element.querySelectorAll('input')].map(({ value }) => value).join(' ');
      expect(values).not.toMatch(/salmos|119/i);
      expect(document.title).not.toMatch(/salmos|119/i);
    };
    const fill = async (book: string, chapter: string, verseNumber: string) => {
      await vi.waitFor(() => expect(part('book')).not.toBeNull());
      clock += 500; // passa o tempo em que as últimas letras do texto são ignoradas
      const values = { book, chapter, verse: verseNumber };
      for (const [name, value] of Object.entries(values)) {
        part(name).focus();
        part(name).value = value;
        part(name).dispatchEvent(new InputEvent('input', { bubbles: true }));
      }
      await update();
    };
    const respond = async (book: string, chapter: string, verseNumber: string) => {
      await fill(book, chapter, verseNumber);
      await tap('Conferir');
      await update();
    };
    /** Copia a referência antes do texto e escreve o texto. */
    const learnText = async (...wrong: number[]) => {
      await titled('Onde fica?');
      await respond('sl', '119', '11');
      await writeAll(...wrong);
    };

    describe('"Onde está?"', () => {
      it('mostra o texto inteiro e não revela a referência', async () => {
        await open(placed());
        await titled('Onde está?');
        expect(verse()).toBe(TEXT);
        expect(gaps()).toHaveLength(0);
        expect(element.querySelectorAll('.later')).toHaveLength(0);
        expect(caption()).toBe('Escreva livro, capítulo e versículo');
        expect(lit()).toEqual([false, false, false]);
        expect(button('Conferir')!.classList).toContain('primary');
        expect((button('Conferir') as HTMLButtonElement).disabled).toBe(true);
        expect(button('Não lembro')!.classList).toContain('veiled');
        expect(button('Escrever')).toBeUndefined();
        hidesReference();

        element.querySelector<HTMLElement>('app-verse-text')!.click();
        expect(document.activeElement).not.toBe(field());
      });

      it.each([
        ['sl', '119', '11', [true, true, true], true, '3 de 3 Próxima revisão: amanhã', ''],
        [
          'Salmos',
          '119',
          '105',
          [true, true, false],
          true,
          '2 de 3 Próxima revisão: amanhã',
          ' Você respondeu Salmos 119:105',
        ],
        [
          'joao',
          '3',
          '11',
          [false, false, true],
          false,
          '1 de 3 Sem pressa. Próxima revisão: hoje',
          ' Você respondeu João 3:11',
        ],
      ])('responder %s %s:%s acende %j', async (book, chapter, v, marks, green, result, note) => {
        await open(placed());
        await respond(book, chapter, v);

        await captioned(`Você acertou ${result}`);
        expect(lit()).toEqual(marks);
        expect(good()).toBe(green);
        expect(answer()).toBe(`Salmos 119:11${note}`);
        expect(announced()).toBe('A referência é Salmos 119:11.');
        expect(verse()).toBe(TEXT);
        expect(part('book')).toBeNull();
        expect(button('Continuar')!.classList).toContain('primary');
      });

      it('"Não lembro" encerra como Esqueci e mostra a resposta', async () => {
        await open(placed());
        await tap('Não lembro');
        button('Não lembro')?.click();

        await captioned('Você acertou 0 de 3 Sem pressa. Próxima revisão: hoje');
        expect(answer()).toBe('Salmos 119:11');
        expect(good()).toBe(false);
        expect(await reviews()).toMatchObject([
          {
            answer: 'forgot',
            place: { book: '', chapter: 0, verse: 0, seconds: 0, learning: false },
          },
        ]);
      });

      it('grava uma vez, com a duração desde a primeira tecla', async () => {
        await open(placed());
        await titled('Onde está?');
        clock += 60_000;
        await fill('sl', '119', '12');
        clock += 8_000;
        settle();
        button('Conferir')!.click();
        button('Conferir')?.click();
        await captioned('Você acertou 2 de 3 Próxima revisão: amanhã');

        expect(await reviews()).toMatchObject([
          {
            answer: 'effort',
            place: { book: 'PSA', chapter: 119, verse: 12, seconds: 8, learning: false },
          },
        ]);
      });

      it('em um trecho, pede e aceita o primeiro versículo', async () => {
        await open(placed('João 3:16-18'));
        await captioned('Escreva livro, capítulo e o primeiro versículo');
        await respond('jo', '3', '16');
        await captioned('Você acertou 3 de 3 Próxima revisão: amanhã');
        expect(answer()).toBe('João 3:16-18');
      });

      it('falha ao gravar avisa e deixa repetir', async () => {
        await open(placed());
        vi.spyOn(store, 'recordReview').mockRejectedValueOnce(new Error('sem espaço'));
        await respond('sl', '119', '11');
        await has('Tentar de novo');
        expect(alert()).toBe('Não consegui salvar. Tente de novo.');
        expect(answer()).toBe('Salmos 119:11');

        await tap('Tentar de novo');
        await captioned('Você acertou 3 de 3 Próxima revisão: amanhã');
        expect(await reviews()).toHaveLength(1);
      });

      it('avisa a exibição do texto uma vez só', async () => {
        const viewed = vi.spyOn(bible, 'viewed');
        const item = placed();
        item.verse.source = source;
        await open(item);
        await titled('Onde está?');
        expect(viewed.mock.calls).toEqual([[source]]);
        await respond('sl', '119', '11');
        await has('Continuar');
        expect(viewed).toHaveBeenCalledTimes(1);
      });

      it('na última do dia "Continuar" não abre o teclado; se esqueceu, abre', async () => {
        await open(placed());
        await tap('Não lembro');
        await has('Continuar');
        const focus = vi.spyOn(field(), 'focus');
        await tap('Continuar');
        expect(focus).toHaveBeenCalledTimes(1);
        await vi.waitFor(() => expect(part('book')).not.toBeNull());

        await respond('sl', '119', '11');
        await has('Continuar');
        field().blur();
        focus.mockClear();
        await tap('Continuar');
        expect(focus).not.toHaveBeenCalled();
        await goesHome();
      });

      it('com o teclado aberto, passa do resultado ao Livro do próximo', async () => {
        await open(placed('Salmos 119:11', 'a', 1), placed('Salmos 119:12', 'b', 2));
        await respond('sl', '119', '11');
        await has('Continuar');
        expect(document.activeElement).toBe(field());
        await tap('Continuar');

        await vi.waitFor(() => expect(document.activeElement).toBe(part('book')));
        expect(caption()).toBe('Escreva livro, capítulo e versículo');
        expect(lit()).toEqual([false, false, false]);
        hidesReference();
        button('Não lembro')!.click(); // o segundo toque em "Continuar"
        await update();
        expect(part('book')).not.toBeNull();
      });

      it('sair do app fecha o teclado e guarda o que foi escrito', async () => {
        await open(placed());
        await fill('sl', '119', '1');
        setVisibility('hidden');
        expect(element.contains(document.activeElement)).toBe(false);
        setVisibility('visible');
        await update();
        expect(part('chapter').value).toBe('119');
      });

      it('os campos recebem o toque; o resto da tela não tira o foco deles', async () => {
        await open(placed());
        await titled('Onde está?');
        const prevented = (target: Element) => {
          const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
          target.dispatchEvent(down);
          return down.defaultPrevented;
        };
        expect(prevented(part('book'))).toBe(false);
        expect(prevented(button('Conferir')!)).toBe(true);
        expect(prevented(element.querySelector('app-verse-text')!)).toBe(true);
      });
    });

    describe('ao aprender', () => {
      it.each([1, 2] as const)(
        'passo %s: referência, texto, referência e só então o resultado',
        async (step) => {
          await open(learning(step));
          await titled('Onde fica?');
          expect(answer()).toBe('Salmos 119:11');
          expect(element.querySelector('app-verse-text')).toBeNull();
          expect(button('Não lembro')).toBeUndefined();

          await fill('sl', '119', '11');
          settle();
          button('Conferir')!.click();
          expect(document.activeElement).toBe(field()); // no próprio toque
          await titled('Salmos 119:11');
          expect(caption()).toContain('digite a primeira letra de cada palavra');
          button('Não lembro')?.click(); // o segundo toque em "Conferir"
          await update();
          expect(missed()).toEqual([]);
          expect(await reviews()).toEqual([]);

          await type('qst');
          field().value = 'q';
          field().dispatchEvent(new InputEvent('input'));
          expect(document.activeElement).toBe(part('book')); // na própria tecla
          await titled('Onde está?');
          expect(verse()).toBe(verseText);
          expect(good()).toBe(false);
          expect(caption()).toBe('Escreva livro, capítulo e versículo');
          hidesReference();
          await vi.waitFor(async () => expect(await reviews()).toHaveLength(1));

          await respond('sl', '119', '11');
          await captioned(`Você acertou 4 de 4 A seguir: ${step === 1 ? 'Completar' : 'De cor'}`);
          expect(title()).toBe('Salmos 119:11');
          expect(answer()).toBe('Você lembrou a referência');
          expect(good()).toBe(true);
          expect(await reviews()).toHaveLength(2);
        },
      );

      it('antes do texto, o erro mostra o que difere, deixa corrigir e não é guardado', async () => {
        await open(learning(1));
        await titled('Onde fica?');
        await fill('sl', '118', '12');
        settle();
        button('Conferir')!.click();
        expect(document.activeElement).toBe(part('chapter')); // no próprio toque
        await captioned('Quase. Confira o capítulo e o versículo.');
        expect(lit()).toEqual([true, false, false]);
        expect(part('chapter').ariaInvalid).toBe('true');
        expect(title()).toBe('Onde fica?');

        await respond('sl', '119', '11');
        await titled('Salmos 119:11');
        expect(await reviews()).toEqual([]);
      });

      it('depois do texto, o erro mostra a certa, é guardado uma vez e segue', async () => {
        await open(learning(2));
        await learnText(0);
        await titled('Onde está?');
        await fill('joao', '3', '16');
        settle();
        button('Conferir')!.click();
        button('Conferir')?.click();
        await captioned('Você acertou 3 de 4 A seguir: Completar');

        expect(answer()).toBe('A referência é Salmos 119:11 Você respondeu João 3:16');
        expect(missed()).toEqual(['“Quinta']);
        expect(lit()).toEqual([false, true, true, true]);
        const notes = (await reviews()).filter(({ place }) => place);
        expect(notes).toMatchObject([
          { step: 2, answer: 'forgot', place: { book: 'JHN', chapter: 3, learning: true } },
        ]);
        await tap('Continuar');
        await titled('Onde fica?');
      });

      it('"Não lembro" na última também segue', async () => {
        await open(learning(1));
        await learnText();
        await titled('Onde está?');
        await tap('Não lembro');
        await captioned('Você acertou 4 de 4 A seguir: Completar');
        expect(answer()).toBe('A referência é Salmos 119:11');
        await vi.waitFor(async () => expect(await reviews()).toHaveLength(2));
      });

      it('sair durante a última não perde o texto', async () => {
        await open(learning(1));
        await learnText();
        await titled('Onde está?');
        await tap('Fechar');
        await goesHome();
        await vi.waitFor(async () => expect(await reviews()).toHaveLength(1));
        expect((await store.getEntry('v1'))!.progress.step).toBe(2);
      });

      it('se só a referência não gravar, a revisão segue e ela é tentada de novo', async () => {
        await open(learning(1));
        await learnText();
        await titled('Onde está?');
        await vi.waitFor(async () => expect(await reviews()).toHaveLength(1));
        vi.spyOn(store, 'recordReview').mockRejectedValueOnce(new Error('sem espaço'));
        await respond('sl', '119', '11');
        await captioned('Você acertou 4 de 4 A seguir: Completar');
        expect(alert()).toBe('');

        await tap('Continuar');
        await titled('Onde fica?');
        await vi.waitFor(async () => expect(await reviews()).toHaveLength(2));
      });

      it('letras a mais no fim do texto não caem no Livro', async () => {
        await open(learning(1));
        await learnText();
        await titled('Onde está?');
        clock += 200;
        part('book').value = 'o';
        part('book').dispatchEvent(new InputEvent('input', { bubbles: true }));
        await update();
        expect(part('book').value).toBe('');
        expect(document.activeElement).toBe(part('book'));
      });

      it('se o texto não gravar, avisa já na última e tenta de novo ao respondê-la', async () => {
        await open(learning(1));
        vi.spyOn(store, 'recordReview').mockRejectedValueOnce(new Error('sem espaço'));
        await learnText();
        await titled('Onde está?');
        await vi.waitFor(() => expect(alert()).toBe('Não consegui salvar. Tente de novo.'));
        expect(button('Tentar de novo')).toBeUndefined();

        await respond('sl', '119', '11');
        await captioned('Você acertou 4 de 4 A seguir: Completar');
        expect(alert()).toBe('');
        expect(button('Continuar')).toBeDefined();
        expect(await reviews()).toHaveLength(2);
        expect((await store.getEntry('v1'))!.progress.step).toBe(2);
      });

      it('se o texto continuar sem gravar, o resultado deixa repetir sem perder nada', async () => {
        await open(learning(1));
        const fail = new Error('sem espaço');
        vi.spyOn(store, 'recordReview').mockRejectedValueOnce(fail).mockRejectedValueOnce(fail);
        await learnText();
        await titled('Onde está?');
        await respond('sl', '119', '11');
        await has('Tentar de novo');
        expect(alert()).toBe('Não consegui salvar. Tente de novo.');

        await tap('Tentar de novo');
        await captioned('Você acertou 4 de 4 A seguir: Completar');
        expect(await reviews()).toHaveLength(2);
        expect((await store.getEntry('v1'))!.progress.step).toBe(2);
      });

      it('avisa a exibição do texto só quando ele aparece', async () => {
        const viewed = vi.spyOn(bible, 'viewed');
        const item = learning(1);
        item.verse.source = source;
        await open(item);
        await titled('Onde fica?');
        expect(viewed).not.toHaveBeenCalled();
        await learnText();
        await titled('Onde está?');
        await respond('sl', '119', '11');
        await has('Continuar');
        expect(viewed.mock.calls).toEqual([[source]]);
      });
    });

    it('com uma referência que não cabe no formulário, só o texto, e a fila segue', async () => {
      const wide = 'João 3:1618';
      const recited = placed(wide, 'a', 1);
      recited.progress.dueOn = '2026-12-23';
      await open(
        recited,
        placed(wide, 'so-referencia', 2),
        learning(3, wide, 'b', 3),
        learning(2, wide, 'c', 4),
        learning(1, wide, 'd', 5),
        learning(1, 'Ref 1', 'e', 6),
      );
      const seen: string[] = [];
      await has('Escrever');
      // Cada resposta certa sobe um passo: 1 + 1 + 2 + 3 + 3 cartões.
      for (let i = 0; i < 10; i++) {
        expect(part('book')).toBeNull();
        seen.push(title());
        await writeAll();
        await tap('Continuar');
        if (i < 9) await vi.waitFor(() => expect(button('Continuar')).toBeUndefined());
      }
      await goesHome();
      expect(seen.filter((name) => name === 'Ref 1')).toHaveLength(3);
      expect((await reviews()).every(({ place }) => !place)).toBe(true);
    });

    it('em De cor e com referência livre, só o texto', async () => {
      await open(learning(3, 'Salmos 119:11', 'a', 1), learning(1, 'Ref 1', 'b', 2));
      await titled('Salmos 119:11');
      expect(part('book')).toBeNull();
      await writeAll();
      await captioned('Você acertou 4 de 4 Próxima revisão: amanhã');
      expect(answer()).toBe('');

      await tap('Continuar');
      await titled('Ref 1');
      expect(part('book')).toBeNull();
      await writeAll();
      await captioned('Você acertou 4 de 4 A seguir: Completar');
    });
  });

  describe('exibição do texto', () => {
    it('avisa ao mostrar nos passos 1 e 2, uma vez por apresentação', async () => {
      const viewed = vi.spyOn(bible, 'viewed');
      const shown = entry(1);
      shown.verse.source = source;
      await open(shown);
      await has('Escrever');
      expect(viewed.mock.calls).toEqual([[source]]);

      await writeAll();
      expect(viewed).toHaveBeenCalledTimes(1);

      await tap('Continuar');
      await captioned('Completar: digite a primeira letra de cada palavra');
      expect(viewed).toHaveBeenCalledTimes(2);
    });

    it('no passo 3 avisa só no resultado, e não de novo ao repetir a gravação', async () => {
      const viewed = vi.spyOn(bible, 'viewed');
      vi.spyOn(store, 'recordReview').mockRejectedValueOnce(new Error('sem espaço'));
      const shown = entry(3);
      shown.verse.source = source;
      await open(shown);
      await tap('Escrever');
      await type('qst');
      expect(viewed).not.toHaveBeenCalled();

      await type('q');
      await tap('Tentar de novo');
      await captioned('Você acertou 4 de 4 Próxima revisão: amanhã');
      expect(viewed.mock.calls).toEqual([[source]]);
    });

    it('uma falha ao avisar não atrapalha a revisão', async () => {
      vi.spyOn(bible, 'viewed').mockImplementation(() => {
        throw new Error('sem rede');
      });
      const shown = entry(1);
      shown.verse.source = source;
      await open(shown);

      await has('Escrever');
      expect(verse()).toBe(verseText);
    });
  });

  describe('sessão', () => {
    it('leva um versículo do passo 1 ao fim e volta para Hoje', async () => {
      const start = vi.spyOn(ReviewSession.prototype, 'start');
      await open(entry(1));
      for (const step of ['Escrever', 'Completar', 'De cor']) {
        await captioned(`${step}: digite a primeira letra de cada palavra`);
        await writeAll();
        await tap('Continuar');
      }

      await goesHome();
      expect(start).toHaveBeenCalledTimes(1);
      expect(await reviews()).toHaveLength(3);
    });

    it('sem nada a revisar volta para Hoje', async () => {
      await open();
      await goesHome();
    });

    it('um texto só com sinais não prende a revisão', async () => {
      const empty = entry(1);
      await open({ ...empty, verse: { ...empty.verse, text: '...' } });
      await has('Continuar');
    });

    it('avisa quando não consegue carregar e tenta de novo', async () => {
      vi.spyOn(store, 'listEntries').mockRejectedValueOnce(new Error('banco fechado'));
      await open(entry(1));
      await vi.waitFor(() => expect(text()).toContain('Não consegui carregar. Tente de novo.'));

      await tap('Tentar de novo');

      await has('Escrever');
      expect(text()).not.toContain('Não consegui carregar');
    });

    it('sair enquanto grava não leva de volta para Hoje nem prepara o próximo', async () => {
      await open(entry(3, 'a', 1), entry(2, 'b', 2));
      let finish!: () => void;
      vi.spyOn(store, 'recordReview').mockReturnValue(
        new Promise<void>((resolve) => (finish = resolve)),
      );
      await writeAll();
      await tap('Continuar');
      await TestBed.inject(Router).navigateByUrl('/adicionar');
      vi.mocked(Math.random).mockClear();
      finish();
      await update();

      expect(url()).toBe('/adicionar');
      expect(Math.random).not.toHaveBeenCalled();
    });

    it('cada cartão novo e o resultado começam no topo', async () => {
      await open(entry(1, 'a', 1), entry(1, 'b', 2));
      await has('Escrever');
      const body = element.querySelector('main')!;
      Object.defineProperty(body, 'scrollTop', { value: 120, writable: true });

      await writeAll();

      await has('Continuar');
      expect(body.scrollTop).toBe(0);
    });

    it('põe a palavra pedida no meio do que se vê', async () => {
      await open(entry(1));
      await tap('Escrever');
      const body = element.querySelector('main')!;
      const rect = (top: number, height: number) => ({ top, height }) as DOMRect;
      vi.spyOn(body, 'getBoundingClientRect').mockReturnValue(rect(100, 200));
      const word = element.querySelectorAll('.word')[1];
      vi.spyOn(word, 'getBoundingClientRect').mockReturnValue(rect(400, 40));
      Object.defineProperty(body, 'scrollTop', { value: 50, writable: true });

      await type('q');

      expect(body.scrollTop).toBe(270); // 50 + (400 - 100) - (200 - 40) / 2
    });

    it.each([
      [20, '2rem'],
      [21, '1.625rem'],
      [40, '1.625rem'],
      [41, '1.3125rem'],
    ])('com %s palavras o versículo usa %s', async (count, size) => {
      const long = entry(1);
      await open({ ...long, verse: { ...long.verse, text: Array(count).fill('la').join(' ') } });

      await has('Escrever');
      const host = element.querySelector<HTMLElement>('app-verse-text')!;
      expect(host.style.getPropertyValue('--size')).toBe(size);
    });
  });

  describe('com o teclado aberto', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('ocupa só a parte visível, com o arco baixo', async () => {
      const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, scale: 1 });
      vi.stubGlobal('visualViewport', viewport);
      await open(entry(1));
      await has('Escrever');
      expect(element.style.height).toBe('844px');
      expect(element.classList).not.toContain('short');

      Object.assign(viewport, { height: 500, offsetTop: 30 });
      viewport.dispatchEvent(new Event('resize'));

      await vi.waitFor(() => expect(element.style.height).toBe('500px'));
      expect(element.style.top).toBe('30px');
      expect(element.classList).toContain('short');
      expect(element.querySelector('app-word-arc')!.classList).toContain('flat');
    });

    it('em telas altas, decide pelo tanto que o teclado cobre', async () => {
      const viewport = Object.assign(new EventTarget(), { height: 932, offsetTop: 0, scale: 1 });
      vi.stubGlobal('visualViewport', viewport);
      vi.stubGlobal('innerHeight', 932);
      await open(entry(1));
      await has('Escrever');
      expect(element.classList).not.toContain('short');

      viewport.height = 596;
      viewport.dispatchEvent(new Event('resize'));
      await vi.waitFor(() => expect(element.classList).toContain('short'));
    });

    it('tocar no versículo reabre o teclado que fechou sem tirar o foco', async () => {
      const viewport = Object.assign(new EventTarget(), { height: 500, offsetTop: 0, scale: 1 });
      vi.stubGlobal('visualViewport', viewport);
      vi.stubGlobal('innerHeight', 844);
      await open(entry(1));
      await tap('Escrever');
      await has('Não lembro');
      const calls: string[] = [];
      field().addEventListener('blur', () => calls.push('blur'));
      field().addEventListener('focus', () => calls.push('focus'));
      const tapVerse = () => element.querySelector<HTMLElement>('app-verse-text')!.click();

      settle();
      tapVerse();
      expect(calls).toEqual([]); // aberto: não pisca

      viewport.height = 844;
      viewport.dispatchEvent(new Event('resize'));
      tapVerse();
      expect(calls).toEqual(['blur', 'focus']);
      tapVerse(); // o teclado ainda está subindo
      expect(calls).toEqual(['blur', 'focus']);
      await update();
      expect(button('Não lembro')).toBeDefined();
    });

    it('em tela pequena, o formulário da referência dispensa o arco; o resultado não', async () => {
      const viewport = Object.assign(new EventTarget(), { height: 330, offsetTop: 0, scale: 1 });
      vi.stubGlobal('visualViewport', viewport);
      const item = entry(1);
      await open({ ...item, verse: { ...item.verse, reference: 'Salmos 119:11' } });
      await has('Conferir');
      expect(element.querySelector('app-word-arc svg')).toBeNull();
      expect(caption()).toBe('Escreva livro, capítulo e versículo');

      viewport.height = 500;
      viewport.dispatchEvent(new Event('resize'));
      await vi.waitFor(() => expect(element.querySelector('app-word-arc svg')).not.toBeNull());
    });

    it('rolar um texto só para ler não se desfaz quando o teclado abre', async () => {
      const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, scale: 1 });
      vi.stubGlobal('visualViewport', viewport);
      const item = entry(3);
      const place = { dueOn: '2026-12-20', memory: null };
      const updatedAt = new Date(2026, 11, 19, 12, 0).toISOString();
      await open({
        verse: { ...item.verse, reference: 'Salmos 119:11' },
        progress: { ...item.progress, dueOn: '2027-01-10', updatedAt, place },
      });
      await has('Conferir');
      const body = element.querySelector('main')!;
      Object.defineProperty(body, 'scrollTop', { value: 120, writable: true });
      viewport.height = 500;
      viewport.dispatchEvent(new Event('resize'));
      await vi.waitFor(() => expect(element.style.height).toBe('500px'));
      expect(body.scrollTop).toBe(120);
    });

    it('sem visualViewport usa a altura da folha de estilo', async () => {
      vi.stubGlobal('visualViewport', undefined);
      await open(entry(1));
      await has('Escrever');
      expect(element.style.height).toBe('');
    });
  });
});
