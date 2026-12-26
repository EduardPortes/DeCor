import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Place, PlaceForm, PlacePart } from './place-form';

describe('PlaceForm', () => {
  let fixture: ComponentFixture<PlaceForm>;
  let element: HTMLElement;
  let given: Place[];
  let skipped: number;

  beforeEach(async () => {
    fixture = TestBed.createComponent(PlaceForm);
    element = fixture.nativeElement;
    document.body.append(element);
    given = [];
    skipped = 0;
    fixture.componentInstance.given.subscribe((place) => given.push(place));
    fixture.componentInstance.skipped.subscribe(() => skipped++);
    await fixture.whenStable();
  });

  afterEach(() => element.remove());

  const field = (part: PlacePart) =>
    element.querySelector<HTMLInputElement>(`[data-part="${part}"]`)!;
  const suggestions = () =>
    [...element.querySelectorAll('.suggestions button')].map((item) => item.textContent!.trim());
  const button = (name: string) =>
    [...element.querySelectorAll('button')].find((item) => item.textContent!.trim() === name)!;
  const write = async (part: PlacePart, value: string) => {
    if (document.activeElement !== field(part)) field(part).focus();
    field(part).value = value;
    field(part).dispatchEvent(new InputEvent('input'));
    await fixture.whenStable();
  };
  const pressReturn = async (part: PlacePart, init: KeyboardEventInit = {}) => {
    field(part).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ...init }));
    await fixture.whenStable();
  };

  it('tem três campos com nome, sem ajuda do teclado', () => {
    const labels = [...element.querySelectorAll('input')].map((input) =>
      input.labels![0].textContent!.trim(),
    );
    expect(labels).toEqual(['Livro', 'Capítulo', 'Versículo']);
    for (const input of element.querySelectorAll('input')) {
      expect(input.getAttribute('autocomplete')).toBe('off');
      expect(input.getAttribute('autocorrect')).toBe('off');
      expect(input.getAttribute('autocapitalize')).toBe('off');
      expect(input.getAttribute('spellcheck')).toBe('false');
    }
    for (const part of ['chapter', 'verse'] as const) {
      expect(field(part).inputMode).toBe('numeric');
      expect(field(part).pattern).toBe('[0-9]*');
    }
  });

  it.each([
    ['', []],
    ['s', []],
    ['1', []],
    ['1c', []],
    ['sl', ['Salmos']],
    ['salmos', ['Salmos']],
    ['1co', ['1 Coríntios']],
    ['genesis', ['Gênesis']],
    ['jo', ['João', 'Jó', 'Josué']], // primeiro o que o retorno escolhe
    ['jó', ['Jó', 'João', 'Josué']],
    ['1 co.', ['1 Coríntios']],
    ['sl.', ['Salmos']],
    ['zz', []],
  ])('com "%s" sugere %j', async (text, expected) => {
    await write('book', text);
    expect(suggestions()).toEqual(expected);
  });

  it('avisa quando nenhum livro serve', async () => {
    const status = () => element.querySelector('[role="status"]')!.textContent;
    await write('book', 'zz');
    expect(status()).toBe('Não conheço esse livro.');
    await write('book', 'sl');
    expect(status()).toBe('');
  });

  it('escolher um livro leva ao Capítulo no próprio toque', async () => {
    await write('book', 'jo');
    button('Jó').click();
    expect(document.activeElement).toBe(field('chapter'));
    await fixture.whenStable();
    expect(field('book').value).toBe('Jó');
    expect(suggestions()).toEqual([]);
  });

  it('ao sair do Livro mostra o que entendeu; na dúvida, mantém as sugestões', async () => {
    await write('book', '1co');
    field('chapter').focus();
    await fixture.whenStable();
    expect(field('book').value).toBe('1 Coríntios');

    await write('book', 'fil');
    field('chapter').focus();
    await fixture.whenStable();
    expect(field('book').value).toBe('fil');
    expect(suggestions()).toEqual(['Filipenses', 'Filemom']);
  });

  it('aceita um ponto depois da abreviação', async () => {
    await write('book', '1 co. ');
    await pressReturn('book');
    expect(field('book').value).toBe('1 Coríntios');
    expect(document.activeElement).toBe(field('chapter'));
  });

  it('ignora por meio segundo o que ainda era do texto, sem perder o foco', async () => {
    let time = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => time);
    let bubbled = 0;
    element.addEventListener('input', () => bubbled++);
    fixture.componentInstance.focus();
    fixture.componentInstance.ignoreTyping();
    time += 499;
    await write('book', 'sl');
    expect(field('book').value).toBe('');
    expect(suggestions()).toEqual([]);
    expect(bubbled).toBe(0); // não começa a contar o tempo
    expect(document.activeElement).toBe(field('book'));

    time += 1;
    await write('book', 'sl');
    expect(field('book').value).toBe('sl');
    vi.restoreAllMocks();
  });

  it('ir para uma sugestão pela tecla Tab não a faz sumir', async () => {
    await write('book', 'jo');
    button('Jó').focus();
    await fixture.whenStable();
    expect(suggestions()).toContain('Jó');
  });

  it('Capítulo e Versículo só guardam até 3 algarismos', async () => {
    await write('verse', '1a2-');
    expect(field('verse').value).toBe('12');
    await write('verse', '12b');
    expect(field('verse').value).toBe('12');
    await write('verse', '1234');
    expect(field('verse').value).toBe('123');
  });

  it('o terceiro algarismo do Capítulo leva ao Versículo', async () => {
    await write('chapter', '11');
    expect(document.activeElement).toBe(field('chapter'));
    await write('chapter', '119');
    expect(document.activeElement).toBe(field('verse'));
    await write('verse', '105');
    expect(document.activeElement).toBe(field('verse'));
  });

  it('"Conferir" só funciona com as três partes', async () => {
    const check = button('Conferir') as HTMLButtonElement;
    expect(check.classList).toContain('primary');
    expect(check.disabled).toBe(true);
    await write('book', 'sl');
    await write('chapter', '119');
    expect(check.disabled).toBe(true);
    await write('verse', '0');
    expect(check.disabled).toBe(true);
    await write('verse', '11');
    expect(check.disabled).toBe(false);
    await write('book', 'fi'); // mais de um livro possível
    expect(check.disabled).toBe(true);
    await write('book', 'salm');

    check.click();
    expect(given).toEqual([{ book: 'PSA', chapter: 119, verse: 11 }]);
  });

  it('o retorno passa de parte em parte e confere no fim', async () => {
    await write('book', 'fi');
    await pressReturn('book');
    expect(document.activeElement).toBe(field('book')); // ainda não se sabe qual
    await write('book', 'fp');
    await pressReturn('book', { isComposing: true });
    expect(document.activeElement).toBe(field('book'));
    await pressReturn('book');
    expect(document.activeElement).toBe(field('chapter'));
    await pressReturn('chapter');
    expect(document.activeElement).toBe(field('chapter'));
    await write('verse', '13');
    await pressReturn('verse');
    expect(document.activeElement).toBe(field('chapter')); // o que falta
    await write('chapter', '4');
    await pressReturn('chapter');
    expect(document.activeElement).toBe(field('verse'));
    await pressReturn('verse', { repeat: true });
    expect(given).toEqual([]);
    await pressReturn('verse');
    expect(given).toEqual([{ book: 'PHP', chapter: 4, verse: 13 }]);
  });

  it('marca as partes erradas até elas mudarem', async () => {
    const invalid = () =>
      (['book', 'chapter', 'verse'] as const).filter((part) => field(part).ariaInvalid === 'true');
    await write('book', 'sl');
    await write('chapter', '3');
    await write('verse', '16');
    button('Conferir').click();
    fixture.componentRef.setInput('wrong', ['book', 'verse']);
    await fixture.whenStable();
    expect(invalid()).toEqual(['book', 'verse']);
    await write('verse', '17');
    expect(invalid()).toEqual(['book']);
  });

  it('"Não lembro" é translúcido e pode não existir', async () => {
    expect(button('Não lembro').classList).toContain('veiled');
    button('Não lembro').click();
    expect(skipped).toBe(1);
    fixture.componentRef.setInput('skippable', false);
    await fixture.whenStable();
    expect(button('Não lembro')).toBeUndefined();
  });
});
