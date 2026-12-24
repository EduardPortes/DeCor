import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { STEP_NAMES } from '../../core/memorizer';
import { Answer, Attempt, Entry, Step } from '../../core/model';
import { finished, forget, rate, startTyping, typeLetter, Typing } from '../../core/typing';
import { pickHidden, splitWords } from '../../core/words';
import { LetterInput } from '../../ui/letter-input';
import { Settle } from '../../ui/settle';
import { Stopwatch } from '../../ui/stopwatch';
import { VerseText, Writing } from '../../ui/verse-text';
import { VisibleArea } from '../../ui/visible-area';
import { WordArc } from '../../ui/word-arc';
import { ReviewSession } from '../../use-cases/review-session';
import { UsageReport } from '../../use-cases/usage-report';

/** Uma apresentação de um versículo, com lacunas novas. */
interface Card {
  entry: Entry;
  hidden: boolean[];
  first: boolean; // a primeira deste passo nesta visita: a legenda explica o que fazer
}

/** O versículo escrito até o fim. Guardado aqui até a gravação dar certo. */
interface Result {
  attempt: Attempt;
  at: Date;
  answer: Answer;
}

@Component({
  selector: 'app-review',
  imports: [LetterInput, VerseText, WordArc],
  providers: [ReviewSession, VisibleArea],
  host: {
    class: 'screen',
    '[class.good]': 'good()',
    '[class.short]': 'area.short()',
    '[class.typing]': 'typing()',
    '[style.height.px]': 'area.height()',
    '[style.top.px]': 'area.top()',
    // Sem o mousedown, tocar na tela não tira o foco do campo e o teclado continua aberto.
    '(mousedown)': '$event.preventDefault()',
    '(focusin)': 'typing.set(isTypingTarget($event.target))',
    '(focusout)': 'typing.set(isTypingTarget($event.relatedTarget))',
    '(document:visibilitychange)': 'onVisibilityChange()',
  },
  template: `
    <header class="bar">
      <button type="button" class="icon" aria-label="Fechar" (click)="close()">✕</button>
      <h1>{{ card()?.entry?.verse?.reference }}</h1>
      <span class="icon-space"></span>
    </header>
    <app-letter-input (letter)="type($event)" (entered)="proceed()" />

    @if (card()) {
      <app-word-arc [lit]="lit()" [flat]="area.short()">
        <div class="caption" role="status">
          <p class="spoken">{{ justMissed() }}</p>
          <p>{{ caption() }}</p>
          @if (result()) {
            <p class="next">{{ next() }}&nbsp;</p>
          }
        </div>
      </app-word-arc>
    }

    <main #body class="body list" (click)="write()">
      <div class="center">
        @if (loadFailed()) {
          <p role="alert">Não consegui carregar. Tente de novo.</p>
        } @else if (card()) {
          <app-verse-text [words]="written().words" [writing]="writing()" />
        }
      </div>
    </main>

    <footer class="actions">
      @if (saveFailed()) {
        <p role="alert">Não consegui salvar. Tente de novo.</p>
      }
      @if (loadFailed()) {
        <button type="button" class="primary" (click)="load()">Tentar de novo</button>
      } @else if (result()) {
        <button type="button" class="primary" (click)="proceed()">
          {{ saveFailed() ? 'Tentar de novo' : 'Continuar' }}
        </button>
      } @else if (typing()) {
        <button #skip type="button" class="veiled" (click)="skipWord()">Não lembro</button>
      } @else if (card()) {
        <button type="button" class="primary" (click)="write()">Escrever</button>
      }
    </footer>
  `,
  styles: `
    /* Presa à parte visível: a página não tem o que rolar atrás do teclado. */
    :host {
      position: fixed;
      top: 0;
      right: 0;
      left: 0;
    }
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
    :host(.good)::after {
      opacity: 1;
    }
    /* No verde, a marca apagada comum quase não se vê. */
    :host(.good) {
      --arc-off: var(--ok-bottom);
    }
    app-word-arc {
      margin-top: min(6dvh, 48px);
    }
    .caption {
      color: rgb(243 248 247 / 75%);
      line-height: 1.3;
      text-wrap: balance;
    }
    .caption p {
      max-width: 13.5rem;
      margin: 0 auto;
    }
    /* Só para o leitor de tela. */
    .caption .spoken {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .caption .next {
      max-width: 17rem;
      margin-top: 4px;
      color: var(--button);
      font-size: 0.9375rem;
      font-weight: 600;
    }
    /* O versículo fica logo abaixo do arco, como no esboço, e não no meio da tela. */
    .body {
      margin-top: min(5dvh, 40px);
      overscroll-behavior: contain;
      scroll-behavior: smooth;
    }
    .center {
      margin-top: 0;
    }
    /* O que sobra com o teclado aberto. */
    :host(.short) {
      --verse-scale: 0.85;
      padding-top: max(8px, env(safe-area-inset-top));
    }
    :host(.short.typing) {
      padding-bottom: 8px;
    }
    :host(.short) app-word-arc {
      margin-top: 4px;
    }
    /* Sempre com o lugar de duas linhas, para o versículo não subir e descer. */
    :host(.short) .caption {
      min-height: 46px;
    }
    :host(.short) .body {
      margin-top: 0;
      padding: 8px 0 12px;
    }
    :host(.short) .actions {
      gap: 4px;
    }
    :host(.short) :is(.primary, .veiled) {
      min-height: 48px;
    }
    @media (prefers-reduced-motion: reduce) {
      :host::after {
        transition: none;
      }
      .body {
        scroll-behavior: auto;
      }
    }
  `,
})
export class ReviewScreen {
  private readonly session = inject(ReviewSession);
  private readonly usage = inject(UsageReport);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly area = inject(VisibleArea);

