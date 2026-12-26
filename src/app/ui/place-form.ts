import { Component, computed, ElementRef, inject, input, output, signal } from '@angular/core';
import { Book, findBook, searchBooks } from '../core/books';
import { MAX_PLACE_DIGITS } from '../core/place';
import { Settle } from './settle';

export interface Place {
  book: string; // código USFM
  chapter: number;
  verse: number;
}
export type PlacePart = keyof Place;

const MAX_SUGGESTIONS = 3;
/** Com menos que isto as sugestões dariam a resposta. Toda abreviação já tem duas letras. */
const MIN_LETTERS = 2;

/**
 * Livro, capítulo e versículo, escritos sem opções prontas. Quem o usa deve deixar passar o
 * `mousedown` dos campos e segurar o dos botões, para o teclado continuar aberto.
 */
@Component({
  selector: 'app-place-form',
  template: `
    <div class="fields">
      <label class="field book" [class.wrong]="isWrong('book')">
        <span>Livro</span>
        <input
          data-part="book"
          type="text"
          autocomplete="off"
          autocorrect="off"
          autocapitalize="off"
          spellcheck="false"
          enterkeyhint="next"
          [value]="bookText()"
          [attr.aria-invalid]="isWrong('book') || null"
          (input)="typeBook($event)"
          (blur)="leaveBook($event)"
          (keydown.enter)="enter($event, 'book')"
        />
      </label>
      @for (part of numbers; track part.name) {
        <label class="field" [class.wrong]="isWrong(part.name)">
          <span>{{ part.label }}</span>
          <input
            [attr.data-part]="part.name"
            type="text"
            inputmode="numeric"
            pattern="[0-9]*"
            autocomplete="off"
            autocorrect="off"
            autocapitalize="off"
            spellcheck="false"
            [attr.enterkeyhint]="part.name === 'verse' ? 'done' : 'next'"
            [value]="part.text()"
            [attr.aria-invalid]="isWrong(part.name) || null"
            (input)="typeNumber($event, part.name)"
            (keydown.enter)="enter($event, part.name)"
          />
        </label>
      }
    </div>

    <!-- Sempre com o mesmo lugar, para nada pular quando as sugestões aparecem. -->
    <div class="help">
      <p class="muted" role="status">{{ unknownBook() ? 'Não conheço esse livro.' : '' }}</p>
      @if (suggestions().length > 0) {
        <div class="suggestions" role="group" aria-label="Sugestões de livro">
          @for (book of suggestions(); track book.code) {
            <button type="button" (click)="choose(book)">{{ book.name }}</button>
          }
        </div>
      }
    </div>

    <div class="buttons">
      @if (skippable()) {
        <button type="button" class="veiled" (click)="skipped.emit()">Não lembro</button>
      }
      <button type="button" class="primary" [disabled]="!place()" (click)="check()">
        Conferir
      </button>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--form-gap, 8px);
    }
    .fields,
    .buttons {
      display: flex;
      gap: 8px;
    }
    .field {
      display: flex;
      flex: none;
      flex-direction: column;
      justify-content: center;
      width: 72px;
      height: var(--field-height, 56px);
      padding: 0 8px;
      border: 1px solid var(--veil-border);
      border-radius: 18px;
      background: var(--veil);
      text-align: center;
      cursor: text;
      transition: background-color 150ms;
    }
    .field.book {
      flex: 1;
      min-width: 0;
      padding: 0 12px;
      text-align: left;
    }
    .field:focus-within {
      background: rgb(243 248 247 / 16%);
    }
    .field span {
      color: rgb(243 248 247 / 60%);
      font-size: 0.75rem;
      line-height: 1.2;
    }
    /* Com menos de 16 px o iPhone aproxima a tela ao abrir o teclado. */
    input {
      width: 100%;
      padding: 0;
      border: 0;
      outline: none;
      background: none;
      font-size: 1.125rem;
      font-weight: 600;
      line-height: 1.4;
      text-align: inherit;
      text-overflow: ellipsis;
      caret-color: var(--arc-on);
    }
    input::selection {
      background: var(--ok-top);
    }
    /* A mesma marca das palavras erradas. */
    .wrong input {
      color: var(--tick-start);
      text-decoration: underline dotted 0.09em;
      text-underline-offset: 0.2em;
    }
    .help {
      position: relative;
      height: 44px;
    }
    .help p {
      position: absolute;
      inset: 0;
      line-height: 44px;
    }
    .suggestions {
      display: flex;
      position: relative;
      gap: 8px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .suggestions button {
      flex: none;
      padding: 0 16px;
      border: 1px solid var(--veil-border);
      border-radius: 999px;
      background: var(--veil);
      font-weight: 600;
    }
    .buttons {
      margin-top: 4px;
    }
    .buttons .veiled {
      flex: none;
      min-height: var(--button-height, 60px);
      padding: 0 20px;
    }
    .buttons .primary {
      flex: 1;
      min-height: var(--button-height, 60px);
    }
    @media (prefers-reduced-motion: reduce) {
      .field {
        transition: none;
      }
    }
  `,
})
export class PlaceForm {
  readonly skippable = input(true);
  /** As partes erradas do que foi conferido por último; a marca some ao mudar o campo. */
  readonly wrong = input<readonly PlacePart[]>([]);
  readonly given = output<Place>();
  readonly skipped = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly takeover = new Settle(500);

