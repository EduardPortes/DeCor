import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { canonicalReference, formatReference, Reference } from '../../core/reference';
import { splitWords } from '../../core/words';
import { creditOf, Credits } from '../../ui/credits';
import { Settle } from '../../ui/settle';
import { TranslationSelect } from '../../ui/translation-select';
import { VersePicker } from '../../ui/verse-picker';
import { VerseText } from '../../ui/verse-text';
import { BibleError, Connection } from '../../use-cases/connection';
import { PackCatalog, Passage } from '../../use-cases/pack-catalog';
import { TranslationChoice } from '../../use-cases/translation-choice';
import { UsageReport } from '../../use-cases/usage-report';
import { Verses } from '../../use-cases/verses';

type View = 'loading' | 'choice' | 'picker' | 'text' | 'paste' | 'done';

@Component({
  selector: 'app-add',
  imports: [Credits, RouterLink, TranslationSelect, VersePicker, VerseText],
  providers: [TranslationChoice],
  host: { class: 'screen' },
  template: `
    @if (view() === 'picker') {
      <app-verse-picker
        [books]="books"
        [verses]="verses"
        [current]="reference()"
        (picked)="use($event)"
        (closed)="close()"
      >
        <button type="button" class="veiled" (click)="pasteWithoutPicker()">Colar o texto</button>
        <a class="quiet" routerLink="/conexao" [queryParams]="{ voltar: 'adicionar' }">Conexão</a>
      </app-verse-picker>
    } @else {
      <header class="bar">
        @if (view() === 'paste' && !reference()) {
          <button type="button" class="icon back" aria-label="Voltar" (click)="start()"></button>
        } @else {
          <button type="button" class="icon" aria-label="Fechar" (click)="close()">✕</button>
        }
        <h1 tabindex="-1">{{ title() }}</h1>
        <span class="icon-space"></span>
      </header>
    }

    @if (reference() && choice.available().length && (view() === 'text' || view() === 'paste')) {
      <app-translation-select
        [translations]="choice.available()"
        [selected]="view() === 'paste' ? null : (choice.selected()?.id ?? null)"
        [disabled]="saving() || choice.saving()"
        [other]="true"
        (chosen)="translate($event)"
      />
    }

    @switch (view()) {
      @case ('loading') {
        <div class="body"></div>
      }
      @case ('choice') {
        <div class="body">
          <div class="center">
            <p class="title">Escolha livro, capítulo e versículo, e o texto aparece sozinho</p>
            <p class="muted note">Para isso, conecte sua chave da API.Bible.</p>
          </div>
        </div>
        <footer class="actions">
          <a class="primary" routerLink="/conexao" [queryParams]="{ voltar: 'adicionar' }"
            >Conectar à API.Bible</a
          >
          <button type="button" class="veiled" (click)="pasteWithoutPicker()">Colar o texto</button>
        </footer>
      }
      @case ('text') {
        <div class="body list">
          <div class="center">
            @if (failure()) {
              <p class="title" role="alert">{{ failure() }}</p>
            } @else if (passage(); as passage) {
              <app-verse-text [words]="words()" [step]="1" [hidden]="[]" [revealed]="true" />
              <app-credits [lines]="credits()" />
            } @else {
              <p class="muted" role="status">Carregando…</p>
            }
          </div>
        </div>
        <footer class="actions">
          @if (error()) {
            <p role="alert">{{ error() }}</p>
          }
          @if (failure()) {
            <button type="button" class="primary" (click)="loadText()">Tentar de novo</button>
          } @else {
            <button
              type="button"
              class="primary"
              [disabled]="!passage() || saving()"
              (click)="saveText()"
            >
              Salvar
            </button>
          }
          <button type="button" class="veiled" [disabled]="saving()" (click)="show('picker')">
            Trocar
          </button>
          @if (failure()) {
            <a class="quiet" routerLink="/conexao" [queryParams]="{ voltar: 'adicionar' }"
              >Conexão</a
            >
          }
        </footer>
      }
      @case ('paste') {
        <form novalidate (submit)="$event.preventDefault(); savePasted()">
          <div class="body">
            @if (!reference()) {
              <label for="reference">Referência</label>
              <input
                #reference
                id="reference"
                name="reference"
                autocomplete="off"
                placeholder="João 3:16"
                [readOnly]="saving()"
                [value]="typedReference()"
                (input)="typedReference.set(reference.value)"
              />
            }
            <label for="translation">Nome da tradução</label>
            <input
              #translation
              id="translation"
              name="translation"
              autocomplete="off"
              [readOnly]="saving()"
              [value]="typedTranslation()"
              (input)="typedTranslation.set(translation.value)"
            />
            <label for="text">Texto</label>
            <textarea
              #text
              id="text"
              name="text"
              rows="5"
              [readOnly]="saving()"
              [value]="typedText()"
              (input)="typedText.set(text.value)"
            ></textarea>
          </div>
          <footer class="actions">
            @if (error()) {
              <p role="alert">{{ error() }}</p>
            }
            <button type="submit" class="primary" [disabled]="saving()">Salvar</button>
            @if (reference()) {
              <button type="button" class="veiled" [disabled]="saving()" (click)="show('picker')">
                Trocar
              </button>
            }
          </footer>
        </form>
      }
      @case ('done') {
        <div class="body">
          <div class="center" role="status">
            <p class="title">1 versículo adicionado</p>
            <p class="muted note">{{ savedReference() }}</p>
          </div>
        </div>
        <footer class="actions">
          <button type="button" class="primary" (click)="leave()">Ir para Hoje</button>
          <button type="button" class="veiled" (click)="another()">Adicionar outro</button>
        </footer>
      }
    }
  `,
  styles: `
    /* Brilho atrás do versículo, como na Revisão. */
    :host::before {
      content: '';
      position: fixed;
      inset: 0;
      z-index: -1;
      background: radial-gradient(circle 300px at 50% 36%, var(--glow), transparent);
      pointer-events: none;
    }
    form {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 0;
    }
    app-translation-select {
      margin-top: 16px;
    }
    .note {
      margin-top: 12px;
    }
    label {
      margin: 0 0 8px 20px;
      color: var(--text-dim);
    }
    input,
    textarea {
      flex: none;
      width: 100%;
      min-height: 52px;
      margin-bottom: 20px;
      padding: 12px 20px;
      border: 1px solid var(--veil-border);
      border-radius: 26px;
      background: var(--veil);
    }
    input::placeholder {
      color: var(--text-dim);
      opacity: 1;
    }
    textarea {
      margin-bottom: 0;
      line-height: 1.45;
      resize: none;
    }
  `,
})
export class AddScreen {
  private readonly catalog = inject(PackCatalog);
  private readonly connection = inject(Connection);
  private readonly saved = inject(Verses);
  private readonly usage = inject(UsageReport);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly settle = new Settle();
  protected readonly choice = inject(TranslationChoice);

