import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { Answer, Entry } from '../../core/model';
import { pickHidden, splitWords, Word } from '../../core/words';
import { VerseText } from '../../ui/verse-text';
import { WordArc } from '../../ui/word-arc';
import { ReviewSession } from '../../use-cases/review-session';
import { UsageReport } from '../../use-cases/usage-report';

/** Uma apresentação de um versículo: nasce escondida e com lacunas novas. */
interface Card {
  entry: Entry;
  words: Word[];
  hidden: boolean[];
  hints: Record<Answer, string> | null; // preenchido ao revelar
}

/** Tempo em que o rodapé recém-mudado ignora toques. */
const SETTLE_MS = 350;

@Component({
  selector: 'app-review',
  imports: [VerseText, WordArc],
  providers: [ReviewSession],
  host: { class: 'screen', '[class.revealed]': '!!card()?.hints' },
  template: `
    <header class="bar">
      <button type="button" class="icon" aria-label="Fechar" (click)="close()">✕</button>
      <h1 class="reference">{{ card()?.entry?.verse?.reference }}</h1>
      <span class="icon-space"></span>
    </header>

    @if (card(); as card) {
      <app-word-arc [lit]="lit()">
        <p class="caption">{{ caption() }}</p>
      </app-word-arc>
    }

    <main #body class="body">
      <div class="center">
        @if (loadFailed()) {
          <p role="alert">Não consegui carregar. Tente de novo.</p>
        } @else if (card(); as card) {
          <app-verse-text
            [words]="card.words"
            [step]="card.entry.progress.step"
            [hidden]="card.hidden"
            [revealed]="card.hints !== null"
          />
        }
      </div>
    </main>

    <footer class="actions">
      @if (saveFailed()) {
        <p role="alert">Não consegui salvar. Tente de novo.</p>
      }
      @if (loadFailed()) {
        <button type="button" class="primary" (click)="load()">Tentar de novo</button>
      } @else if (card(); as card) {
        @if (card.entry.progress.step === 1) {
          <button type="button" class="primary" [disabled]="saving()" (click)="answer('byHeart')">
            Continuar
          </button>
        } @else if (card.hints) {
          <div class="answers">
            @for (option of options; track option.answer) {
              <button type="button" [disabled]="saving()" (click)="answer(option.answer)">
                <strong>{{ option.label }}</strong>&ngsp;<small>{{
                  card.hints[option.answer]
                }}</small>
              </button>
            }
          </div>
        } @else {
          <button type="button" class="primary" (click)="reveal()">Revelar</button>
        }
      }
    </footer>
  `,
  styles: `
    /* Gradientes não têm transição: duas camadas e a de cima aparece. */
    :host::before,
    :host::after {
      content: '';
      position: fixed;
      inset: 0;
      z-index: -1;
      pointer-events: none;
    }
    :host::before {
      background: radial-gradient(130% 55% at 50% 10%, var(--review-top), var(--bg));
    }
    :host::after {
      background: linear-gradient(var(--ok-top), var(--ok-bottom) 65%);
      opacity: 0;
      transition: opacity 400ms;
    }
    :host(.revealed)::after {
      opacity: 1;
    }
    @media (prefers-reduced-motion: reduce) {
      :host::after {
        transition: none;
      }
    }
    .reference {
      text-align: center;
    }
    app-word-arc {
      margin-top: min(6dvh, 48px);
    }
    .caption {
      color: rgb(243 248 247 / 75%);
    }
    /* O versículo fica logo abaixo do arco, como no esboço, e não no meio da tela. */
    .body {
      padding: min(7dvh, 64px) 0 16px;
    }
    .center {
      margin-top: 0;
    }
    .answers {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
    .answers button {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      min-height: 82px;
      padding: 8px 4px;
      border: 1px solid var(--veil-border);
      border-radius: 24px;
      background: var(--answer);
    }
    .answers small {
      color: rgb(243 248 247 / 65%);
    }
  `,
})
export class ReviewScreen {
  private readonly session = inject(ReviewSession);
  private readonly usage = inject(UsageReport);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly card = signal<Card | null>(null);
  protected readonly saving = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly saveFailed = signal(false);
  private readonly body = viewChild<ElementRef<HTMLElement>>('body');

  /** Uma marca por palavra: acesa quando ela está à vista. Só booleanos, sem o texto. */
  protected readonly lit = computed<boolean[]>(() => {
    const card = this.card();
    if (!card) return [];
    const { step } = card.entry.progress;
    if (card.hints || step === 1) return card.words.map(() => true);
    return card.hidden.map((hidden) => step === 2 && !hidden);
  });

  protected readonly caption = computed(() => {
    const card = this.card();
    if (!card) return '';
    if (card.hints) return 'Como foi?';
    switch (card.entry.progress.step) {
      case 1:
        return 'Leia em voz alta';
      case 2: {
        const total = card.words.length;
        const visible = this.lit().filter(Boolean).length;
        const noun = total === 1 ? 'palavra visível' : 'palavras visíveis';
        return `${visible} de ${total} ${noun}`;
      }
      case 3:
        return 'Só a primeira letra';
      case 4:
        return 'Só a referência';
    }
  });
  protected readonly options: { answer: Answer; label: string }[] = [
    { answer: 'forgot', label: 'Esqueci' },
    { answer: 'effort', label: 'Com esforço' },
    { answer: 'byHeart', label: 'De cor' },
  ];

  /** `performance.now()` da última troca dos botões do rodapé. */
  private footerChangedAt = 0;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loadFailed.set(false);
    try {
      await this.session.start(new Date());
      this.present();
    } catch {
      this.loadFailed.set(true);
    }
  }

  protected reveal(): void {
    const card = this.card();
    if (!card || !this.settled()) return;
    this.card.set({ ...card, hints: this.session.hints(new Date()) });
    if (card.entry.progress.step > 2) this.usage.viewed(card.entry.verse.source);
    this.footerChangedAt = performance.now();
  }

  protected async answer(answer: Answer): Promise<void> {
    if (this.saving() || !this.settled()) return;
    this.saving.set(true);
    this.saveFailed.set(false);
    try {
      await this.session.answer(answer, new Date());
      this.present();
    } catch {
      this.saveFailed.set(true);
    } finally {
      this.saving.set(false);
    }
  }

  /**
   * O segundo toque de um toque duplo cairia no botão que acabou de aparecer no mesmo lugar.
   * Sem `disabled`, para o rodapé não piscar.
   */
  private settled(): boolean {
    return performance.now() - this.footerChangedAt >= SETTLE_MS;
  }

  protected close(): void {
    void this.router.navigateByUrl('/');
  }

  /** Mostra o versículo atual da sessão; sem nenhum, volta para Hoje. */
  private present(): void {
    if (this.destroyRef.destroyed) return; // já saiu da tela enquanto gravava

    const entry = this.session.current();
    if (!entry) {
      this.card.set(null);
      this.close();
      return;
    }
    const words = splitWords(entry.verse.text);
    this.card.set({ entry, words, hidden: pickHidden(words, Math.random), hints: null });
    // Nos passos 3 e 4 o texto só é exibido ao revelar.
    if (entry.progress.step <= 2) this.usage.viewed(entry.verse.source);
    const body = this.body()?.nativeElement; // pode não ter sido desenhado ainda
    if (body) body.scrollTop = 0;
    this.footerChangedAt = performance.now();
  }
}
