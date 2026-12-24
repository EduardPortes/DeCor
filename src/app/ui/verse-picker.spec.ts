import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FakeBible, provideFakeBible } from '../../testing/fake-bible';
import { Reference } from '../core/reference';
import { BibleError } from '../data/bible-source';
import { VersePicker } from './verse-picker';

describe('VersePicker', () => {
  const bible = new FakeBible();
  let fixture: ComponentFixture<VersePicker>;
  let element: HTMLElement;
  let clock: number;
  let frozen: boolean; // performance.now() parado, para o toque duplo
  let books: ReturnType<typeof vi.fn<() => ReturnType<FakeBible['books']>>>;
  let verses: ReturnType<typeof vi.fn<(book: string, chapter: number) => Promise<number[]>>>;
  let picked: Reference[];
  let closed: number;

  beforeEach(() => {
    clock = 1000;
    frozen = false;
    vi.spyOn(performance, 'now').mockImplementation(() => (frozen ? clock : (clock += 1000)));
    TestBed.configureTestingModule({ providers: [provideFakeBible(bible)] });
    books = vi.fn(() => bible.books('t1'));
    verses = vi.fn((book: string, chapter: number) => bible.verses('t1', book, chapter));
    picked = [];
    closed = 0;
  });

  afterEach(() => vi.restoreAllMocks());

  async function open(current: Reference | null = null): Promise<void> {
    fixture = TestBed.createComponent(VersePicker);
    fixture.componentRef.setInput('books', books);
    fixture.componentRef.setInput('verses', verses);
    fixture.componentRef.setInput('current', current);
    fixture.componentInstance.picked.subscribe((reference) => picked.push(reference));
    fixture.componentInstance.closed.subscribe(() => closed++);
    element = fixture.nativeElement;
    document.body.append(element);
    await fixture.whenStable();
  }

  const title = () => element.querySelector('h1')!.textContent!.trim();
  const all = (selector: string) => [...element.querySelectorAll<HTMLElement>(selector)];
  const names = (selector: string) => all(selector).map((item) => item.textContent!.trim());
  const button = (name: string) =>
    all('button').find(
      (item) =>
        (item.getAttribute('aria-label') ?? item.textContent!.replace(/\s+/g, ' ').trim()) === name,
    );
  const press = async (name: string) => {
    expect(button(name), name).toBeDefined();
    button(name)!.click();
    await fixture.whenStable();
  };
  const search = async (query: string) => {
    const input = element.querySelector('input')!;
    input.value = query;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const pressed = () => names('[aria-pressed="true"]').map(Number);

  it('mostra os 66 livros nos dois testamentos', async () => {
    await open();

    expect(title()).toBe('Livro');
    expect(names('h2')).toEqual(['Antigo Testamento', 'Novo Testamento']);
    const [old, recent] = all('section').map((section) => section.querySelectorAll('button'));
    expect([old.length, recent.length]).toEqual([39, 27]);
    expect(recent[0].textContent!.trim()).toBe('Mateus');
  });

  it('busca sem acentos e por abreviação', async () => {
    await open();

    await search('genesis');
    expect(names('.book')).toEqual(['Gênesis']);
    await search('sl');
    expect(names('.book')[0]).toBe('Salmos');
    await search('1co');
    expect(names('.book')).toEqual(['1 Coríntios']);
    await search('xyz');
    expect(element.textContent).toContain('Nenhum livro encontrado.');
    await search('');
    expect(names('.book')).toHaveLength(66);
  });

  it('livro, capítulo e versículo, com as quantidades reais e o caminho no título', async () => {
    await open();

    await press('João');
    expect(title()).toBe('João');
    expect(names('.grid button')).toHaveLength(21);
    await press('Capítulo 3');
    expect(title()).toBe('João 3');
    expect(verses).toHaveBeenCalledWith('JHN', 3);
    expect(names('.grid button')).toHaveLength(36);
    expect(all('.primary')).toHaveLength(0);

    await press('Versículo 16');
    await press('Usar João 3:16');
    expect(picked).toEqual([{ book: 'JHN', chapter: 3, from: 16, to: 16 }]);
  });

  it('só mostra os versículos que a tradução tem', async () => {
    verses.mockResolvedValue([1, 2, 4]);
    await open();
    await press('João');
    await press('Capítulo 3');

    expect(names('.grid button')).toEqual(['1', '2', '4']);
  });

  it.each([
    [16, 18],
    [18, 16],
  ])('tocar em %i e %i seleciona o trecho; tocar de novo recomeça', async (one, other) => {
    await open();
    await press('João');
    await press('Capítulo 3');

    await press(`Versículo ${one}`);
    expect(pressed()).toEqual([one]);
    await press(`Versículo ${other}`);
    expect(pressed()).toEqual([16, 17, 18]);
    expect(button('Usar João 3:16-18')).toBeDefined();

    await press('Versículo 5');
    expect(pressed()).toEqual([5]);
    await press('Usar João 3:5');
    expect(picked).toEqual([{ book: 'JHN', chapter: 3, from: 5, to: 5 }]);
  });

  it('livro de um capítulo só vai direto aos versículos, e voltar vai aos livros', async () => {
    await open();

    await press('Judas');
    expect(button('Versículo 1')).toBeDefined();
    await press('Voltar');
    expect(title()).toBe('Livro');
  });

  it('voltar desfaz um passo por vez, com o foco no que tinha sido escolhido', async () => {
    await open();
    await press('João');
    expect(document.activeElement).toBe(element.querySelector('h1'));
    await press('Capítulo 3');

    await press('Voltar');
    expect(title()).toBe('João');
    expect(document.activeElement).toBe(button('Capítulo 3'));
    await press('Voltar');
    expect(title()).toBe('Livro');
    expect(document.activeElement).toBe(button('João'));
    expect(closed).toBe(0);

    await press('Fechar');
    expect(closed).toBe(1);
  });

  it('o segundo toque de um toque duplo não vale no passo que acabou de aparecer', async () => {
    frozen = true;
    await open();
    await press('João');
    expect(title()).toBe('Livro');

    clock += 400;
    await press('João');
    await press('Capítulo 3');
    expect(title()).toBe('João');

    clock += 400;
    await press('Voltar');
    await press('Fechar');
    expect(title()).toBe('Livro');
    expect(closed).toBe(0);

    clock += 400;
    await press('Fechar');
    expect(closed).toBe(1);
  });

  it('reaberto em uma escolha, não a confirma com o segundo toque de "Trocar"', async () => {
    frozen = true;
    await open({ book: 'JHN', chapter: 3, from: 16, to: 16 });

    await press('Usar João 3:16');
    expect(picked).toEqual([]);

    clock += 400;
    await press('Usar João 3:16');
    expect(picked).toHaveLength(1);
  });

  it('falha ao carregar os livros avisa e tenta de novo', async () => {
    books.mockRejectedValueOnce(new BibleError('failed'));
    await open();

    expect(element.querySelector('[role="alert"]')!.textContent!.trim()).toBe(
      'Não consegui carregar. Tente de novo.',
    );
    await press('Tentar de novo');
    expect(names('.book')).toHaveLength(66);
  });

  it('falha ao carregar os versículos diz o motivo e tenta o mesmo capítulo', async () => {
    verses.mockRejectedValueOnce(new BibleError('offline'));
    await open();
    await press('João');
    await press('Capítulo 3');

    expect(element.textContent).toContain('Não consegui carregar. Tente de novo.');
    expect(element.textContent).toContain('Sem internet');
    await press('Tentar de novo');
    expect(title()).toBe('João 3');
    expect(names('.grid button')).toHaveLength(36);
  });

  it('versículos atrasados de outro capítulo são descartados', async () => {
    let finish!: (found: number[]) => void;
    verses.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await open();
    await press('João');
    await press('Capítulo 2');
    await press('Voltar');
    await press('Capítulo 3');

    finish([1]);
    await fixture.whenStable();

    expect(title()).toBe('João 3');
    expect(names('.grid button')).toHaveLength(36);
  });

  it('com uma escolha anterior reabre nela', async () => {
    await open({ book: 'JHN', chapter: 3, from: 16, to: 18 });

    expect(title()).toBe('João 3');
    expect(pressed()).toEqual([16, 17, 18]);
    expect(button('Usar João 3:16-18')).toBeDefined();
  });
});
