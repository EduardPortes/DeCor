import { Component, computed, input } from '@angular/core';

interface Shape {
  viewBox: string;
  first: number; // ângulo da primeira marca, em graus
  last: number;
  inner: number; // raio onde as marcas começam
  off: number; // raio onde terminam as apagadas
  lit: number; // raio onde terminam as acesas
}

const ROUND: Shape = {
  viewBox: '-178 -190 356 136',
  first: 158,
  last: 22,
  inner: 156,
  off: 178,
  lit: 190,
};
/** Mais aberto e baixo, para quando o teclado ocupa metade da tela. */
const FLAT: Shape = {
  viewBox: '-168 -402 336 58',
  first: 114,
  last: 66,
  inner: 378,
  off: 392,
  lit: 400,
};
const MAX_WIDTH = 5;
/** Parte do arco entre duas marcas, no máximo: poucas ficam juntas no alto, e não nas pontas. */
const MAX_GAP = 1 / 4;

/** Arco com uma marca por palavra. O que for projetado fica sob o alto do arco. */
@Component({
  selector: 'app-word-arc',
  host: { '[class.flat]': 'flat()', '[class.bare]': 'bare()' },
  template: `
    @if (!bare()) {
      <svg [attr.viewBox]="shape().viewBox" aria-hidden="true">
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
            />
          </svg:g>
        }
      </svg>
    }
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
    .under {
      position: absolute;
      top: 62%;
      right: 0;
      left: 0;
      transform: translateY(-50%);
      text-align: center;
    }
    /* Baixo demais para guardar o texto: ele começa dentro do arco e segue para baixo. */
    :host(.flat) .under {
      position: static;
      margin-top: -24px;
      transform: none;
    }
    :host(.bare) .under {
      position: static;
      margin: 0;
      transform: none;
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

  readonly flat = input(false);
  /** Só o texto, quando nem o arco baixo cabe. */
  readonly bare = input(false);

  protected readonly shape = computed(() => (this.flat() ? FLAT : ROUND));

  protected readonly ticks = computed(() => {
    const lit = this.lit();
    const { first, last, inner, off, lit: outer } = this.shape();
    const gaps = lit.length - 1;
    const span = first - last;
    const step = gaps > 0 ? Math.min(span / gaps, span * MAX_GAP) : 0;
    const start = (first + last + step * gaps) / 2;
    // Metade do espaço entre marcas, medido onde elas ficam mais juntas.
    const width = gaps > 0 ? Math.min(MAX_WIDTH, (inner * step * Math.PI) / 360) : MAX_WIDTH;

    return lit.map((on, i) => {
      const angle = ((start - i * step) * Math.PI) / 180;
      const x = (radius: number) => Math.cos(angle) * radius;
      const y = (radius: number) => -Math.sin(angle) * radius;
      // As pontas redondas somam meia espessura em cada lado.
      return {
        lit: on,
        width,
        x1: x(inner + width / 2),
        y1: y(inner + width / 2),
        onX: x(outer - width / 2),
        onY: y(outer - width / 2),
        offX: x(off - width / 2),
        offY: y(off - width / 2),
      };
    });
  });
}
