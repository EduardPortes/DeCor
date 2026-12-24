import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FakeBible, provideFakeBible } from '../../../testing/fake-bible';
import { routes } from '../../app.routes';
import { newProgress } from '../../core/memorizer';
import { Entry, Progress } from '../../core/model';
import { BibleError } from '../../data/bible-source';
import { IndexedDbStore } from '../../data/indexeddb-store';
import { VerseStore } from '../../data/verse-store';

const now = new Date(2026, 11, 23, 12, 0);

function entry(second: number, progress: Partial<Progress> = {}, translationId?: string): Entry {
  const createdAt = new Date(2026, 11, 1, 12, 0, second).toISOString();
  const id = crypto.randomUUID();
  return {
    verse: {
      id,
      reference: `Ref ${second}`,
      translation: 'BT',
      text: 'texto de teste',
      ...(translationId && {
        source: { translationId, passageId: 'p', fumsToken: 'f', checkedAt: createdAt },
      }),
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    },
    progress: { ...newProgress(id, now), ...progress },
  };
}

describe('tela Meus versículos', () => {
  let store: IndexedDbStore;
  let bible: FakeBible;
  let element: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    store = new IndexedDbStore(`decor-versiculos-${crypto.randomUUID()}`);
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

  async function open(...entries: Entry[]): Promise<void> {
    if (entries.length) await store.saveEntries(entries);
    const harness = await RouterTestingHarness.create('/versiculos');
    element = harness.routeNativeElement!;
  }

  const text = () => element.textContent!.replace(/\s+/g, ' ');
  const shows = (expected: string) => vi.waitFor(() => expect(text()).toContain(expected));
  const links = () =>
    [...element.querySelectorAll('a')].map((item) => [
      item.textContent!.trim(),
      item.getAttribute('href'),
    ]);

  it('mostra referência, tradução, passo e a próxima revisão, na ordem de criação', async () => {
    await open(
      entry(6, { step: 3, dueOn: '2027-01-02' }),
      entry(1),
      entry(2, { step: 2 }),
      entry(3, { step: 3, dueOn: '2026-12-20' }),
      entry(4, { step: 2, dueOn: '2026-12-23' }),
      entry(5, { step: 3, dueOn: '2026-12-24' }),
    );

    await shows('Ref 1');
    const rows = [...element.querySelectorAll('li')].map((row) => [
      row.querySelector('strong')!.textContent,
      row.querySelector('.muted')!.textContent,
      row.querySelector('.next')!.textContent,
      row.querySelectorAll('.ticks .lit').length,
    ]);
    expect(element.querySelectorAll('li:first-child .ticks i')).toHaveLength(3);
    expect(rows).toEqual([
      ['Ref 1', 'BT · Escrever', 'novo', 1],
      ['Ref 2', 'BT · Completar', 'hoje', 2],
      ['Ref 3', 'BT · De cor', 'hoje', 3],
      ['Ref 4', 'BT · Completar', 'hoje', 2],
      ['Ref 5', 'BT · De cor', 'amanhã', 3],
      ['Ref 6', 'BT · De cor', 'em 10 dias', 3],
    ]);
  });

  it('cada versículo é um link para a sua evolução, com um nome completo', async () => {
    const [fresh, due] = [entry(1), entry(2, { step: 3, dueOn: '2027-01-02' })];
    await open(fresh, due);
    await shows('Ref 2');

    const rows = [...element.querySelectorAll('li > a')];
    expect(rows.map((row) => row.getAttribute('href'))).toEqual([
      `/versiculos/${fresh.verse.id}`,
      `/versiculos/${due.verse.id}`,
    ]);
    expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([
      'Ref 1, BT · Escrever, novo',
      'Ref 2, BT · De cor, próxima revisão em 10 dias',
    ]);
  });

  it('no fim mostra os créditos das traduções em uso, a API.Bible e a Conexão', async () => {
    await open(entry(1, {}, 't2'), entry(2, {}, 't2'), entry(3));

    await shows('Créditos da OT');
    expect(text().split('Créditos da OT')).toHaveLength(2);
    expect(text()).not.toContain('Créditos da BT');
    expect(links()).toContainEqual(['Textos por API.Bible', 'https://api.bible']);
    expect(links()).toContainEqual(['Conexão', '/conexao?voltar=versiculos']);
  });

  it('sem internet a lista aparece, com o nome da tradução nos créditos', async () => {
    vi.spyOn(bible, 'translations').mockRejectedValue(new BibleError('offline'));
    await open(entry(1, {}, 't1'));

    await shows('Ref 1');
    expect(element.querySelector('app-credits p')!.textContent).toBe('BT');
  });

  it('só com textos colados não consulta as traduções', async () => {
    const translations = vi.spyOn(bible, 'translations');
    await open(entry(1));

    await shows('Ref 1');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(translations).not.toHaveBeenCalled();
  });

  it('vazia tem uma frase e o caminho para Pacotes', async () => {
    await open();

    await shows('Você ainda não tem versículos para memorizar.');
    expect(links()).toContainEqual(['Escolha o que memorizar', '/pacotes']);
  });

  it('tem as abas, com esta ativa', async () => {
    await open();

    expect(element.querySelector('nav [aria-current="page"]')!.textContent).toBe('Meus versículos');
  });

  it('recalcula ao voltar no dia seguinte', async () => {
    await open(entry(1, { step: 3, dueOn: '2026-12-24' }));
    await shows('amanhã');

    vi.setSystemTime(new Date(2026, 11, 24, 12, 0));
    document.dispatchEvent(new Event('visibilitychange'));

    await shows('hoje');
  });

  it('avisa quando não consegue carregar e tenta de novo', async () => {
    vi.spyOn(store, 'listEntries').mockRejectedValueOnce(new Error('banco fechado'));
    await open(entry(1));
    await shows('Não consegui carregar. Tente de novo.');

    [...element.querySelectorAll('button')]
      .find((item) => item.textContent!.includes('Tentar de novo'))!
      .click();

    await shows('Ref 1');
  });
});
