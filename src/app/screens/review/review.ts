import { Component, DestroyRef, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Answer, Entry } from '../../core/model';
import { pickHidden, splitWords, Word } from '../../core/words';
import { VerseText } from '../../ui/verse-text';
import { ReviewSession } from '../../use-cases/review-session';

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
  imports: [VerseText],
  providers: [ReviewSession],
  host: { class: 'screen' },
  template: `
    <header class="bar">
      <button type="button" class="icon" aria-label="Fechar" (click)="close()">✕</button>
      <h1 class="reference">{{ card()?.entry?.verse?.reference }}</h1>
      <span class="icon-space"></span>
    </header>

    <main class="body">
      <div class="center">
        @if (loadFailed()) {
          <p role="alert">Não consegui carregar. Tente de novo.</p>
        } @else if (card(); as card) {
          @if (card.hints) {
            <p class="muted question">Como foi?</p>
          }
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
                <strong>{{ option.label }}</strong>&ngsp;<small class="muted">{{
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
    .reference {
      font-size: 1.125rem;
      text-align: center;
    }
    .question {
      margin-bottom: 1.5rem;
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
      min-height: 72px;
      padding: 8px 4px;
      border: 1px solid #2c3a39;
      border-radius: 20px;
      background: #142221;
    }
  `,
})
export class ReviewScreen {
  private readonly session = inject(ReviewSession);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly card = signal<Card | null>(null);
  protected readonly saving = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly saveFailed = signal(false);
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
    this.footerChangedAt = performance.now();
  }
}
