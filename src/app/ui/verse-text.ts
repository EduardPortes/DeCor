import { Component, computed, input } from '@angular/core';
import { Step } from '../core/model';
import { firstLetter, Word } from '../core/words';

interface Part {
  before: string;
  /** Largura da lacuna em `em`; `null` quando não há lacuna. */
  gap: number | null;
  after: string;
}

/** O versículo como o passo pede. O que está escondido não chega ao HTML. */
@Component({
  selector: 'app-verse-text',
  host: { '[style.font-size]': 'size()' },
  // Um espaço a mais aqui separaria a pontuação da palavra.
  // prettier-ignore
  template: `@for (part of parts(); track $index) {<span class="word">{{ part.before }}@if (part.gap !== null) {<span
    class="gap" role="img" aria-label="palavra escondida" [style.width.em]="part.gap"
  ></span>}{{ part.after }}</span>&ngsp;}`,
  styles: `
    :host {
      display: block;
      font-weight: 600;
      line-height: 1.4;
      text-align: center;
      overflow-wrap: anywhere;
    }
    .word {
      display: inline-block;
    }
    .gap {
      display: inline-block;
      height: 1.05em;
      vertical-align: text-bottom;
      border: 1px solid var(--gap-border);
      border-radius: 0.3em;
      background: var(--gap);
    }
  `,
})
export class VerseText {
  readonly words = input.required<Word[]>();
  readonly step = input.required<Step>();
  readonly hidden = input.required<boolean[]>();
  readonly revealed = input.required<boolean>();

  /** Menor quanto mais longo o versículo. */
  protected readonly size = computed(() => {
    const count = this.words().length;
    return count <= 20 ? '2rem' : count <= 40 ? '1.625rem' : '1.3125rem';
  });

  protected readonly parts = computed<Part[]>(() => {
    const step = this.revealed() ? 1 : this.step();
    if (step === 4) return [];
    return this.words().map((word, i) => {
      const { lead, core, trail } = word;
      if (step === 3) return { before: lead + firstLetter(word), gap: null, after: trail };
      if (step === 2 && this.hidden()[i]) {
        const letters = [...core.normalize('NFC')].length;
        return { before: lead, gap: letters * 0.6, after: trail };
      }
      return { before: lead + core + trail, gap: null, after: '' };
    });
  });
}