  protected readonly view = signal<View>('loading');
  /** A escolhida no seletor; `null` quando a referência é digitada. */
  protected readonly reference = signal<Reference | null>(null);
  protected readonly passage = signal<Passage | null>(null);
  /** Por que o texto não veio. */
  protected readonly failure = signal<string | null>(null);
  protected readonly typedReference = signal('');
  protected readonly typedTranslation = signal('');
  protected readonly typedText = signal('');
  protected readonly saving = signal(false);
  /** Por que não salvou. */
  protected readonly error = signal<string | null>(null);
  protected readonly savedReference = signal('');

  /** Número do pedido mais recente; a resposta de um anterior é descartada. */
  private latest = 0;
  /** "Outra tradução" continua valendo ao trocar o versículo. */
  private pasting = false;

  protected readonly books = () => this.catalog.books();
  protected readonly verses = (book: string, chapter: number) => this.catalog.verses(book, chapter);

  protected readonly title = computed(() => {
    const reference = this.reference();
    if (this.view() === 'done') return 'Adicionar';
    if (reference) return formatReference(reference);
    return this.view() === 'paste' ? 'Colar o texto' : 'Adicionar';
  });
  protected readonly words = computed(() => splitWords(this.passage()?.text ?? ''));
  protected readonly credits = computed(() => {
    const translation = this.choice.selected();
    const copyright = this.passage()?.copyright;
    if (!translation) return copyright ? [copyright] : [];
    return [creditOf({ ...translation, copyright: copyright || translation.copyright })];
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.latest++);
    void this.start();
  }

