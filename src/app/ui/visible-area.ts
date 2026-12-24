import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';

const SHORT = 560;
/** Barras do navegador cobrem menos que isto; o teclado, mais. */
const KEYBOARD = 0.8;

/**
 * A parte da tela que o teclado não cobre. No iPhone o teclado não muda a altura da página: só o
 * `visualViewport` encolhe e, às vezes, desce.
 */
@Injectable()
export class VisibleArea {
  private readonly viewport = window.visualViewport ?? null;

  /** `null` quando o navegador não informa. */
  readonly height = signal<number | null>(null);
  readonly top = signal(0);
  /** O teclado está aberto; `null` quando o navegador não informa. */
  readonly keyboard = signal<boolean | null>(null);
  /** Falta altura para o arco inteiro. */
  readonly short = computed(
    () => this.keyboard() === true || (this.height() ?? window.innerHeight) < SHORT,
  );

  constructor() {
    const measure = () => this.measure();
    const source: EventTarget = this.viewport ?? window;
    source.addEventListener('resize', measure);
    source.addEventListener('scroll', measure);
    inject(DestroyRef).onDestroy(() => {
      source.removeEventListener('resize', measure);
      source.removeEventListener('scroll', measure);
    });
    measure();
  }

  private measure(): void {
    const viewport = this.viewport;
    if (viewport) {
      // Com zoom de pinça a área também encolhe, mas a tela deve continuar do mesmo tamanho.
      const zoomed = viewport.scale > 1.01;
      const height = viewport.height * viewport.scale;
      this.height.set(height);
      this.keyboard.set(height < fullHeight() * KEYBOARD);
      this.top.set(zoomed ? 0 : viewport.offsetTop);
    }
  }
}

/** A altura da página, que o teclado não muda no iPhone. */
function fullHeight(): number {
  return Math.max(window.innerHeight, document.documentElement.clientHeight);
}
