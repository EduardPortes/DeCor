import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { BOOKS, searchBooks } from '../core/books';
import { formatReference, Reference } from '../core/reference';
import { BibleError } from '../use-cases/connection';
import { Settle } from './settle';

interface BookChapters {
  book: string; // código USFM
  chapters: number[];
}

interface BookOption extends BookChapters {
  name: string;
}

const NEW_TESTAMENT = BOOKS.findIndex(({ code }) => code === 'MAT');
const POSITIONS = new Map(BOOKS.map(({ code }, position) => [code, position]));

/**
 * Livro, capítulo e versículo (ou um trecho seguido), um passo por vez, com o próprio cabeçalho.
 * O que for projetado aparece junto de "Tentar de novo", quando a carga falha.
 */
@Component({
  selector: 'app-verse-picker',
  template: `
    <header class="bar">
      @if (step() === 'book') {
        <button type="button" class="icon" aria-label="Fechar" (click)="close()">✕</button>
      } @else {
        <button type="button" class="icon back" aria-label="Voltar" (click)="back()"></button>
      }
      <h1 tabindex="-1">{{ path() }}</h1>
      <span class="icon-space"></span>
    </header>

    @if (failure(); as failure) {
      <div class="body">
        <div class="center" role="alert">
          <p class="title">Não consegui carregar. Tente de novo.</p>
          @if (failure.detail) {
            <p class="muted detail">{{ failure.detail }}</p>
          }
        </div>
      </div>
      <footer class="actions">
        <button type="button" class="primary" (click)="retry()">Tentar de novo</button>
        <ng-content />
      </footer>
    } @else if (loading()) {
      <div class="body"><p class="center muted" role="status">Carregando…</p></div>
    } @else {
      @switch (step()) {
        @case ('book') {
          <input
            #search
            type="search"
            aria-label="Buscar livro"
            placeholder="Buscar livro"
            autocomplete="off"
            autocorrect="off"
            spellcheck="false"
            enterkeyhint="search"
            [value]="query()"
            (input)="query.set(search.value)"
            (keydown.enter)="search.blur()"
          />
          <div class="body list books">
            @for (section of sections(); track section.title) {
              <section>
                @if (section.title) {
                  <h2>{{ section.title }}</h2>
                }
                @for (option of section.books; track option.book) {
                  <button
                    type="button"
                    class="book"
                    [attr.data-focus]="option.book"
                    (click)="chooseBook(option)"
                  >
                    {{ option.name }}
                  </button>
                }
              </section>
            } @empty {
              <p class="center muted" role="status">Nenhum livro encontrado.</p>
            }
          </div>
        }
        @case ('chapter') {
          <div class="body list">
            <h2>Capítulo</h2>
            <div class="grid">
              @for (number of book()!.chapters; track number) {
                <button
                  type="button"
                  [attr.aria-label]="'Capítulo ' + number"
                  [attr.data-focus]="number"
                  (click)="chooseChapter(number)"
                >
                  {{ number }}
                </button>
              }
            </div>
          </div>
        }
        @case ('verse') {
          <div class="body list">
            <h2>Versículo</h2>
            <div class="grid">
              @for (number of numbers(); track number) {
                <button
                  type="button"
                  [attr.aria-label]="'Versículo ' + number"
                  [attr.aria-pressed]="isSelected(number)"
                  (click)="chooseVerse(number)"
                >
                  {{ number }}
                </button>
              }
            </div>
          </div>
          <footer class="actions">
            @if (selection(); as selection) {
              <button type="button" class="primary" (click)="confirm(selection)">
                Usar {{ label(selection) }}
              </button>
            } @else {
              <p class="muted hint">
                Toque em um versículo. Para um trecho, toque também no último.
              </p>
            }
          </footer>
        }
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 0;
    }
    input {
      flex: none;
      width: 100%;
      min-height: 48px;
      margin-top: 16px;
      padding: 0 20px;
      border: 1px solid var(--veil-border);
      border-radius: 999px;
      appearance: none;
      background: var(--veil);
    }
    input::placeholder {
      color: var(--text-dim);
      opacity: 1;
    }
    h2 {
      margin: 0 0 16px;
      color: var(--text-dim);
      font-size: 0.9375rem;
      font-weight: 500;
    }
    section {
      padding-bottom: 24px;
    }
    .books h2 {
      margin-bottom: 4px;
    }
    .book {
      display: block;
      width: 100%;
      min-height: 56px;
      padding: 0;
      border: 0;
      background: none;
      font-size: 1.375rem;
      font-weight: 600;
      text-align: left;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 12px;
      width: 100%;
      max-width: 400px;
      margin: 0 auto;
    }
    .grid button {
      aspect-ratio: 1;
      padding: 0;
      border: 1px solid var(--veil-border);
      border-radius: 50%;
      background: var(--veil);
      font-size: 1.25rem;
      font-weight: 600;
      transition:
        background-color 150ms,
        color 150ms;
    }
    .grid [aria-pressed='true'] {
      background: var(--arc-on);
      color: var(--bg);
    }
    .body h2 {
      text-align: center;
    }
    .books h2 {
      text-align: left;
    }
    .detail {
      margin-top: 12px;
    }
    .actions {
      justify-content: center;
      min-height: 60px;
    }
    .hint {
      text-wrap: balance;
    }
    @media (prefers-reduced-motion: reduce) {
      .grid button {
        transition: none;
      }
    }
  `,
})
export class VersePicker implements OnInit {
  readonly books = input.required<() => Promise<BookChapters[]>>();
  readonly verses = input.required<(book: string, chapter: number) => Promise<number[]>>();
  /** Onde começar, ao trocar uma escolha já feita. */
  readonly current = input<Reference | null>(null);
  readonly picked = output<Reference>();
  readonly closed = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly settle = new Settle();
  /** Número da carga mais recente; a resposta de uma anterior é descartada. */
  private latest = 0;

