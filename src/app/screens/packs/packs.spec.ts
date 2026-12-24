import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FakeBible, FakeKeys, provideFakeBible } from '../../../testing/fake-bible';
import { routes } from '../../app.routes';
import { PACKS } from '../../core/packs';
import { BibleError } from '../../data/bible-source';
import { IndexedDbStore } from '../../data/indexeddb-store';
import { VerseStore } from '../../data/verse-store';

describe('tela Pacotes', () => {
  let store: IndexedDbStore;
  let bible: FakeBible;
  let keys: FakeKeys;
  let element: HTMLElement;

  beforeEach(() => {
    store = new IndexedDbStore(`decor-pacotes-${crypto.randomUUID()}`);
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

  async function open(): Promise<void> {
    const harness = await RouterTestingHarness.create('/pacotes');
    element = harness.routeNativeElement!;
  }

  const text = () => element.textContent!.replace(/\s+/g, ' ');
  const shows = (expected: string) => vi.waitFor(() => expect(text()).toContain(expected));
  const link = (label: string) =>
    [...element.querySelectorAll('a')].find((item) => item.textContent!.trim() === label);

  it('lista os seis temas com a quantidade e abre cada um', async () => {
    await open();

    const rows = [...element.querySelectorAll<HTMLAnchorElement>('li a')];
    expect(rows).toHaveLength(6);
    rows.forEach((row, i) => {
      expect(row.textContent).toContain(PACKS[i].title);
      expect(row.textContent).toContain(`${PACKS[i].references.length} versículos`);
    });
    rows[2].click();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/pacotes/fe'));
  });

  it('tem o atalho para escolher outro versículo', async () => {
    await open();

    link('Adicionar outro versículo')!.click();

    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/adicionar'));
  });

  it('troca a tradução, que fica guardada, e os créditos com ela', async () => {
    await open();
    await shows('Créditos da BT');
    const select = element.querySelector('select')!;
    expect(select.value).toBe('t1');

    select.value = 't2';
    select.dispatchEvent(new Event('change'));

    await shows('Créditos da OT');
    await vi.waitFor(async () => expect((await store.loadSettings()).translationId).toBe('t2'));
  });

  it('no fim tem o link da API.Bible e a Conexão, que volta para cá', async () => {
    await open();

    expect(link('Textos por API.Bible')!.getAttribute('href')).toBe('https://api.bible');
    expect(link('Conexão')!.getAttribute('href')).toBe('/conexao?voltar=pacotes');
  });

  it('sem chave mostra os temas e oferece conectar', async () => {
    keys.key = null;
    await open();

    await shows('Conectar à API.Bible');
    expect(element.querySelectorAll('li')).toHaveLength(6);
    expect(element.querySelector('select')).toBeNull();
  });

  it('sem conseguir as traduções avisa e tenta de novo', async () => {
    vi.spyOn(bible, 'translations').mockRejectedValueOnce(new BibleError('offline'));
    await open();
    await shows('Sem internet');

    [...element.querySelectorAll('button')]
      .find((item) => item.textContent!.includes('Tentar de novo'))!
      .click();

    await vi.waitFor(() => expect(element.querySelector('select')).not.toBeNull());
  });
});