  private readonly field = viewChild.required(LetterInput);
  private readonly skip = viewChild<ElementRef<HTMLButtonElement>>('skip');
  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');

  protected readonly card = signal<Card | null>(null);
  protected readonly written = signal<Typing>(startTyping([]));
  protected readonly result = signal<Result | null>(null);
  /** O que vem depois; vazio até a gravação terminar. */
  protected readonly next = signal('');
  /** O campo tem o foco, ou "Não lembro", que o devolve a ele. */
  protected readonly typing = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly saveFailed = signal(false);

  private readonly stopwatch = new Stopwatch();
  /** Sem `disabled`, para o rodapé não piscar. */
  private readonly footer = new Settle(350);
  private readonly introduced = new Set<Step>();
  private saving: Promise<void> = Promise.resolve();
  private leaving = false;

  private readonly missed = computed(
    () => new Set(this.written().misses.map(({ index }) => index)),
  );

  protected readonly writing = computed<Writing | null>(() => {
    const card = this.card();
    if (!card) return null;
    const { position, tried } = this.written();
    return {
      step: card.entry.progress.step,
      hidden: card.hidden,
      position,
      missed: this.missed(),
      retry: tried !== '',
    };
  });

  /** Uma marca por palavra: acesa quando ela foi acertada. Só booleanos, sem o texto. */
  protected readonly lit = computed(() => {
    const { words, position } = this.written();
    return words.map((_, i) => i < position && !this.missed().has(i));
  });

  /** A palavra que acabou de errar, que já está à vista. */
  protected readonly justMissed = computed(() => {
    const { misses, position, tried } = this.written();
    const last = misses.at(-1);
    // Com "Quase", a frase pareceria falar da palavra seguinte.
    return !tried && last?.index === position - 1 ? `${last.word}, errada.` : '';
  });

  protected readonly good = computed(() => {
    const result = this.result();
    return result !== null && result.answer !== 'forgot';
  });

  protected readonly caption = computed(() => {
    const card = this.card();
    if (!card) return '';
    const { words, position, tried, misses } = this.written();
    const total = words.length;
    if (this.result()) return `Você acertou ${total - misses.length} de ${total}`;
    if (tried) return 'Quase. Tente de novo.';
    if (position === 0 && card.first) {
      return `${STEP_NAMES[card.entry.progress.step]}: digite a primeira letra de cada palavra`;
    }
    return `${position} de ${total} ${total === 1 ? 'palavra' : 'palavras'}`;
  });

  constructor() {
    afterRenderEffect(() => {
      this.writing();
      this.result();
      this.area.height();
      this.scrollToCurrent();
    });
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loadFailed.set(false);
    try {
      await this.session.start(new Date());
      await this.present();
    } catch {
      this.loadFailed.set(true);
    }
  }

  /** Abre o teclado. Precisa rodar dentro do toque. */
  protected write(): void {
    if (!this.card() || this.result()) return;
    // Já aberto ou ainda subindo; sem como saber, basta o foco.
    if (this.typing() && (this.area.keyboard() !== false || !this.footer.ready())) return;
    this.field().blur(); // o foco pode ter ficado no campo com o teclado já fechado
    this.field().focus();
    this.footer.changed(); // "Não lembro" toma o lugar de "Escrever"
  }