  private readonly options = signal<BookOption[]>([]);
  protected readonly book = signal<BookOption | null>(null);
  private readonly chapter = signal<number | null>(null);
  protected readonly numbers = signal<number[]>([]);
  private readonly range = signal<{ from: number; to: number } | null>(null);
  protected readonly query = signal('');
  protected readonly loading = signal(false);
  protected readonly failure = signal<{ detail: string | null } | null>(null);

  protected readonly step = computed(() =>
    !this.book() ? 'book' : this.chapter() === null ? 'chapter' : 'verse',
  );

  protected readonly path = computed(() => {
    const book = this.book();
    if (!book) return 'Livro';
    return this.chapter() === null ? book.name : `${book.name} ${this.chapter()}`;
  });

  /** Na busca não há divisão: a abreviação exata vem primeiro. */
  protected readonly sections = computed(() => {
    const options = this.options();
    if (this.query().trim()) {
      const byCode = new Map(options.map((option) => [option.book, option]));
      const books = searchBooks(this.query()).flatMap(({ code }) => byCode.get(code) ?? []);
      return books.length > 0 ? [{ title: '', books }] : [];
    }
    const isNew = ({ book }: BookOption) => POSITIONS.get(book)! >= NEW_TESTAMENT;
    return [
      { title: 'Antigo Testamento', books: options.filter((option) => !isNew(option)) },
      { title: 'Novo Testamento', books: options.filter(isNew) },
    ].filter(({ books }) => books.length > 0);
  });

  protected readonly selection = computed<Reference | null>(() => {
    const book = this.book();
    const chapter = this.chapter();
    const range = this.range();
    return book && chapter !== null && range ? { book: book.book, chapter, ...range } : null;
  });

