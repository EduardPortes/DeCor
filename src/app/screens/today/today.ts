import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Today } from '../../use-cases/today';
import { Verses } from '../../use-cases/verses';

interface View {
  remaining: number;
  next: string | null; // referência do próximo
  empty: boolean; // nenhum versículo guardado
}

@Component({
  selector: 'app-today',
  host: { class: 'screen', '(document:visibilitychange)': 'onVisibilityChange()' },
  template: `
    <header class="bar">
      <h1>Hoje</h1>
      <button type="button" class="icon" aria-label="Adicionar versículo" (click)="add()">+</button>
    </header>

    <main class="body">
      <div class="center">
        @if (failed()) {
          <p role="alert">Não consegui carregar. Tente de novo.</p>
        } @else if (view(); as view) {
          @if (view.remaining > 0) {
            <p class="count">{{ view.remaining }}</p>
            <p class="muted">para revisar</p>
            <p class="next">{{ view.next }}</p>
            <p class="muted">é o próximo</p>
          } @else if (!view.empty) {
            <p class="next">Tudo em dia</p>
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
  `,
  styles: `
    .count {
      font-size: 7rem;
      font-weight: 700;
      line-height: 1;
    }
    .next {
      margin-top: 2rem;
      font-size: 1.5rem;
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

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.failed.set(false);
    try {
      const [{ remaining, next }, entries] = await Promise.all([
        this.today.summary(new Date()),
        this.verses.list(),
      ]);
      this.view.set({
        remaining,
        next: next?.verse.reference ?? null,
        empty: entries.length === 0,
      });
    } catch {
      this.failed.set(true);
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
    void this.router.navigateByUrl('/adicionar');
  }
}
