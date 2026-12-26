import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TabBar } from '../../ui/tab-bar';
import { TickRing } from '../../ui/tick-ring';
import { Today } from '../../use-cases/today';
import { Verses } from '../../use-cases/verses';

interface View {
  remaining: number;
  next: string; // referência do próximo, ou o nome do exercício que pergunta por ela
  empty: boolean; // nenhum versículo guardado
  progress: number; // parte do dia já feita, de 0 a 1
}

@Component({
  selector: 'app-today',
  imports: [TabBar, TickRing],
  host: { class: 'screen glow', '(document:visibilitychange)': 'onVisibilityChange()' },
  template: `
    <header class="bar">
      <h1>Hoje</h1>
      <button type="button" class="icon" aria-label="Adicionar versículo" (click)="add()">
        <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M9 1v16M1 9h16" /></svg>
      </button>
    </header>

    <main class="body">
      <div class="center">
        @if (failed()) {
          <p role="alert">Não consegui carregar. Tente de novo.</p>
        } @else if (view(); as view) {
          <app-tick-ring [value]="view.progress">
            @if (view.remaining > 0) {
              <p class="count">{{ view.remaining }}</p>
              <p class="muted">para revisar</p>
            } @else if (!view.empty) {
              <p class="done">Tudo em dia</p>
            }
          </app-tick-ring>
          @if (view.remaining > 0) {
            <p class="next">{{ view.next }}</p>
            <p class="muted">é o próximo</p>
          }
        }
      </div>
    </main>

    <footer class="actions">
      @if (failed()) {
        <button type="button" class="primary" (click)="load()">Tentar de novo</button>
      } @else if (view(); as view) {
        @if (view.remaining > 0) {
          <button type="button" class="primary" (click)="start()">Começar</button>
        } @else if (view.empty) {
          <button type="button" class="primary" (click)="add()">Escolha o que memorizar</button>
        }
      }
    </footer>

    <app-tab-bar />
  `,
  styles: `
    /* Brilho atrás do anel. */
    :host {
      --glow-top: 42%;
    }
    h1 {
      font-size: 1.75rem;
      font-weight: 700;
    }
    .count {
      font-size: 6.5rem;
      font-weight: 700;
      line-height: 1.1;
    }
    .done {
      font-size: 1.75rem;
      font-weight: 600;
    }
    .next {
      margin-top: 1.5rem;
      font-size: 1.375rem;
      font-weight: 600;
    }
  `,
})
export class TodayScreen {
  private readonly today = inject(Today);
  private readonly verses = inject(Verses);
  private readonly router = inject(Router);

  protected readonly view = signal<View | null>(null);
  protected readonly failed = signal(false);

  /** Número da carga mais recente; a resposta de uma anterior é descartada. */
  private latest = 0;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    const request = ++this.latest;
    this.failed.set(false);
    try {
      const [{ remaining, doneToday, next, exercise }, entries] = await Promise.all([
        this.today.summary(new Date()),
        this.verses.list(),
      ]);
      if (request !== this.latest) return;

      const empty = entries.length === 0;
      this.view.set({
        remaining,
        next: exercise === 'place' ? 'Onde está?' : (next?.verse.reference ?? ''),
        empty,
        // Sem nada a revisar, o anel fecha; sem versículos, fica apagado.
        progress: empty ? 0 : remaining === 0 ? 1 : doneToday / (doneToday + remaining),
      });
    } catch {
      if (request === this.latest) this.failed.set(true);
    }
  }

  /** O app pode ter ficado aberto de um dia para o outro. */
  protected onVisibilityChange(): void {
    if (document.visibilityState === 'visible') void this.load();
  }

  protected start(): void {
    void this.router.navigateByUrl('/revisao');
  }

  protected add(): void {
    void this.router.navigateByUrl('/pacotes');
  }
}
