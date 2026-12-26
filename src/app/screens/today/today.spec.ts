import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { newProgress } from '../../core/memorizer';
import { Entry, Progress } from '../../core/model';
import { IndexedDbStore } from '../../data/indexeddb-store';
import { VerseStore } from '../../data/verse-store';
import { provideFakeBible } from '../../../testing/fake-bible';
import { Today } from '../../use-cases/today';

const now = new Date(2026, 11, 23, 12, 0);

function entry(id: string, progress: Partial<Progress> = {}, second = 0): Entry {
  const createdAt = new Date(2026, 11, 1, 12, 0, second).toISOString();
  return {
    verse: {
      id,
      reference: id,
      translation: 'bl',
      text: 'texto de teste',
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    },
    progress: { ...newProgress(id, now), ...progress },
  };
}

describe('tela Hoje', () => {
  let store: IndexedDbStore;
  let element: HTMLElement;
  let harness: RouterTestingHarness;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    store = new IndexedDbStore(`decor-hoje-${crypto.randomUUID()}`);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideFakeBible(),
        { provide: VerseStore, useValue: store },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function open(): Promise<void> {
    harness = await RouterTestingHarness.create('/');
    element = harness.routeNativeElement!;
  }

  const text = () => element.textContent!;
  const shows = (expected: string) => vi.waitFor(() => expect(text()).toContain(expected));
  const button = (name: string) =>
    [...element.querySelectorAll('button')].find(
      (item) => (item.getAttribute('aria-label') ?? item.textContent!.trim()) === name,
    );
  const goesTo = async (name: string, url: string) => {
    button(name)!.click();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe(url));
  };
  const count = () => element.querySelector('.count')?.textContent?.trim();
  const becomeVisible = () => document.dispatchEvent(new Event('visibilitychange'));

  it('mostra quantos faltam, o próximo e o botão Começar', async () => {
    await store.saveEntries([entry('Salmos 1:1', {}, 1), entry('b', {}, 2), entry('c', {}, 3)]);
    await open();

    await shows('para revisar');
    expect(count()).toBe('3');
    expect(text()).toContain('Salmos 1:1');
    expect(text()).toContain('é o próximo');
    await goesTo('Começar', '/revisao');
  });

  it('não entrega a referência quando o próximo exercício é "Onde está?"', async () => {
    const updatedAt = new Date(2026, 11, 20, 12, 0).toISOString();
    await store.saveEntries([entry('Salmos 1:1', { step: 3, dueOn: '2027-01-10', updatedAt })]);
    await open();

    await shows('para revisar');
    expect(element.querySelector('.next')!.textContent).toBe('Onde está?');
    expect(text()).toContain('é o próximo');
    expect(element.outerHTML).not.toContain('Salmos');
  });

  it('sem nada a revisar mostra "Tudo em dia"', async () => {
    await store.saveEntries([entry('a', { step: 3, dueOn: '2026-12-24' })]);
    await open();

    await shows('Tudo em dia');
    expect(button('Começar')).toBeUndefined();
    await goesTo('Adicionar versículo', '/pacotes');
  });

  it('sem versículos convida a escolher o que memorizar', async () => {
    await open();

    await shows('Escolha o que memorizar');
    expect(text()).not.toContain('Tudo em dia');
    await goesTo('Escolha o que memorizar', '/pacotes');
  });

  it('tem as abas, com Hoje ativa', async () => {
    await open();

    const tabs = [...element.querySelectorAll('nav a')];
    expect(tabs.map((tab) => [tab.textContent, tab.getAttribute('aria-current')])).toEqual([
      ['Hoje', 'page'],
      ['Meus versículos', null],
    ]);
    expect(tabs[1].getAttribute('href')).toBe('/versiculos');
  });

  it('recalcula quando o app volta a ficar visível no dia seguinte', async () => {
    await store.saveEntries([entry('a', { step: 3, dueOn: '2026-12-24' })]);
    await open();
    await shows('Tudo em dia');

    vi.setSystemTime(new Date(2026, 11, 24, 12, 0));
    becomeVisible();

    await vi.waitFor(() => expect(count()).toBe('1'));
  });

  it('não recalcula ao ficar escondido nem depois de sair da tela', async () => {
    const read = vi.spyOn(store, 'listReviewsSince');
    await open();
    await shows('Escolha o que memorizar');
    read.mockClear();

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    becomeVisible();
    expect(read).not.toHaveBeenCalled();

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    await harness.navigateByUrl('/adicionar');
    becomeVisible();
    expect(read).not.toHaveBeenCalled();
  });

  const lit = () => element.querySelectorAll('app-tick-ring .lit').length;

  it('o anel mostra o quanto do dia já foi feito', async () => {
    await store.saveEntries([entry('a', {}, 1), entry('b', { step: 3, dueOn: '2026-12-24' }, 2)]);
    await store.recordReview(entry('b', { step: 3, dueOn: '2026-12-24' }).progress, {
      id: 'r1',
      verseId: 'b',
      step: 3,
      answer: 'byHeart',
      at: now.toISOString(),
    });
    await open();

    await shows('para revisar');
    expect(lit()).toBe(30);
  });

  it('em "Tudo em dia" o anel fica todo aceso, sem número', async () => {
    await store.saveEntries([entry('a', { step: 3, dueOn: '2026-12-24' })]);
    await open();

    await shows('Tudo em dia');
    expect(lit()).toBe(60);
    expect(count()).toBeUndefined();
  });

  it('sem versículos o anel fica apagado', async () => {
    await open();

    await shows('Escolha o que memorizar');
    expect(element.querySelectorAll('app-tick-ring line')).toHaveLength(60);
    expect(lit()).toBe(0);
  });

  it.each(['termina', 'falha'])(
    'uma carga antiga que %s depois não passa por cima da nova',
    async (outcome) => {
      await store.saveEntries([entry('a')]);
      let finish!: () => void;
      const older = new Promise<Awaited<ReturnType<Today['summary']>>>((resolve, reject) => {
        finish = () =>
          outcome === 'falha'
            ? reject(new Error('banco fechado'))
            : resolve({ remaining: 5, doneToday: 0, next: entry('antigo'), exercise: 'text' });
      });
      const summary = vi.spyOn(TestBed.inject(Today), 'summary').mockReturnValueOnce(older);
      await open();
      becomeVisible();
      await vi.waitFor(() => expect(count()).toBe('1'));
      expect(summary).toHaveBeenCalledTimes(2);

      finish();
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(count()).toBe('1');
      expect(text()).not.toContain('Não consegui carregar');
    },
  );

  it('avisa quando não consegue carregar e tenta de novo', async () => {
    vi.spyOn(store, 'listEntries').mockRejectedValueOnce(new Error('banco fechado'));
    await open();
    await shows('Não consegui carregar. Tente de novo.');

    button('Tentar de novo')!.click();

    await shows('Escolha o que memorizar');
    expect(text()).not.toContain('Não consegui carregar');
  });
});
