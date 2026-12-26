import {
  afterRenderEffect,
  ChangeDetectorRef,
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
import { Answer, Entry, PlaceAttempt, Step } from '../../core/model';
import { askableReference, Exercise, ratePlace } from '../../core/place';
import { formatReference, Reference } from '../../core/reference';
import { finished, forget, rate, startTyping, typeLetter, Typing } from '../../core/typing';
import { pickHidden, splitWords } from '../../core/words';
import { LetterInput } from '../../ui/letter-input';
import { Place, PlaceForm, PlacePart } from '../../ui/place-form';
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
  exercise: Exercise;
  reference: Reference | null; // null = nunca é perguntada
  hidden: boolean[];
  first: boolean; // a primeira deste passo nesta visita: a legenda explica o que fazer
}

/**
 * Copiar a referência (`copy`), escrever o texto (`text`) e dizer a referência sem vê-la (`place`).
 * Ao aprender, um versículo passa por todos; em De cor, só por `text`; em "Onde está?", só por
 * `place`.
 */
type Phase = 'copy' | 'text' | 'place' | 'result';

/** O exercício feito até o fim. `save` pode ser repetido se a gravação falhar. */
interface Result {
  answer: Answer;
  save: () => Promise<{ next: string }>;
}

const PARTS: readonly PlacePart[] = ['book', 'chapter', 'verse'];
const PART_NAMES: Record<PlacePart, string> = {
  book: 'o livro',
  chapter: 'o capítulo',
  verse: 'o versículo',
};
/** Altura visível em que não cabem o arco, o texto e o formulário. */
const CRAMPED = 420;
const UNKNOWN: Place = { book: '', chapter: 0, verse: 0 }; // "Não lembro"

