import { DestroyRef, inject, Injectable, signal } from '@angular/core';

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
  readonly short = signal(false);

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
      this.height.set(viewport.height * viewport.scale);
      this.top.set(zoomed ? 0 : viewport.offsetTop);
    }
    this.short.set((this.height() ?? window.innerHeight) < 560);
  }
}