  protected type(letter: string): void {
    if (!this.card() || this.result()) return;
    const { state } = typeLetter(this.written(), letter);
    if (state !== this.written()) this.update(state);
  }

  /** "Não lembro". */
  protected skipWord(): void {
    if (this.result() || !this.footer.ready()) return;
    this.field().focus();
    this.footer.changed();
    this.update(forget(this.written()));
  }

  /** O botão branco do resultado, também pela tecla de retorno do teclado. */
  protected async proceed(): Promise<void> {
    if (!this.result() || this.leaving || !this.footer.ready()) return;
    if (this.saveFailed()) return this.save();

    if (!this.isLast()) this.field().focus(); // antes de esperar: ainda dentro do toque
    this.leaving = true;
    try {
      await this.saving;
      if (this.saveFailed()) return;
      await this.session.advance();
      await this.present();
    } finally {
      this.leaving = false;
    }
  }

  protected close(): void {
    void this.router.navigateByUrl('/');
  }

  protected isTypingTarget(target: EventTarget | null): boolean {
    return target !== null && (this.field().owns(target) || target === this.skip()?.nativeElement);
  }

  /** O tempo com o app fora da tela não conta, e o iPhone fecha o teclado ao sair. */
  protected onVisibilityChange(): void {
    if (document.visibilityState === 'visible') {
      this.stopwatch.resume();
    } else {
      this.stopwatch.pause();
      this.field().blur();
    }
  }

  private update(state: Typing): void {
    this.stopwatch.start();
    this.written.set(state);
    if (finished(state)) this.complete();
  }

  private complete(): void {
    const { words, misses, slips } = this.written();
    const attempt = { words: words.length, misses, slips, seconds: this.stopwatch.stop() };
    const answer = rate(words.length, misses.length);
    this.result.set({ attempt, at: new Date(), answer });

    const { verse, progress } = this.card()!.entry;
    // Em De cor o texto inteiro só aparece agora.
    if (progress.step === 3) this.usage.viewed(verse.source);
    this.save();
  }

  private save(): void {
    const { attempt, at, answer } = this.result()!;
    const { step } = this.card()!.entry.progress;
    this.saveFailed.set(false);
    this.footer.changed();
    this.saving = this.session.finish(attempt, at).then(
      ({ next }) => {
        const label = step === 3 ? 'Próxima revisão' : 'A seguir';
        // Em Escrever o versículo sempre avança: não há o que consolar.
        const calm = answer === 'forgot' && step !== 1 ? 'Sem pressa. ' : '';
        this.next.set(`${calm}${label}: ${next}`);
      },
      () => this.saveFailed.set(true),
    );
  }

  /** Não volta mais nenhum versículo hoje: abrir o teclado seria à toa. */
  private isLast(): boolean {
    const step = this.card()?.entry.progress.step;
    return this.session.remaining() === 1 && step === 3 && this.result()?.answer !== 'forgot';
  }

  /** Mostra o versículo atual da sessão; sem nenhum, volta para Hoje. */
  private async present(): Promise<void> {
    if (this.destroyRef.destroyed) return; // já saiu da tela enquanto gravava
    const entry = this.session.current();
    if (!entry) {
      this.card.set(null);
      this.close();
      return;
    }

    const { step } = entry.progress;
    // Sem os erros da última vez, as lacunas são só sorteadas.
    const hard = step === 2 ? await this.session.hardWords().catch(() => []) : [];
    if (this.destroyRef.destroyed) return;

    const words = splitWords(entry.verse.text);
    const hidden = step === 2 ? pickHidden(words, Math.random, hard) : [];
    this.card.set({ entry, hidden, first: !this.introduced.has(step) });
    this.introduced.add(step);
    this.written.set(startTyping(words));
    this.result.set(null);
    this.next.set('');
    this.footer.changed();
    // Em De cor o texto só é exibido no fim.
    if (step !== 3) this.usage.viewed(entry.verse.source);
    if (words.length === 0) this.complete(); // só sinais: não há o que escrever
  }

  /** Deixa a palavra pedida no meio do que se vê; sem nenhuma, mostra o começo. */
  private scrollToCurrent(): void {
    const body = this.body().nativeElement;
    const word = body.querySelector('[aria-current]');
    if (!word) {
      body.scrollTop = 0;
      return;
    }
    const outer = body.getBoundingClientRect();
    const inner = word.getBoundingClientRect();
    body.scrollTop += inner.top - outer.top - (outer.height - inner.height) / 2;
  }
}