  protected readonly bookText = signal('');
  private readonly chosen = signal<Book | null>(null);
  private readonly chapter = signal('');
  private readonly verse = signal('');
  private readonly checked = signal<Place | null>(null);

  protected readonly numbers = [
    { name: 'chapter', label: 'Capítulo', text: this.chapter },
    { name: 'verse', label: 'Versículo', text: this.verse },
  ] as const;

  /** O que foi digitado, sem o ponto de "1 Co.". */
  private readonly query = computed(() => this.bookText().trim().replace(/\.$/, ''));
  private readonly enough = computed(
    () => (this.query().match(/\p{L}/gu) ?? []).length >= MIN_LETTERS,
  );

  /** Primeiro o que tem exatamente esse nome, que é também o que o retorno escolhe. */
  private readonly matches = computed<Book[]>(() => {
    if (!this.enough()) return [];
    const exact = findBook(this.query());
    const found = searchBooks(this.query());
    return exact ? [exact, ...found.filter((book) => book !== exact)] : found;
  });

  protected readonly suggestions = computed(() =>
    this.chosen() ? [] : this.matches().slice(0, MAX_SUGGESTIONS),
  );

  protected readonly unknownBook = computed(() => this.enough() && this.matches().length === 0);

  /** O escolhido, o que tem exatamente esse nome ou o único que ainda serve. */
  private readonly book = computed<Book | null>(() => {
    const matches = this.matches();
    const only = matches.length === 1 ? matches[0] : null;
    return this.chosen() ?? findBook(this.query()) ?? only;
  });

  private readonly values = computed<Place>(() => ({
    book: this.book()?.code ?? '',
    chapter: Number(this.chapter()),
    verse: Number(this.verse()),
  }));

  /** `null` enquanto falta alguma parte. */
  protected readonly place = computed(() => {
    const values = this.values();
    return values.book && values.chapter && values.verse ? values : null;
  });

  /** O iPhone só abre ou troca o teclado se isto rodar dentro do próprio toque. */
  focus(part: PlacePart = 'book'): void {
    const field = this.field(part);
    field.focus({ preventScroll: true });
    if (field.value) field.select();
  }

  /**
   * Por um instante, o que cair no Livro ainda era do texto: some, sem mexer no foco nem no
   * teclado.
   */
  ignoreTyping(): void {
    this.takeover.changed();
  }

  blur(): void {
    if (this.hasFocus()) (document.activeElement as HTMLElement).blur();
  }

  hasFocus(): boolean {
    return this.host.nativeElement.contains(document.activeElement);
  }

  protected isWrong(part: PlacePart): boolean {
    return this.wrong().includes(part) && this.checked()?.[part] === this.values()[part];
  }

  protected typeBook(event: Event): void {
    const field = event.target as HTMLInputElement;
    if (!this.takeover.ready()) {
      field.value = this.bookText();
      event.stopPropagation(); // para quem usa o formulário, nada foi digitado
      return;
    }
    this.chosen.set(null);
    this.bookText.set(field.value);
  }

  protected choose(book: Book): void {
    this.settleOn(book);
    this.focus('chapter');
  }

  /** Mostra o nome do livro que foi entendido: "jo" vira João. */
  protected leaveBook({ relatedTarget }: FocusEvent): void {
    // Indo para uma sugestão pela tecla Tab, elas precisam continuar ali.
    if (relatedTarget instanceof Element && relatedTarget.closest('.suggestions')) return;
    const book = this.book();
    if (book) this.settleOn(book);
  }

  protected typeNumber(event: Event, part: 'chapter' | 'verse'): void {
    const field = event.target as HTMLInputElement;
    const digits = field.value.replace(/\D/g, '').slice(0, MAX_PLACE_DIGITS);
    // Direto no campo: se o valor não mudou, o Angular não o reescreve.
    if (field.value !== digits) field.value = digits;
    this[part].set(digits);
    if (part === 'chapter' && digits.length === MAX_PLACE_DIGITS) this.focus('verse');
  }

  /** Vai à próxima parte; no fim, confere ou volta à que falta. */
  protected enter(event: Event, part: PlacePart): void {
    const { isComposing, repeat } = event as KeyboardEvent;
    if (isComposing) return;
    event.preventDefault();
    if (repeat) return;
    const values = this.values();
    if (part !== 'verse') {
      if (values[part]) this.focus(part === 'book' ? 'chapter' : 'verse');
    } else if (this.place()) {
      this.check();
    } else {
      this.focus((['book', 'chapter', 'verse'] as const).find((name) => !values[name]));
    }
  }

  protected check(): void {
    const place = this.place();
    if (!place) return;
    this.checked.set(place);
    this.given.emit(place);
  }

  private settleOn(book: Book): void {
    this.chosen.set(book);
    this.bookText.set(book.name);
  }

  private field(part: PlacePart): HTMLInputElement {
    return this.host.nativeElement.querySelector<HTMLInputElement>(`[data-part="${part}"]`)!;
  }
}
