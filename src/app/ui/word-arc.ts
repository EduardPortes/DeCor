import { Component, computed, input } from '@angular/core';

const FIRST_ANGLE = 158;
const LAST_ANGLE = 22;
const OUTER_LIT = 190;
const OUTER_OFF = 178;
const INNER = 156;
const MAX_WIDTH = 5;
/** Atraso da última marca; com os 150 ms da transição, acende tudo em 400 ms. */
const SPREAD_MS = 250;

/** Arco com uma marca por palavra. O que for projetado fica sob o alto do arco. */
@Component({
  selector: 'app-word-arc',
  template: `
    <svg viewBox="-178 -190 356 136" aria-hidden="true">
      @for (tick of ticks(); track $index) {
        <svg:g class="tick" [class.lit]="tick.lit">
          <svg:line
            class="off"
            [attr.x1]="tick.x1"
            [attr.y1]="tick.y1"
            [attr.x2]="tick.offX"
            [attr.y2]="tick.offY"
            [attr.stroke-width]="tick.width"
          />
          <svg:line
            class="on"
            [attr.x1]="tick.x1"
            [attr.y1]="tick.y1"
            [attr.x2]="tick.onX"
            [attr.y2]="tick.onY"
            [attr.stroke-width]="tick.width"
            [style.transition-delay]="tick.delay"
          />
        </svg:g>
      }
    </svg>
    <div class="under"><ng-content /></div>
  `,
  styles: `
    :host {
      display: block;
      position: relative;
      flex: none;
      align-self: center;
      width: min(356px, 100vw - 16px);
    }
    svg {
      display: block;
      width: 100%;
    }
    line {
      stroke-linecap: round;
      transition: opacity 150ms;
    }
    .off {
      stroke: var(--arc-off);
    }
    .on {
      stroke: var(--arc-on);
      opacity: 0;
    }
    .lit .on {
      opacity: 1;
    }
    .lit .off {
      opacity: 0;
    }
    .under {
      position: absolute;
      top: 62%;
      right: 0;
      left: 0;
      transform: translateY(-50%);
      text-align: center;
    }
    @media (prefers-reduced-motion: reduce) {
      line {
        transition: none;
      }
    }
  `,
})
export class WordArc {
  /** Uma por palavra, na ordem de leitura. */
  readonly lit = input.required<boolean[]>();

  protected readonly ticks = computed(() => {
    const lit = this.lit();
    const gaps = lit.length - 1;
    const step = gaps > 0 ? (FIRST_ANGLE - LAST_ANGLE) / gaps : 0;
    // Metade do espaço entre marcas, medido onde elas ficam mais juntas.
    const width = gaps > 0 ? Math.min(MAX_WIDTH, (INNER * step * Math.PI) / 360) : MAX_WIDTH;

    return lit.map((on, i) => {
      const angle = ((gaps > 0 ? FIRST_ANGLE - i * step : 90) * Math.PI) / 180;
      const x = (radius: number) => Math.cos(angle) * radius;
      const y = (radius: number) => -Math.sin(angle) * radius;
      // As pontas redondas somam meia espessura em cada lado.
      return {
        lit: on,
        width,
        x1: x(INNER + width / 2),
        y1: y(INNER + width / 2),
        onX: x(OUTER_LIT - width / 2),
        onY: y(OUTER_LIT - width / 2),
        offX: x(OUTER_OFF - width / 2),
        offY: y(OUTER_OFF - width / 2),
        delay: on && gaps > 0 ? `${Math.round((i * SPREAD_MS) / gaps)}ms` : '0ms',
      };
    });
  });
}
