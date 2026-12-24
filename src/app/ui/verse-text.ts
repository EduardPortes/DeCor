import { Component, computed, input } from '@angular/core';
import { Step } from '../core/model';
import { Word } from '../core/words';

/** Até onde o versículo já foi escrito. */
export interface Writing {
  step: Step;
  hidden: boolean[]; // as lacunas do passo 2
  position: number; // a palavra pedida agora
  missed: ReadonlySet<number>;
  retry: boolean; // a palavra pedida já teve uma letra errada
}

interface Part {
  lead: string;
  core: string;
  trail: string;
  /** Largura da lacuna em `em`; `null` quando a palavra está à vista. */
  gap: number | null;
  written: boolean;
  current: boolean;
  missed: boolean;
}

/** A lacuna do passo 3 é sempre igual, para não contar o tamanho da palavra. */
const BLOCK = 2.4;

/** O versículo como o passo pede. O que está escondido não chega ao HTML. */
@Component({
  selector: 'app-verse-text',
  host: { '[style.--size]': 'size()', '[class.unfinished]': 'unfinished()' },
  // Um espaço a mais aqui separaria a pontuação da palavra.
  // prettier-ignore
  template: `@for (part of parts(); track $index) {<span class="word" [class.later]="!part.written"
    [class.current]="part.current" [class.missed]="part.missed"
    [class.shake]="part.current && writing()?.retry" [attr.aria-current]="part.current || null"
  >{{ part.lead }}@if (part.gap !== null) {<span
    class="gap" role="img" aria-label="palavra escondida" [style.width.em]="part.gap"
  ></span>} @else {<span class="core">{{ part.core }}</span>}{{ part.trail }}</span>&ngsp;}`,
  styles: `
    :host {
      display: block;
      font-size: calc(var(--size) * var(--verse-scale, 1));
      font-weight: 600;
      line-height: 1.4;
      text-align: center;
      overflow-wrap: anywhere;
    }
    .word {
      display: inline-block;
      transition: color 150ms;
    }
    .later {
      color: var(--text-dim);
    }
    .current {
      color: var(--arc-on);
    }
    /* O sublinhado distingue o erro também para quem não vê a diferença de cor. */
    .missed .core {
      color: var(--tick-start);
      text-decoration: underline dotted 0.09em;
      text-underline-offset: 0.2em;
    }
    /* Enquanto se escreve, só a palavra pedida é verde-água. */
    :host(.unfinished) .missed .core {
      color: var(--text-dim);
    }
    .gap {
      display: inline-block;
      height: 1.05em;
      vertical-align: text-bottom;
      border: 1px solid var(--gap-border);
      border-radius: 0.3em;
      background: var(--gap);
    }
    .current .gap {
      border-color: var(--arc-on);
    }
    .shake {
      animation: shake 300ms;
    }
    @keyframes shake {
      20%,
      60% {
        transform: translateX(-0.15em);
      }
      40%,
      80% {
        transform: translateX(0.15em);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .word {
        transition: none;
      }
      .shake {
        animation: none;
      }
    }
  `,
})
export class VerseText {
  readonly words = input.required<Word[]>();
  /** Sem isto, o texto inteiro, só para ler. */
  readonly writing = input<Writing | null>(null);

  /** Menor quanto mais longo o versículo. */
  protected readonly size = computed(() => {
    const count = this.words().length;
    return count <= 20 ? '2rem' : count <= 40 ? '1.625rem' : '1.3125rem';
  });

  protected readonly unfinished = computed(() => {
    const writing = this.writing();
    return writing !== null && writing.position < this.words().length;
  });

  protected readonly parts = computed<Part[]>(() => {
    const words = this.words();
    const writing = this.writing();
    const position = writing?.position ?? words.length;
    const step = writing?.step ?? 1;
    // Em De cor, nada depois da palavra pedida: nem quantas são.
    const shown = step === 3 ? words.slice(0, position + 1) : words;

    return shown.map(({ lead, core, trail }, i) => {
      const state = {
        written: i < position,
        current: i === position,
        missed: i < position && !!writing?.missed.has(i),
      };
      if (state.written || step === 1 || (step === 2 && !writing?.hidden[i])) {
        return { ...state, lead, core, trail, gap: null };
      }
      if (step === 3) return { ...state, lead: '', core: '', trail: '', gap: BLOCK };
      const letters = [...core.normalize('NFC')].length;
      return { ...state, lead, core: '', trail, gap: letters * 0.6 };
    });
  });
}
