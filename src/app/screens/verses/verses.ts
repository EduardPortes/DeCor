import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { daysBetween, localDay } from '../../core/local-day';
import { describeDays } from '../../core/memorizer';
import { Entry, Progress, Step } from '../../core/model';
import { creditOf, Credits } from '../../ui/credits';
import { TabBar } from '../../ui/tab-bar';
import { PackCatalog, Translation } from '../../use-cases/pack-catalog';
import { Verses } from '../../use-cases/verses';

const STEPS: Record<Step, string> = { 1: 'Ler', 2: 'Completar', 3: 'Lembrar', 4: 'Recitar' };

interface Row {
  id: string;
  reference: string;
  detail: string; // tradução e nome do passo
  next: string;
  ticks: boolean[]; // acesas até o passo atual
}

@Component({
  selector: 'app-verses',
  imports: [Credits, RouterLink, TabBar],
  host: { class: 'screen', '(document:visibilitychange)': 'onVisibilityChange()' },
  template: `
    <header class="bar">
      <h1>Meus versículos</h1>
    </header>

    <main class="body list">
      @if (failed()) {
        <p class="center" role="alert">Não consegui carregar. Tente de novo.</p>
      } @else if (rows(); as rows) {
        @if (rows.length) {
          <ul>
            @for (row of rows; track row.id) {
              <li>
                <span class="ticks" aria-hidden="true">
                  @for (lit of row.ticks; track $index) {
                    <i [class.lit]="lit"></i>
                  }
                </span>
                <span class="verse">
                  <strong>{{ row.reference }}</strong>
                  <span class="muted">{{ row.detail }}</span>
                </span>
                <span class="next">{{ row.next }}</span>
              </li>
            }
          </ul>
        } @else {
          <p class="center title">Você ainda não tem versículos para memorizar.</p>
        }
        <app-credits [lines]="credits()" back="versiculos" />
      }
    </main>

    @if (failed()) {
      <footer class="actions">
        <button type="button" class="primary" (click)="load()">Tentar de novo</button>
      </footer>
    } @else if (rows()?.length === 0) {
      <footer class="actions">
        <a class="primary" routerLink="/pacotes">Escolha o que memorizar</a>
      </footer>
    }

    <app-tab-bar />
  `,
  styles: `
    :host {
      background: radial-gradient(circle 300px at 50% 36%, var(--glow), transparent);
    }
    .bar {
      min-height: 44px;
    }
    h1 {
      font-size: 1.75rem;
      font-weight: 700;
    }
    ul {
      flex: none;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      align-items: center;
      gap: 16px;
      min-height: 72px;
    }
    .ticks {
      display: flex;
      flex: none;
      gap: 5px;
    }
    .ticks i {
      width: 3px;
      height: 18px;
      border-radius: 2px;
      background: var(--tick-off);
      transform: scaleY(0.75);
    }
    .ticks .lit {
      background: var(--tick-start);
      transform: none;
    }
    .verse {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    strong {
      font-size: 1.25rem;
      font-weight: 600;
    }
    .verse .muted {
      font-size: 0.875rem;
    }
    .next {
      flex: none;
      font-size: 0.9375rem;
    }
  `,
})
export class VersesScreen {
  private readonly verses = inject(Verses);
  private readonly catalog = inject(PackCatalog);

  protected readonly rows = signal<Row[] | null>(null);
  protected readonly credits = signal<string[]>([]);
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
      const entries = await this.verses.list();
      if (request !== this.latest) return;
      entries.sort((a, b) => a.verse.createdAt.localeCompare(b.verse.createdAt));
      const today = localDay(new Date());
      this.rows.set(entries.map((entry) => toRow(entry, today)));
      this.credits.set(creditsOf(entries, []));
      // Os créditos completos podem depender da rede; a lista não espera por eles.
      const translations = await this.catalog.translations().catch(() => []);
      if (request === this.latest) this.credits.set(creditsOf(entries, translations));
    } catch {
      if (request === this.latest) this.failed.set(true);
    }
  }

  /** O app pode ter ficado aberto de um dia para o outro. */
  protected onVisibilityChange(): void {
    if (document.visibilityState === 'visible') void this.load();
  }
}

function toRow({ verse, progress }: Entry, today: string): Row {
  const step = STEPS[progress.step];
  return {
    id: verse.id,
    reference: verse.reference,
    detail: verse.translation ? `${verse.translation} · ${step}` : step,
    next: nextReview(progress, today),
    ticks: [1, 2, 3, 4].map((tick) => tick <= progress.step),
  };
}

function nextReview({ step, dueOn }: Progress, today: string): string {
  if (dueOn === null) return step === 1 ? 'novo' : 'hoje';
  return describeDays(Math.max(0, daysBetween(today, dueOn)));
}

/** Uma linha por tradução da API.Bible em uso; sem os créditos dela, o nome guardado. */
function creditsOf(entries: Entry[], translations: Translation[]): string[] {
  const used = new Map(
    entries.flatMap(({ verse }) =>
      verse.source ? [[verse.source.translationId, verse.translation] as const] : [],
    ),
  );
  return [...used].map(([id, label]) => {
    const translation = translations.find((found) => found.id === id);
    return translation ? creditOf(translation) : label;
  });
}
