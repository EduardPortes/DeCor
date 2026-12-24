import { Component, computed, input } from '@angular/core';

const TICKS = 60;
const INNER = 129;
const OUTER_LIT = 157;
const OUTER_OFF = 150;
const WIDTH = 4;

/** Anel de progresso. O que for projetado dentro dele fica no centro. */
@Component({
  selector: 'app-tick-ring',
  template: `
    <svg viewBox="-157 -157 314 314" aria-hidden="true">
      @for (tick of ticks(); track $index) {
        <line
          [class.lit]="tick.lit"
          [attr.x1]="tick.x1"
          [attr.y1]="tick.y1"
          [attr.x2]="tick.x2"
          [attr.y2]="tick.y2"
          [attr.stroke-width]="width"
          [style.--mix]="tick.mix"
        />
      }
    </svg>
    <div class="centre"><ng-content /></div>
  `,
  styles: `
    :host {
      display: block;
      position: relative;
      width: min(314px, 100%);
      margin: 0 auto;
    }
    svg {
      display: block;
      width: 100%;
    }
    line {
      stroke: var(--tick-off);
      stroke-linecap: round;
    }
    line.lit {
      stroke: color-mix(in srgb, var(--tick-end) var(--mix), var(--tick-start));
    }
    .centre {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
    }
  `,
})
export class TickRing {
  /** Parte acesa, de 0 a 1. */
  readonly value = input.required<number>();

  protected readonly width = WIDTH;

  protected readonly ticks = computed(() => {
    const count = Math.round(Math.min(1, Math.max(0, this.value() || 0)) * TICKS);
    return Array.from({ length: TICKS }, (_, i) => {
      const angle = (i / TICKS) * 2 * Math.PI; // a partir do topo, em sentido horário
      const lit = i < count;
      // As pontas redondas somam meia espessura em cada lado.
      const start = INNER + WIDTH / 2;
      const end = (lit ? OUTER_LIT : OUTER_OFF) - WIDTH / 2;
      return {
        lit,
        x1: Math.sin(angle) * start,
        y1: -Math.cos(angle) * start,
        x2: Math.sin(angle) * end,
        y2: -Math.cos(angle) * end,
        mix: `${Math.round((1 - Math.cos(angle)) * 50)}%`, // claro embaixo
      };
    });
  });
}
