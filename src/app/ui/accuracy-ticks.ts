import { Component, computed, input } from '@angular/core';
import { percent } from '../core/evolution';

const MAX_TICKS = 30;
const HEIGHT = 96; // de uma tentativa sem erros
const MIN_HEIGHT = 12;
const WIDTH = 4;
const PITCH = 11; // 30 marcas cabem em 375 px
const OLDEST = 0.35; // opacidade da primeira; as outras clareiam até a última

/** A precisão de cada tentativa, uma marca vertical por vez, na linguagem do anel e do arco. */
@Component({
  selector: 'app-accuracy-ticks',
  template: `
    <svg
      role="img"
      [attr.aria-label]="label()"
      [attr.width]="width()"
      [attr.height]="height"
      [attr.viewBox]="'0 0 ' + width() + ' ' + height"
    >
      @for (tick of ticks(); track $index) {
        <line
          [class.last]="$last"
          [attr.x1]="tick.x"
          [attr.x2]="tick.x"
          [attr.y1]="tick.bottom"
          [attr.y2]="tick.top"
          [attr.stroke-width]="stroke"
          [style.opacity]="tick.opacity"
        />
      }
    </svg>
  `,
  styles: `
    :host {
      display: flex;
      flex: none;
      justify-content: center;
    }
    svg {
      display: block;
      max-width: 100%;
    }
    line {
      stroke: var(--tick-start);
      stroke-linecap: round;
    }
    .last {
      stroke: var(--tick-end);
    }
  `,
})
export class AccuracyTicks {
  /** De 0 a 1, da mais antiga à mais recente; só as 30 últimas aparecem. */
  readonly values = input.required<number[]>();

  protected readonly height = HEIGHT;
  protected readonly stroke = WIDTH;

  private readonly shown = computed(() => this.values().slice(-MAX_TICKS));

  protected readonly width = computed(() => Math.max(0, this.shown().length - 1) * PITCH + WIDTH);

  protected readonly ticks = computed(() => {
    const shown = this.shown();
    const last = shown.length - 1;
    // As pontas redondas somam meia espessura em cada lado.
    return shown.map((value, i) => ({
      x: i * PITCH + WIDTH / 2,
      bottom: HEIGHT - WIDTH / 2,
      top: HEIGHT - Math.max(MIN_HEIGHT, value * HEIGHT) + WIDTH / 2,
      opacity: i === last ? 1 : OLDEST + (0.8 - OLDEST) * (i / last),
    }));
  });

  protected readonly label = computed(() => {
    const shown = this.shown();
    const count = shown.length;
    if (count === 0) return null;
    const subject =
      this.values().length > count
        ? `das ${count} últimas tentativas`
        : `de ${count} ${count === 1 ? 'tentativa' : 'tentativas'}`;
    const [low, high] = [Math.min(...shown), Math.max(...shown)].map(percent);
    const range =
      count === 1
        ? low
        : low === high
          ? `${low} em todas`
          : `${low} a ${high}, a última com ${percent(shown[count - 1])}`;
    return `Gráfico ${subject} em Completar e De cor: precisão de ${range}`;
  });
}
