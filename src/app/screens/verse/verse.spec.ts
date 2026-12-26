import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FakeBible, provideFakeBible } from '../../../testing/fake-bible';
import { routes } from '../../app.routes';
import { newProgress } from '../../core/memorizer';
import { Miss, Progress, Review, Step, Verse } from '../../core/model';
import { BibleError } from '../../data/bible-source';
import { IndexedDbStore } from '../../data/indexeddb-store';
import { VerseStore } from '../../data/verse-store';

const now = new Date(2026, 11, 23, 12, 0);
const TEXT = 'Casa azul, porta verde, janela branca, telhado novo, jardim grande.';
const WORDS = TEXT.replace(/[,.]/g, '').split(' ');
const source = {
  translationId: 't1',
  passageId: 'p',
  fumsToken: 'aviso',
  checkedAt: now.toISOString(),
};

const misses = (...indexes: number[]): Miss[] =>
  indexes.map((index) => ({ index, word: WORDS[index], kind: 'wrong', typed: 'xz' }));

describe('tela de um versículo', () => {
  let store: IndexedDbStore;
  let bible: FakeBible;
  let element: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    store = new IndexedDbStore(`decor-versiculo-${crypto.randomUUID()}`);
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
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function save(verse: Partial<Verse> = {}, progress: Partial<Progress> = {}) {
    const createdAt = now.toISOString();
    await store.saveEntries([
      {
        verse: {
          id: 'v',
          reference: 'Salmos 119:11',
          translation: 'BT',
          text: TEXT,
          createdAt,
          updatedAt: createdAt,
          deletedAt: null,
          ...verse,
        },
        progress: { ...newProgress('v', now), ...progress },
      },
    ]);
  }

  /** Uma tentativa de 10 palavras por item, um minuto depois da outra. */
  async function attempts(...items: [step: Step, misses: Miss[], seconds?: number][]) {
    const { progress } = (await store.getEntry('v'))!;
    for (const [i, [step, missed, seconds = 9]] of items.entries()) {
      const review: Review = {
        id: `r${i}`,
        verseId: 'v',
        step,
        answer: 'effort',
        at: new Date(now.getTime() + i * 60_000).toISOString(),
        attempt: { words: 10, misses: missed, slips: 0, seconds },
      };
      await store.recordReview(progress, review);
    }
  }

  type Given = [book: string, chapter: number, verse: number];
  const RIGHT: Given = ['PSA', 119, 11];
  const NEAR: Given = ['PSA', 119, 105];
  const DONT_KNOW: Given = ['', 0, 0];

  /** Uma resposta de "Onde está?" por item, um minuto depois da outra. */
  async function places(...items: Given[]) {
    const { progress } = (await store.getEntry('v'))!;
    for (const [i, [book, chapter, verse]] of items.entries()) {
      await store.recordReview(progress, {
        id: `p${i}`,
        verseId: 'v',
        step: 3,
        answer: 'effort',
        at: new Date(now.getTime() + i * 60_000).toISOString(),
        place: { book, chapter, verse, seconds: 5, learning: false },
      });
    }
  }

  async function open(id = 'v'): Promise<void> {
    const harness = await RouterTestingHarness.create(`/versiculos/${id}`);
    element = harness.routeNativeElement!;
  }

  const text = () => element.textContent!.replace(/\s+/g, ' ');
  const shows = (expected: string) => vi.waitFor(() => expect(text()).toContain(expected));
  const url = () => TestBed.inject(Router).url;
  const ticks = () => element.querySelectorAll('app-accuracy-ticks .on');
  const highlighted = () =>
    [...element.querySelectorAll('app-verse-text .missed .core')].map((word) => word.textContent);

  it('tem a referência no título, a tradução, o passo, a próxima revisão e o texto', async () => {
    await save({}, { step: 3, dueOn: '2027-01-02' });
    await open();

    await shows('BT · De cor · próxima revisão em 10 dias');
    expect(element.querySelector('h1')!.textContent).toBe('Salmos 119:11');
    expect(element.querySelector('app-verse-text')!.textContent!.trim()).toBe(TEXT);
    expect(element.querySelector('app-verse-text .later')).toBeNull();
  });

  it('um versículo novo ou vencido é para hoje; sem tradução, ela não aparece', async () => {
    await save({ translation: '' });
    await open();

    await shows('Escrever · próxima revisão hoje');
    expect(text()).not.toContain('· Escrever');
  });

  it('recalcula a próxima revisão ao voltar no dia seguinte', async () => {
    await save({}, { step: 3, dueOn: '2026-12-24' });
    await open();
    await shows('próxima revisão amanhã');

    vi.setSystemTime(new Date(2026, 11, 24, 12, 0));
    document.dispatchEvent(new Event('visibilitychange'));

    await shows('próxima revisão hoje');
  });

  it('sem nenhuma tentativa diz quando a evolução aparece', async () => {
    await save();
    await open();

    await shows('Sua evolução aparece depois da primeira revisão.');
    expect(ticks()).toHaveLength(0);
    expect(text()).not.toContain('tentativa');
    expect(text()).not.toContain('Mais difíceis');
  });

  it('só com Escrever ainda não há evolução, mas conta tentativas e erros', async () => {
    await save();
    await attempts([1, misses(0)]);
    await open();

    await shows('Sua evolução aparece depois da primeira revisão.');
    expect(ticks()).toHaveLength(0);
    expect(text()).toContain('1 tentativa · a última levou 9 s');
    expect(text()).toContain('Mais difíceis: Casa (1)');
  });

  it('com uma tentativa mostra a precisão dela', async () => {
    await save();
    await attempts([2, misses(0, 1, 2, 3)]);
    await open();

    await shows('Primeira tentativa: 60%');
    expect(ticks()).toHaveLength(1);
  });

  it.each<[Step, string]>([
    [2, 'Primeira vez em Completar: 60%'],
    [3, 'Primeira vez em De cor: 60%'],
  ])('depois de Escrever, a do passo %s não é a primeira tentativa', async (step, expected) => {
    await save();
    await attempts([1, []], [step, misses(0, 1, 2, 3)]);
    await open();

    await shows(expected);
    expect(text()).toContain('2 tentativas');
    expect(text()).not.toContain('Primeira tentativa');
  });

  it('com Completar também no gráfico, diz que compara só as de De cor', async () => {
    await save();
    await attempts([2, misses(0, 1, 2, 3, 4)], [3, misses(0, 1, 2)], [3, misses(0)], [2, []]);
    await open();

    await shows('De cor: começou em 70%, agora 90%');
    expect(ticks()).toHaveLength(4);
  });

  it('a primeira de De cor depois das de Completar diz o que está medindo', async () => {
    await save();
    await attempts([2, misses(0)], [2, []], [3, misses(0, 1, 2, 3)]);
    await open();

    await shows('Primeira vez em De cor: 60%');
    expect(ticks()).toHaveLength(3);
  });

  it('compara a primeira com a mais recente, melhorando ou não', async () => {
    await save();
    await attempts([3, misses(0, 1, 2, 3)], [3, []], [3, misses(5)]);
    await open();
    await shows('Começou em 60%, agora 90%');
    expect(text()).not.toContain('De cor: começou');
    expect(ticks()).toHaveLength(3);
    expect(element.querySelector('app-accuracy-ticks svg')!.getAttribute('aria-label')).toContain(
      'a última com 90%',
    );
  });

  it('quando caiu, diz só os números', async () => {
    await save();
    await attempts([3, misses(0)], [3, misses(0, 1, 2, 3)]);
    await open();
    await shows('Começou em 90%, agora 60%');
  });

  it('mostra só as 30 mais recentes, mas conta todas', async () => {
    await save();
    await attempts(...Array.from({ length: 32 }, (): [Step, Miss[], number] => [3, [], 80]));
    await open();

    await shows('32 tentativas · a última levou 1 min 20 s');
    expect(ticks()).toHaveLength(30);
  });

  it.each([
    [42, '42 s'],
    [60, '1 min'],
    [125, '2 min 5 s'],
  ])('%s segundos aparecem como %s', async (seconds, expected) => {
    await save();
    await attempts([2, [], seconds]);
    await open();
    await vi.waitFor(() =>
      expect(element.querySelector('.attempts')!.textContent).toBe(
        `1 tentativa · a última levou ${expected}`,
      ),
    );
  });

  it('destaca no texto e lista as 5 palavras mais erradas', async () => {
    await save();
    await attempts([2, misses(0, 1, 2, 3, 4, 5)], [2, misses(3, 5)], [3, misses(3)]);
    await open();

    await shows('Mais difíceis: verde (3), branca (2), Casa (1), azul (1), porta (1)');
    expect(text()).not.toContain('janela (1)');
    expect(highlighted()).toEqual(['Casa', 'azul', 'porta', 'verde', 'branca']);
  });

  it('sem erros não há palavras difíceis', async () => {
    await save();
    await attempts([3, []]);
    await open();

    await shows('Primeira tentativa: 100%');
    expect(text()).not.toContain('Mais difíceis');
    expect(highlighted()).toEqual([]);
  });

  describe('referência', () => {
    const BY_HEART: Partial<Progress> = {
      step: 3,
      dueOn: '2027-01-02',
      place: { dueOn: '2026-12-31', memory: null },
    };
    const part = () => element.querySelector('.place');
    const partText = () => part()!.textContent!.replace(/\s+/g, ' ').trim();
    const marks = () =>
      [...element.querySelectorAll('.marks span')].map((mark) => mark.className || 'off');
    const label = () => element.querySelector('.marks')!.getAttribute('aria-label');

    it('mostra os acertos, uma marca por resposta, a próxima data e as confusões', async () => {
      await save({}, BY_HEART);
      await places(DONT_KNOW, NEAR, RIGHT, NEAR, RIGHT);
      await open();

      await shows('Referência: 2 de 5 certas');
      expect(marks()).toEqual(['off', 'part', 'full', 'part', 'full']);
      expect(partText()).toContain('Próxima revisão em 8 dias');
      expect(partText()).toContain('Confundiu com: Salmos 119:105 (2)');
      expect(label()).toBe(
        '5 respostas: 2 certas, 2 só com livro e capítulo, 1 errada; a última, certa',
      );
    });

    it('fica depois das palavras difíceis e antes dos créditos', async () => {
      await save({ source }, BY_HEART);
      await attempts([3, misses(0)]);
      await open();

      await vi.waitFor(() => expect(element.querySelector('app-credits')).not.toBeNull());
      expect(part()!.previousElementSibling!.className).toContain('hard');
      expect(part()!.nextElementSibling!.tagName).toBe('APP-CREDITS');
    });

    it('com uma resposta certa usa o singular e não fala em confusão', async () => {
      await save({}, BY_HEART);
      await places(RIGHT);
      await open();

      await shows('Referência: 1 de 1 certa');
      expect(partText()).not.toContain('certas');
      expect(partText()).not.toContain('Confundiu');
      expect(label()).toBe('1 resposta: 1 certa');
    });

    it('"Não lembro" não é uma confusão', async () => {
      await save({}, BY_HEART);
      await places(DONT_KNOW, DONT_KNOW);
      await open();

      await shows('Referência: 0 de 2 certas');
      expect(partText()).not.toContain('Confundiu');
      expect(label()).toBe('2 respostas: 2 erradas; a última, errada');
    });

    it('lista no máximo 3 confusões', async () => {
      await save({}, BY_HEART);
      await places(['JHN', 3, 16], ['JOB', 1, 21], ['GEN', 1, 1], ['PRO', 3, 5], ['PRO', 3, 5]);
      await open();

      await shows('Confundiu com: Provérbios 3:5 (2), João 3:16 (1), Jó 1:21 (1)');
      expect(partText()).not.toContain('Gênesis');
    });

    it('mostra só as 30 marcas mais recentes, mas conta todas', async () => {
      await save({}, BY_HEART);
      await places(DONT_KNOW, ...Array.from({ length: 31 }, () => RIGHT));
      await open();

      await shows('Referência: 31 de 32 certas');
      expect(marks()).toEqual(Array(30).fill('full'));
      expect(label()).toBe('Últimas 30 respostas: 30 certas; a última, certa');
    });

    it('antes de recitar, diz quando a referência entra, sem data', async () => {
      await save();
      await open();

      await vi.waitFor(() =>
        expect(partText()).toBe('A referência entra na revisão depois que você recitar o texto.'),
      );
      expect(element.querySelector('.marks')).toBeNull();
    });

    it('já recitado e ainda sem respostas, diz que não foi perguntada e quando será', async () => {
      await save({}, BY_HEART);
      await open();

      await vi.waitFor(() =>
        expect(partText()).toMatch(
          /^A referência ainda não foi perguntada\. ?Próxima revisão em 8 dias$/,
        ),
      );
    });

    it('um versículo antigo em De cor, sem data guardada, usa o dia seguinte à última resposta', async () => {
      await save({}, { step: 3, dueOn: '2027-01-02' });
      await open();

      await shows('A referência ainda não foi perguntada.');
      expect(partText()).toContain('Próxima revisão amanhã');
    });

    it.each(['2026-12-20', '2026-12-23'])('com a data em %s é para breve', async (dueOn) => {
      await save({}, { ...BY_HEART, place: { dueOn, memory: null } });
      await open();

      await vi.waitFor(() => expect(partText()).toContain('Próxima revisão em breve'));
    });

    it.each<[string, Partial<Progress>]>([
      ['voltou a Completar', { step: 2, dueOn: '2026-12-23' }],
      ['voltou a Escrever', { step: 1, dueOn: '2026-12-23' }],
    ])('sem data quando o texto %s: a referência está parada', async (_, progress) => {
      await save({}, { ...BY_HEART, ...progress });
      await places(RIGHT, RIGHT);
      await open();

      await shows('Referência: 2 de 2 certas');
      expect(partText()).not.toContain('Próxima revisão');
    });

    it('não aparece se o app não entende a referência', async () => {
      await save({ reference: 'Ref 1' }, BY_HEART);
      await open();

      await shows('Casa azul');
      expect(part()).toBeNull();
    });
  });

  it('avisa a exibição uma vez e mostra os créditos da tradução', async () => {
    const viewed = vi.spyOn(bible, 'viewed');
    await save({ source });
    await open();

    await shows('Bíblia de Teste. Créditos da BT');
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(viewed.mock.calls).toEqual([[source]]);
    expect(element.querySelector('app-credits a')!.getAttribute('href')).toBe('https://api.bible');
  });

  it('sem internet os créditos são o nome guardado', async () => {
    vi.spyOn(bible, 'translations').mockRejectedValue(new BibleError('offline'));
    await save({ source });
    await open();

    await vi.waitFor(() => expect(element.querySelector('app-credits p')!.textContent).toBe('BT'));
  });

  it('um texto colado não tem créditos nem consulta as traduções', async () => {
    const translations = vi.spyOn(bible, 'translations');
    await save();
    await open();

    await shows('Casa azul');
    expect(element.querySelector('app-credits')).toBeNull();
    expect(translations).not.toHaveBeenCalled();
  });

  it('Voltar leva a Meus versículos', async () => {
    await save();
    await open();
    await shows('Casa azul');

    element.querySelector<HTMLButtonElement>('[aria-label="Voltar"]')!.click();

    await vi.waitFor(() => expect(url()).toBe('/versiculos'));
  });

  it.each([
    ['apagado', 'v'],
    ['inexistente', 'nada'],
  ])('um versículo %s volta para a lista', async (_, id) => {
    await save({ deletedAt: now.toISOString() });
    await open(id);

    await vi.waitFor(() => expect(url()).toBe('/versiculos'));
  });

  it('avisa quando não consegue carregar e tenta de novo', async () => {
    const viewed = vi.spyOn(bible, 'viewed');
    vi.spyOn(store, 'listReviews').mockRejectedValueOnce(new Error('banco fechado'));
    await save({ source });
    await open();
    await shows('Não consegui carregar. Tente de novo.');
    expect(viewed).not.toHaveBeenCalled();

    element.querySelector<HTMLButtonElement>('footer .primary')!.click();

    await shows('Casa azul');
    expect(text()).not.toContain('Não consegui carregar');
    expect(viewed).toHaveBeenCalledTimes(1);
  });

  it('ao sair antes de carregar, não avisa exibição nem muda de tela', async () => {
    const viewed = vi.spyOn(bible, 'viewed');
    let finish!: (reviews: Review[]) => void;
    const reviews = new Promise<Review[]>((resolve) => (finish = resolve));
    vi.spyOn(store, 'listReviews').mockReturnValue(reviews);
    await save({ source });
    await open();
    await TestBed.inject(Router).navigateByUrl('/conexao');

    finish([]);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(viewed).not.toHaveBeenCalled();
    expect(url()).toBe('/conexao');
  });
});
