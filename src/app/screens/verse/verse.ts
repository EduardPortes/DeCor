import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Evolution, hardestWords, percent } from '../../core/evolution';
import { localDay } from '../../core/local-day';
import { daysUntilReview, describeDays, STEP_NAMES } from '../../core/memorizer';
import { Entry, Verse } from '../../core/model';
import { splitWords } from '../../core/words';
import { AccuracyTicks } from '../../ui/accuracy-ticks';
import { Credits, creditsOf } from '../../ui/credits';
import { VerseText, Writing } from '../../ui/verse-text';
import { PackCatalog } from '../../use-cases/pack-catalog';
import { UsageReport } from '../../use-cases/usage-report';
import { VerseEvolution } from '../../use-cases/verse-evolution';

const MAX_HARD_WORDS = 5;

/** Um versículo da lista e quanto ele evoluiu. */
@Component({
  selector: 'app-verse',
  imports: [AccuracyTicks, Credits, VerseText],
  host: { class: 'screen glow', '(document:visibilitychange)': 'onVisibilityChange()' },
  template: `
    <header class="bar">
      <button type="button" class="icon back" aria-label="Voltar" (click)="leave()"></button>
      <h1>{{ entry()?.verse?.reference }}</h1>
      <span class="icon-space"></span>
    </header>

    <main class="body list">
      @if (failed()) {
        <p class="center" role="alert">Não consegui carregar. Tente de novo.</p>
      } @else if (entry(); as entry) {
        <p class="muted detail">{{ detail() }}</p>

        <section aria-label="Evolução">
          @if (accuracies().length) {
            <app-accuracy-ticks [values]="accuracies()" />
            <p class="summary">{{ summary() }}</p>
          } @else {
            <p class="empty">Sua evolução aparece depois da primeira revisão.</p>
          }
          @if (attempts(); as attempts) {
            <p class="muted attempts">{{ attempts }}</p>
          }
        </section>

        <app-verse-text [words]="words()" [writing]="highlight()" />
        @if (hardLine(); as line) {
          <p class="muted hard">{{ line }}</p>
        }
        @if (entry.verse.source) {
          <app-credits [lines]="credits()" />
        }
      }
    </main>

    @if (failed()) {
      <footer class="actions">
        <button type="button" class="primary" (click)="load()">Tentar de novo</button>
      </footer>
    }
  `,
  styles: `
    /* O brilho fica atrás do gráfico, que é o destaque. */
    :host {
      --glow-top: 200px;
    }
    .body {
      text-align: center;
    }
    .body > * {
      flex: none;
    }
    .detail {
      font-size: 0.9375rem;
    }
    section {
      margin: 32px 0 36px;
    }
    .summary {
      margin-top: 20px;
      font-size: 1.125rem; /* "De cor: começou em…" cabe em uma linha em 375 px */
      font-weight: 600;
      text-wrap: balance;
    }
    .empty {
      max-width: 17rem;
      margin: 0 auto;
      font-size: 1.125rem;
      line-height: 1.4;
      text-wrap: balance;
    }
    .attempts {
      margin-top: 6px;
      font-size: 0.9375rem;
    }
    /* Menor que na Revisão: aqui o destaque é o gráfico. */
    app-verse-text {
      --verse-scale: 0.8;
    }
    .hard {
      margin-top: 24px;
      line-height: 1.45;
      text-wrap: balance;
      overflow-wrap: anywhere;
    }
  `,
})
export class VerseScreen {
  private readonly evolutions = inject(VerseEvolution);
  private readonly catalog = inject(PackCatalog);
  private readonly usage = inject(UsageReport);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id')!;

  protected readonly entry = signal<Entry | null>(null);
  private readonly evolution = signal<Evolution | null>(null);
  private readonly today = signal(localDay(new Date()));
  protected readonly credits = signal<string[]>([]);
  protected readonly failed = signal(false);

  /** Tradução, passo e próxima revisão. */
  protected readonly detail = computed(() => {
    const { verse, progress } = this.entry()!;
    const next = describeDays(daysUntilReview(progress, this.today()));
    return [verse.translation, STEP_NAMES[progress.step], `próxima revisão ${next}`]
      .filter(Boolean)
      .join(' · ');
  });

  protected readonly accuracies = computed(
    () => this.evolution()?.points.map(({ accuracy }) => accuracy) ?? [],
  );

  protected readonly summary = computed(() => {
    const { attempts, points, compared, comparedStep, first, latest } = this.evolution()!;
    const step = STEP_NAMES[comparedStep!];
    if (compared === 1) {
      const label = attempts === 1 ? 'Primeira tentativa' : `Primeira vez em ${step}`;
      return `${label}: ${percent(first!)}`;
    }
    const change = `omeçou em ${percent(first!)}, agora ${percent(latest!)}`;
    // O gráfico também mostra outro passo: a frase diz de qual está falando.
    return points.length > compared ? `${step}: c${change}` : `C${change}`;
  });

  protected readonly attempts = computed(() => {
    const { attempts, seconds } = this.evolution()!;
    if (seconds === null) return '';
    const count = attempts === 1 ? '1 tentativa' : `${attempts} tentativas`;
    return `${count} · a última levou ${describeSeconds(seconds)}`;
  });

  protected readonly words = computed(() => splitWords(this.entry()?.verse.text ?? ''));
  private readonly hardest = computed(() =>
    hardestWords(this.evolution()?.hardWords ?? [], MAX_HARD_WORDS),
  );
  /** O texto inteiro já escrito, com as difíceis marcadas como as erradas da Revisão. */
  protected readonly highlight = computed<Writing>(() => ({
    step: 1,
    hidden: [],
    position: this.words().length,
    missed: new Set(this.hardest().flatMap(({ indexes }) => indexes)),
    retry: false,
  }));
  protected readonly hardLine = computed(() => {
    // O espaço não quebra: a quantidade fica ao lado da palavra.
    const words = this.hardest().map(({ word, misses }) => `${word}\u00a0(${misses})`);
    return words.length ? `Mais difíceis: ${words.join(', ')}` : '';
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.failed.set(false);
    try {
      const found = await this.evolutions.of(this.id);
      if (this.destroyRef.destroyed) return;
      if (!found) {
        void this.router.navigateByUrl('/versiculos', { replaceUrl: true });
        return;
      }
      this.evolution.set(found.evolution);
      this.entry.set(found.entry);
      this.usage.viewed(found.entry.verse.source);
      void this.loadCredits(found.entry.verse);
    } catch {
      this.failed.set(true);
    }
  }

  protected leave(): void {
    void this.router.navigateByUrl('/versiculos');
  }

  /** O app pode ter ficado aberto de um dia para o outro. */
  protected onVisibilityChange(): void {
    if (document.visibilityState === 'visible') this.today.set(localDay(new Date()));
  }

  /** Os créditos completos podem depender da rede; até lá, o nome da tradução. */
  private async loadCredits(verse: Verse): Promise<void> {
    if (!verse.source) return;
    this.credits.set(creditsOf([verse], []));
    const translations = await this.catalog.translations().catch(() => []);
    this.credits.set(creditsOf([verse], translations));
  }
}

function describeSeconds(total: number): string {
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes === 0) return `${seconds} s`;
  return seconds === 0 ? `${minutes} min` : `${minutes} min ${seconds} s`;
}