  protected async start(): Promise<void> {
    const request = ++this.latest;
    // Com o armazenamento bloqueado não há chave que se possa usar.
    const hasKey = await this.connection.hasKey().catch(() => false);
    if (request !== this.latest) return;
    this.show(hasKey ? 'picker' : 'choice');
  }

  protected use(reference: Reference): void {
    this.reference.set(reference);
    if (this.pasting) {
      this.show('paste');
    } else {
      this.show('text');
      void this.loadText();
    }
  }

  protected async loadText(): Promise<void> {
    const reference = this.reference()!;
    const request = this.discardText();
    try {
      const [passage] = await Promise.all([this.catalog.passage(reference), this.choice.load()]);
      if (request !== this.latest) return;
      this.passage.set(passage);
      this.usage.viewed(passage.source);
    } catch (error) {
      if (request === this.latest) this.failure.set(messageOf(error, LOAD_FAILED));
    }
  }

  /** `null` é "Outra tradução". */
  protected async translate(id: string | null): Promise<void> {
    const request = this.discardText();
    this.pasting = id === null;
    if (id === null) return this.show('paste', false);
    this.show('text', false);
    try {
      await this.choice.choose(id);
    } catch {
      if (request === this.latest) {
        this.failure.set('Não consegui trocar a tradução. Tente de novo.');
      }
      return;
    }
    if (request === this.latest) await this.loadText();
  }

  /** Sem chave ou sem conseguir abrir o seletor: a referência é digitada. */
  protected pasteWithoutPicker(): void {
    this.reference.set(null);
    this.show('paste');
  }

  protected async saveText(): Promise<void> {
    const passage = this.passage();
    if (!passage) return;
    const reference = formatReference(this.reference()!);
    // O texto que está na tela é o que vai para a lista.
    await this.save(reference, () =>
      this.catalog.add([reference], new Date(), new Map([[reference, passage]])),
    );
  }

  protected async savePasted(): Promise<void> {
    const picked = this.reference();
    const reference = picked ? formatReference(picked) : canonicalReference(this.typedReference());
    const translation = this.typedTranslation();
    const text = this.typedText();
    if (![reference, translation, text].every((value) => value.trim())) {
      if (this.settle.ready()) this.error.set('Preencha a referência, a tradução e o texto.');
      return;
    }
    await this.save(reference, () =>
      this.saved.add([{ reference, translation, text }], new Date()),
    );
  }

  protected show(view: View, focusTitle = true): void {
    const first = this.view() === 'loading';
    this.error.set(null);
    this.view.set(view);
    this.settle.changed();
    if (first || !focusTitle) return;
    afterNextRender(() => this.host.nativeElement.querySelector('h1')?.focus(), {
      injector: this.injector,
    });
  }

  protected another(): void {
    if (!this.settle.ready()) return;
    this.reference.set(null);
    this.typedReference.set('');
    this.typedText.set('');
    this.pasting = false;
    void this.start();
  }

  protected leave(): void {
    if (this.settle.ready()) this.close();
  }

  protected close(): void {
    void this.router.navigateByUrl('/');
  }

  private async save(reference: string, add: () => Promise<{ added: number }>): Promise<void> {
    if (this.saving() || !this.settle.ready()) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      const { added } = await add();
      if (added > 0) {
        this.savedReference.set(reference);
        this.show('done');
      } else {
        this.error.set('Este versículo já está na sua lista.');
      }
    } catch (error) {
      this.error.set(messageOf(error, 'Não consegui salvar. Tente de novo.'));
    } finally {
      this.saving.set(false);
    }
  }

  /** Tira o texto da tela e invalida o que ainda estiver chegando. */
  private discardText(): number {
    this.passage.set(null);
    this.failure.set(null);
    this.error.set(null);
    return ++this.latest;
  }
}

const LOAD_FAILED = 'Não consegui carregar. Tente de novo.';

/** Só os erros da API têm mensagem em português; os do banco, não. */
function messageOf(error: unknown, fallback: string): string {
  return error instanceof BibleError ? error.message : fallback;
}