@Component({
  selector: 'app-review',
  imports: [LetterInput, PlaceForm, VerseText, WordArc],
  providers: [ReviewSession, VisibleArea],
  host: {
    class: 'screen',
    '[class.good]': 'good()',
    '[class.short]': 'area.short()',
    '[class.typing]': 'typing() || area.keyboard()',
    '[class.asking]': 'asking()',
    '[class.cramped]': 'cramped()',
    '[style.height.px]': 'area.height()',
    '[style.top.px]': 'area.top()',
    '(mousedown)': 'keepFocus($event)',
    '(focusin)': 'typing.set(isTypingTarget($event.target))',
    '(focusout)': 'typing.set(isTypingTarget($event.relatedTarget))',
    '(document:visibilitychange)': 'onVisibilityChange()',
  },
  template: `
    <header class="bar">
      <button type="button" class="icon" aria-label="Fechar" (click)="close()">✕</button>
      <h1>{{ title() }}</h1>
      <span class="icon-space"></span>
    </header>
    <app-letter-input
      [attr.aria-hidden]="asking() || null"
      (letter)="type($event)"
      (entered)="proceed()"
    />

    @if (card()) {
      <app-word-arc [lit]="lit()" [flat]="area.short()" [bare]="cramped()">
        <div class="caption" role="status">
          <p class="spoken">{{ spoken() }}</p>
          <p>{{ caption() }}</p>
          @if (phase() === 'result') {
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
          @if (answer(); as answer) {
            <div class="answer" [class.small]="card()?.exercise === 'text' && phase() === 'result'">
              @if (answer.main) {
                <p class="main">{{ answer.main }}</p>
              }
              @if (answer.detail) {
                <p class="detail">{{ answer.detail }}</p>
              }
            </div>
          }
          @if (phase() !== 'copy') {
            <app-verse-text [words]="written().words" [writing]="writing()" />
          }
        }
      </div>
    </main>

    <footer class="actions">
      @if (saveFailed()) {
        <p role="alert">Não consegui salvar. Tente de novo.</p>
      }
      @if (loadFailed()) {
        <button type="button" class="primary" (click)="load()">Tentar de novo</button>
      } @else if (asking()) {
        <app-place-form
          [skippable]="phase() === 'place'"
          [wrong]="wrongParts()"
          (input)="startPlaceClock()"
          (given)="check($event)"
          (skipped)="skipPlace()"
        />
      } @else if (phase() === 'result') {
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
    .answer {
      margin-bottom: 1.25rem;
      text-wrap: balance;
    }
    .answer .main {
      font-size: 2.25rem;
      font-weight: 700;
      line-height: 1.2;
    }
    .answer.small .main {
      font-size: 1.25rem;
      font-weight: 600;
    }
    .answer .detail {
      margin-top: 4px;
      color: rgb(243 248 247 / 75%);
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
    /* O formulário ocupa mais que um botão: o texto cede o tamanho, não o lugar. */
    :host(.asking.short) {
      --verse-scale: 0.7;
      --form-gap: 4px;
      --button-height: 48px;
    }
    :host(.short) .answer .main {
      font-size: 1.75rem;
    }
    :host(.short) .answer.small .main {
      font-size: 1.125rem;
    }
    :host(.cramped) {
      --field-height: 48px;
    }
    :host(.cramped) .caption {
      min-height: 0;
      font-size: 0.9375rem;
    }
    :host(.cramped) .caption p {
      max-width: none;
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
  private readonly changes = inject(ChangeDetectorRef);
  protected readonly area = inject(VisibleArea);

  private readonly field = viewChild.required(LetterInput);
  private readonly placeForm = viewChild(PlaceForm);
  private readonly skip = viewChild<ElementRef<HTMLButtonElement>>('skip');
  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');

  protected readonly card = signal<Card | null>(null);
  protected readonly phase = signal<Phase>('text');
  protected readonly written = signal<Typing>(startTyping([]));
  /** A referência respondida por último neste cartão, também a copiada. */
  private readonly given = signal<Place | null>(null);
  private readonly result = signal<Result | null>(null);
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
  /** A referência dita ao aprender que ainda não foi gravada. */
  private note: { place: PlaceAttempt; at: Date } | null = null;
  private leaving = false;

  private readonly missed = computed(
    () => new Set(this.written().misses.map(({ index }) => index)),
  );

  /** Pede a referência agora. */
  protected readonly asking = computed(() => {
    const phase = this.phase();
    return this.card() !== null && (phase === 'copy' || phase === 'place');
  });

  /** Com o formulário e o teclado em uma tela pequena, o arco tomaria o lugar do texto. */
  protected readonly cramped = computed(
    () => this.asking() && (this.area.height() ?? window.innerHeight) < CRAMPED,
  );

  /** Sem a referência enquanto ela é a resposta. */
  protected readonly title = computed(() => {
    const card = this.card();
    if (!card) return '';
    if (this.phase() === 'copy') return 'Onde fica?';
    if (this.phase() === 'place' || card.exercise === 'place') return 'Onde está?';
    return card.entry.verse.reference;
  });

  /** As partes diferentes da referência certa. */
  protected readonly wrongParts = computed<PlacePart[]>(() => {
    const reference = this.card()?.reference;
    const given = this.given();
    if (!reference || !given) return [];
    const right: Place = { ...reference, verse: reference.from };
    return PARTS.filter((part) => given[part] !== right[part]);
  });

  /** A referência em destaque: para copiar ou, no resultado, para comparar com a resposta. */
  protected readonly answer = computed<{ main: string; detail: string } | null>(() => {
    const card = this.card();
    if (!card) return null;
    const { reference } = card.entry.verse;
    if (this.phase() === 'copy') return { main: reference, detail: '' };
    const given = this.given();
    if (this.phase() !== 'result' || !given) return null;

    const right = this.wrongParts().length === 0;
    const { book, chapter, verse } = given;
    const said = right || !book ? '' : formatReference({ book, chapter, from: verse, to: verse });
    const detail = said && `Você respondeu ${said}`;
    if (card.exercise === 'place') return { main: reference, detail };
    // O título já mostra a referência: só o erro a repete.
    return right
      ? { main: '', detail: 'Você lembrou a referência' }
      : { main: `A referência é ${reference}`, detail };
  });

  protected readonly writing = computed<Writing | null>(() => {
    const card = this.card();
    if (!card || this.asking() || card.exercise === 'place') return null;
    const { position, tried } = this.written();
    return {
      step: card.entry.progress.step,
      hidden: card.hidden,
      position,
      missed: this.missed(),
      retry: tried !== '',
    };
  });

  /**
   * Uma marca por palavra ou, na referência, por parte: acesa quando ela foi acertada. Só
   * booleanos, sem o texto.
   */
  protected readonly lit = computed(() => {
    if (this.asking() || this.card()?.exercise === 'place') {
      return PARTS.map((part) => this.given() !== null && !this.wrongParts().includes(part));
    }
    const { words, position } = this.written();
    return words.map((_, i) => i < position && !this.missed().has(i));
  });

  /** Só para o leitor de tela: a palavra que acabou de errar ou a referência, já à vista. */
  protected readonly spoken = computed(() => {
    if (this.asking()) return '';
    if (this.answer()) return `A referência é ${this.card()!.entry.verse.reference}.`;
    const { misses, position, tried } = this.written();
    const last = misses.at(-1);
    // Com "Quase", a frase pareceria falar da palavra seguinte.
    return !tried && last?.index === position - 1 ? `${last.word}, errada.` : '';
  });

  protected readonly good = computed(() => {
    const result = this.result();
    return this.phase() === 'result' && result !== null && result.answer !== 'forgot';
  });

  protected readonly caption = computed(() => {
    const card = this.card();
    if (!card) return '';
    if (this.asking() || card.exercise === 'place') return this.placeCaption(card);
    const { words, position, tried, misses } = this.written();
    const total = words.length;
    if (this.phase() === 'result') return `Você acertou ${total - misses.length} de ${total}`;
    if (tried) return 'Quase. Tente de novo.';
    if (position === 0 && card.first) {
      return `${STEP_NAMES[card.entry.progress.step]}: digite a primeira letra de cada palavra`;
    }
    return `${position} de ${total} ${total === 1 ? 'palavra' : 'palavras'}`;
  });

  constructor() {
    afterRenderEffect(() => {
      this.phase();
      // Só a palavra pedida acompanha o teclado; um texto só para ler fica onde a pessoa o deixou.
      if (this.writing()) this.area.height();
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
    if (!this.card() || this.phase() !== 'text') return;
    // Já aberto ou ainda subindo; sem como saber, basta o foco.
    if (this.typing() && (this.area.keyboard() !== false || !this.footer.ready())) return;
    this.field().blur(); // o foco pode ter ficado no campo com o teclado já fechado
    this.field().focus();
    this.footer.changed(); // "Não lembro" toma o lugar de "Escrever"
  }

  protected type(letter: string): void {
    if (!this.card() || this.phase() !== 'text') return;
    const { state } = typeLetter(this.written(), letter);
    if (state !== this.written()) this.update(state);
  }

  /** "Não lembro". */
  protected skipWord(): void {
    if (this.phase() !== 'text' || !this.footer.ready()) return;
    this.field().focus();
    this.footer.changed();
    this.update(forget(this.written()));
  }

  /** "Conferir": ao copiar, segue só quando está certa; sem vê-la, vale o que foi dito. */
  protected check(given: Place): void {
    if (this.phase() !== 'copy') return this.answerPlace(given);
    this.given.set(given);
    const [wrong] = this.wrongParts();
    if (wrong) {
      this.placeForm()?.focus(wrong);
    } else {
      this.field().focus(); // dentro do toque, para o teclado continuar aberto
      this.startText();
    }
  }

  /** "Não lembro", na referência. */
  protected skipPlace(): void {
    if (this.footer.ready()) this.answerPlace(UNKNOWN);
  }

  /** Conta o tempo desde a primeira tecla, como no texto. Copiar não é medido. */
  protected startPlaceClock(): void {
    if (this.phase() === 'place') this.stopwatch.start();
  }

  /** O botão branco do resultado, também pela tecla de retorno do teclado. */
  protected async proceed(): Promise<void> {
    if (this.phase() !== 'result' || this.leaving || !this.footer.ready()) return;
    if (this.saveFailed()) return this.save();

    if (!this.isLast()) this.field().focus(); // antes de esperar: ainda dentro do toque
    this.leaving = true;
    try {
      await this.saving;
      if (this.saveFailed()) return;
      this.saveNote(); // se falhou antes, uma última vez, sem esperar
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

  /**
   * Sem o mousedown, tocar na tela não tira o foco do campo e o teclado continua aberto. Os campos
   * da referência precisam dele.
   */
  protected keepFocus(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
  }

  /** O tempo com o app fora da tela não conta, e o iPhone fecha o teclado ao sair. */
  protected onVisibilityChange(): void {
    if (document.visibilityState === 'visible') {
      this.stopwatch.resume();
    } else {
      this.stopwatch.pause();
      this.field().blur();
      this.placeForm()?.blur();
    }
  }

  private placeCaption({ reference }: Card): string {
    const wrong = this.wrongParts();
    if (this.phase() === 'result') return `Você acertou ${PARTS.length - wrong.length} de 3`;
    if (wrong.length > 0) return `Quase. Confira ${listParts(wrong)}.`;
    const isRange = reference !== null && reference.to > reference.from;
    return `Escreva livro, capítulo e ${isRange ? 'o primeiro versículo' : 'versículo'}`;
  }

  private startText(): void {
    this.given.set(null);
    this.phase.set('text');
    this.footer.changed();
    const { verse, progress } = this.card()!.entry;
    // Em De cor o texto só é exibido no fim.
    if (progress.step !== 3) this.usage.viewed(verse.source);
    if (this.written().words.length === 0) this.complete(); // só sinais: não há o que escrever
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
    const at = new Date();
    this.result.set({ answer, save: () => this.session.finish(attempt, at) });

    const { entry, reference } = this.card()!;
    // Em De cor o texto inteiro só aparece agora.
    if (entry.progress.step === 3) this.usage.viewed(entry.verse.source);
    this.save(); // já: sair durante a referência não pode perder o texto
    if (entry.progress.step === 3 || !reference) this.phase.set('result');
    else {
      this.ask('place');
      this.placeForm()?.ignoreTyping(); // quem digitava ainda não viu que o texto acabou
    }
  }

  /** Mostra o formulário já com o cursor no Livro, se o teclado estiver aberto. */
  private ask(phase: 'copy' | 'place'): void {
    this.given.set(null);
    this.phase.set(phase);
    this.footer.changed();
    if (!this.typing()) return;
    this.changes.detectChanges(); // o foco precisa ir na mesma tecla ou toque
    this.placeForm()?.focus();
  }

  private answerPlace(given: Place): void {
    const card = this.card();
    if (!card || this.phase() !== 'place') return;
    const at = new Date();
    const learning = card.exercise === 'text';
    const place: PlaceAttempt = { ...given, seconds: this.stopwatch.stop(), learning };
    this.given.set(given);
    if (this.placeForm()?.hasFocus()) this.field().focus(); // o formulário vai sair da tela
    this.phase.set('result');

    if (learning) {
      this.footer.changed();
      if (this.saveFailed()) this.save(); // o texto, que não tinha sido gravado
      this.note = { place, at };
      this.saveNote();
    } else {
      const answer = ratePlace(card.reference!, given);
      this.result.set({ answer, save: () => this.session.finishPlace(place, at) });
      this.save();
    }
  }

  /** Só um registro: uma falha aqui não prende ninguém. */
  private saveNote(): void {
    const note = this.note;
    const card = this.card();
    if (!note) return;
    this.note = null;
    this.session.notePlace(note.place, note.at).catch(() => {
      if (this.card() === card) this.note = note; // em outro versículo já não serve
    });
  }

  private save(): void {
    const { answer, save } = this.result()!;
    const { step } = this.card()!.entry.progress;
    this.saveFailed.set(false);
    this.footer.changed();
    this.saving = save().then(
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

    const exercise = this.session.exercise()!;
    const reference = askableReference(entry.verse.reference);
    const words = splitWords(entry.verse.text);
    const hidden = step === 2 ? pickHidden(words, Math.random, hard) : [];
    const first = !this.introduced.has(step);
    this.card.set({ entry, exercise, reference, hidden, first });
    this.written.set(startTyping(words));
    this.result.set(null);
    this.next.set('');
    this.note = null;
    if (exercise === 'place') {
      this.usage.viewed(entry.verse.source);
      this.ask('place');
      return;
    }
    this.introduced.add(step);
    if (step !== 3 && reference) this.ask('copy');
    else this.startText();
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

/** 'o livro', 'o livro e o versículo', 'o livro, o capítulo e o versículo'. */
function listParts(parts: PlacePart[]): string {
  const names = parts.map((part) => PART_NAMES[part]);
  const last = names.pop();
  return names.length > 0 ? `${names.join(', ')} e ${last}` : `${last}`;
}