  protected readonly label = formatReference;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.latest++);
  }

  ngOnInit(): void {
    void this.loadBooks();
  }

  protected retry(): void {
    void (this.step() === 'verse' ? this.loadVerses() : this.loadBooks());
  }

  protected chooseBook(option: BookOption): void {
    if (!this.settle.ready()) return;
    this.book.set(option);
    if (option.chapters.length === 1) this.openChapter(option.chapters[0]);
    this.moved();
  }

  protected chooseChapter(chapter: number): void {
    if (!this.settle.ready()) return;
    this.openChapter(chapter);
    this.moved();
  }

  /** O segundo toque, em outro versículo, fecha o trecho; o seguinte recomeça. */
  protected chooseVerse(verse: number): void {
    if (!this.settle.ready()) return;
    const range = this.range();
    const extend = range !== null && range.from === range.to;
    this.range.set(
      extend
        ? { from: Math.min(range.from, verse), to: Math.max(range.to, verse) }
        : { from: verse, to: verse },
    );
  }

  protected isSelected(verse: number): boolean {
    const range = this.range();
    return range !== null && range.from <= verse && verse <= range.to;
  }

  protected confirm(selection: Reference): void {
    if (this.settle.ready()) this.picked.emit(selection);
  }

  protected close(): void {
    if (this.settle.ready()) this.closed.emit();
  }

  /** Desfaz um passo e devolve o foco ao que tinha sido escolhido nele. */
  protected back(): void {
    if (!this.settle.ready()) return;
    const { book, chapters } = this.book()!;
    const chapter = this.chapter();
    this.latest++;
    this.loading.set(false);
    this.failure.set(null);
    this.chapter.set(null);
    this.range.set(null);
    if (chapter !== null && chapters.length > 1) {
      this.moved(String(chapter));
    } else {
      this.book.set(null);
      this.moved(book);
    }
  }

  private openChapter(chapter: number): void {
    this.chapter.set(chapter);
    this.range.set(null);
    void this.loadVerses();
  }

  private async loadBooks(): Promise<void> {
    await this.load(this.books(), (books) => {
      this.options.set(
        books.map((found) => ({ ...found, name: BOOKS[POSITIONS.get(found.book)!].name })),
      );
      this.resume();
    });
  }

  private async loadVerses(): Promise<void> {
    const book = this.book()!.book;
    const chapter = this.chapter()!;
    await this.load(
      () => this.verses()(book, chapter),
      (verses) => {
        this.numbers.set(verses);
        const range = this.range();
        if (range && !(verses.includes(range.from) && verses.includes(range.to))) {
          this.range.set(null);
        }
      },
    );
  }

  /** Reabre no capítulo de `current`, se a tradução o tiver. */
  private resume(): void {
    const current = this.current();
    const option = this.options().find(({ book }) => book === current?.book);
    if (!current || !option?.chapters.includes(current.chapter)) return;
    this.book.set(option);
    this.openChapter(current.chapter);
    this.range.set({ from: current.from, to: current.to });
  }

  private async load<T>(request: () => Promise<T>, show: (result: T) => void): Promise<void> {
    const id = ++this.latest;
    this.failure.set(null);
    this.loading.set(true);
    try {
      const result = await request();
      if (id !== this.latest) return;
      this.loading.set(false);
      show(result);
      this.settle.changed();
    } catch (error) {
      if (id !== this.latest) return;
      this.loading.set(false);
      const specific = error instanceof BibleError && error.kind !== 'failed';
      this.failure.set({ detail: specific ? error.message : null });
    }
  }

  /** Outro passo na tela: o foco vai para `target` ou, sem ele, para o título. */
  private moved(target?: string): void {
    this.settle.changed();
    afterNextRender(
      () => {
        const host = this.host.nativeElement;
        const found = target && host.querySelector<HTMLElement>(`[data-focus="${target}"]`);
        (found || host.querySelector('h1'))?.focus();
      },
      { injector: this.injector },
    );
  }
}
