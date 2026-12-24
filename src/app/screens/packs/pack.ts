import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Pack, PACKS } from '../../core/packs';
import { parseReference } from '../../core/reference';
import { creditOf, Credits } from '../../ui/credits';
import { Settle } from '../../ui/settle';
import { TranslationSelect } from '../../ui/translation-select';
import { BibleError, Connection } from '../../use-cases/connection';
import { PackCatalog, PackVerse, Passage } from '../../use-cases/pack-catalog';
import { TranslationChoice } from '../../use-cases/translation-choice';
import { UsageReport } from '../../use-cases/usage-report';

const LOAD_FAILED = 'Não consegui carregar. Tente de novo.';

@Component({
  selector: 'app-pack',
  imports: [Credits, RouterLink, TranslationSelect],
  providers: [TranslationChoice],
  host: { class: 'screen' },
  template: `
    <header class="bar">
      <button type="button" class="icon back" aria-label="Voltar" (click)="leave()"></button>
      <h1>{{ pack?.title }}</h1>
      <span class="icon-space"></span>
    </header>

    <main class="body list">
      @if (choice.available().length) {
        <app-translation-select
          [translations]="choice.available()"
          [selected]="choice.selected()?.id ?? null"
          [disabled]="adding() || choice.saving()"
          (chosen)="translate($event!)"
        />
      }

      <ul>
        @for (verse of verses(); track verse.reference) {
          <li>
            <div class="row">
              <button
                type="button"
                class="mark"
                [attr.aria-label]="'Escolher ' + verse.reference"
                [attr.aria-pressed]="chosen().includes(verse.reference)"
                [disabled]="!ready() || verse.added || adding()"
                (click)="toggle(verse.reference)"
              ></button>
              <button
                type="button"
                class="read"
                [attr.aria-expanded]="open().has(verse.reference)"
                (click)="read(verse.reference)"
              >
                <strong>{{ verse.reference }}</strong>
                @if (verse.added) {
                  <span class="muted">Na sua lista</span>
                }
              </button>
            </div>
            @if (open().has(verse.reference)) {
              <div class="text">
                @if (texts().get(verse.reference); as passage) {
                  <p>{{ passage.text }}</p>
                } @else if (failures().get(verse.reference); as failure) {
                  <p role="alert">{{ failure }}</p>
                  <button type="button" class="veiled" (click)="load(verse.reference)">
                    Tentar de novo
                  </button>
                } @else {
                  <p class="muted" role="status">Carregando…</p>
                }
              </div>
            }
          </li>
        }
      </ul>

      <app-credits [lines]="credits()" />
    </main>

    <footer class="actions">
      @if (error()) {
        <p role="alert">{{ error() }}</p>
      }
      @if (connected() === false) {
        <a class="primary" routerLink="/conexao" [queryParams]="{ voltar: 'pacotes/' + pack?.id }"
          >Conectar à API.Bible</a
        >
      } @else if (broken()) {
        <button type="button" class="primary" (click)="refresh()">Tentar de novo</button>
      } @else if (done() !== null) {
        <p class="done" role="status">{{ doneMessage() }}</p>
        <button type="button" class="primary" (click)="goToToday()">Ir para Hoje</button>
      } @else {
        <button
          type="button"
          class="primary"
          [disabled]="!chosen().length || adding()"
          (click)="add()"
        >
          {{ addLabel() }}
        </button>
      }
    </footer>
  `,
  styles: `
    :host {
      background: radial-gradient(circle 300px at 50% 36%, var(--glow), transparent);
    }
    ul {
      flex: none;
      margin: 8px 0 0;
      padding: 0;
      list-style: none;
    }
    .row {
      display: flex;
      align-items: center;
    }
    /* Uma marca como as do anel: acesa e mais comprida quando escolhida. */
    .mark {
      flex: none;
      min-height: 56px;
      padding: 0;
      border: 0;
      background: none;
    }
    .mark::before {
      content: '';
      display: block;
      width: 4px;
      height: 28px;
      margin-left: 8px;
      border-radius: 2px;
      background: var(--tick-off);
      transform: scaleY(0.75);
      transition:
        background-color 150ms,
        transform 150ms;
    }
    .mark[aria-pressed='true']::before {
      background: var(--tick-start);
      transform: none;
    }
    .done {
      font-size: 1.125rem;
      font-weight: 600;
    }
    .read {
      display: flex;
      flex: 1;
      align-items: center;
      gap: 12px;
      min-height: 56px;
      padding: 0 4px 0 0;
      border: 0;
      background: none;
      text-align: left;
    }
    .read strong {
      flex: 1;
      font-size: 1.25rem;
      font-weight: 600;
    }
    .read span {
      flex: none;
      font-size: 0.875rem;
    }
    /* Convite para ler: vira ao abrir. */
    .read::after {
      content: '';
      flex: none;
      width: 7px;
      height: 7px;
      border: solid var(--text-dim);
      border-width: 0 2px 2px 0;
      transform: translateY(-2px) rotate(45deg);
      transition: transform 200ms;
    }
    .read[aria-expanded='true']::after {
      transform: translateY(2px) rotate(225deg);
    }
    .text {
      padding: 0 0 16px 44px;
      font-size: 1.0625rem;
      line-height: 1.5;
    }
    .text .veiled {
      min-height: 44px;
      margin-top: 12px;
      padding: 0 20px;
    }
    @media (prefers-reduced-motion: reduce) {
      .mark::before,
      .read::after {
        transition: none;
      }
    }
  `,
})
export class PackScreen {
  private readonly catalog = inject(PackCatalog);
  private readonly connection = inject(Connection);
  private readonly usage = inject(UsageReport);
  private readonly router = inject(Router);
  private readonly settle = new Settle();
  protected readonly choice = inject(TranslationChoice);

  protected readonly pack: Pack | undefined;

  /** As referências aparecem na hora; o que já está na lista só se sabe em `ready`. */
  protected readonly verses = signal<PackVerse[]>([]);
  protected readonly ready = signal(false);
  protected readonly broken = signal(false);
  /** `null` até saber se há chave. */
  protected readonly connected = signal<boolean | null>(null);

  /** Desmarcados: os versículos novos vêm marcados. */
  private readonly excluded = signal<ReadonlySet<string>>(new Set());
  protected readonly chosen = computed(() =>
    this.ready()
      ? this.verses()
          .filter(({ added, reference }) => !added && !this.excluded().has(reference))
          .map(({ reference }) => reference)
      : [],
  );

  protected readonly open = signal<ReadonlySet<string>>(new Set());
  /** Os textos já lidos, todos da tradução atual. */
  protected readonly texts = signal<ReadonlyMap<string, Passage>>(new Map());
  protected readonly failures = signal<ReadonlyMap<string, string>>(new Map());
  private readonly loading = new Set<string>();

  protected readonly adding = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Quantos foram adicionados, logo depois de adicionar. */
  protected readonly done = signal<number | null>(null);

  protected readonly addLabel = computed(() => {
    const count = this.chosen().length;
    if (count === 0) return 'Adicionar versículos';
    return count === 1 ? 'Adicionar 1 versículo' : `Adicionar ${count} versículos`;
  });
  protected readonly doneMessage = computed(() => {
    const count = this.done();
    if (!count) return 'Estes versículos já estavam na sua lista';
    return count === 1 ? '1 versículo adicionado' : `${count} versículos adicionados`;
  });
  protected readonly credits = computed(() => {
    const translation = this.choice.selected();
    return translation ? [creditOf(translation)] : [];
  });

  /** Muda com a tradução e ao sair da tela: o que foi pedido antes é descartado. */
  private generation = 0;

  constructor() {
    const id = inject(ActivatedRoute).snapshot.paramMap.get('id');
    inject(DestroyRef).onDestroy(() => this.generation++);
    this.pack = PACKS.find((pack) => pack.id === id);
    if (!this.pack) {
      void this.router.navigateByUrl('/pacotes', { replaceUrl: true });
      return;
    }
    this.verses.set(this.pack.references.map((reference) => ({ reference, added: false })));
    void this.checkConnection();
    void this.refresh();
  }

  private async checkConnection(): Promise<void> {
    this.connected.set(await this.connection.hasKey().catch(() => false));
  }

  /** Descobre a tradução e o que já está na lista nela. */
  protected async refresh(): Promise<void> {
    const generation = this.generation;
    this.ready.set(false);
    this.broken.set(false);
    this.error.set(null);
    // Sem as traduções a tela ainda serve; adicionar ou ler diz o que houve.
    void this.choice.load().catch(() => {});
    try {
      const verses = await this.catalog.open(this.pack!.id);
      if (generation !== this.generation) return;
      this.verses.set(verses);
      this.ready.set(true);
    } catch {
      if (generation !== this.generation) return;
      this.error.set(LOAD_FAILED);
      this.broken.set(true);
    }
  }

  /** Os textos abertos dão lugar aos da nova tradução. */
  protected async translate(id: string): Promise<void> {
    const generation = ++this.generation;
    this.ready.set(false);
    this.done.set(null);
    this.loading.clear();
    this.texts.set(new Map());
    this.failures.set(new Map());
    const failed = await this.choice.choose(id).then(
      () => false,
      () => true,
    );
    if (generation !== this.generation) return;
    for (const reference of this.open()) void this.load(reference);
    await this.refresh();
    if (failed && generation === this.generation && !this.broken()) {
      this.error.set('Não consegui trocar a tradução. Tente de novo.');
    }
  }

  protected toggle(reference: string): void {
    this.excluded.update((excluded) => toggled(excluded, reference));
    this.done.set(null);
    this.error.set(null);
  }

  /** Abre ou fecha o texto; ele só é buscado na primeira vez. */
  protected read(reference: string): void {
    this.open.update((open) => toggled(open, reference));
    if (!this.open().has(reference)) return;
    const known = this.texts().get(reference);
    if (known) this.usage.viewed(known.source);
    else void this.load(reference);
  }

  protected async load(reference: string): Promise<void> {
    if (this.loading.has(reference)) return;
    const generation = this.generation;
    this.loading.add(reference);
    this.failures.update((failures) => without(failures, reference));
    try {
      const passage = await this.catalog.passage(parseReference(reference)!);
      if (generation !== this.generation) return;
      this.texts.update((texts) => new Map(texts).set(reference, passage));
      if (this.open().has(reference)) this.usage.viewed(passage.source);
    } catch (error) {
      if (generation !== this.generation) return;
      const message = error instanceof BibleError ? error.message : LOAD_FAILED;
      this.failures.update((failures) => new Map(failures).set(reference, message));
    }
    this.loading.delete(reference);
  }

  protected async add(): Promise<void> {
    const references = this.chosen();
    if (this.adding() || !references.length || !this.settle.ready()) return;
    this.adding.set(true);
    this.error.set(null);
    try {
      const { added } = await this.catalog.add(references, new Date(), this.texts());
      this.verses.update((verses) =>
        verses.map((verse) =>
          references.includes(verse.reference) ? { ...verse, added: true } : verse,
        ),
      );
      this.done.set(added);
      this.settle.changed();
    } catch (error) {
      this.error.set(
        error instanceof BibleError ? error.message : 'Não consegui salvar. Tente de novo.',
      );
    } finally {
      this.adding.set(false);
    }
  }

  /** Aparece no lugar de "Adicionar". */
  protected goToToday(): void {
    if (this.settle.ready()) void this.router.navigateByUrl('/');
  }

  protected leave(): void {
    void this.router.navigateByUrl('/pacotes');
  }
}

function toggled(set: ReadonlySet<string>, item: string): ReadonlySet<string> {
  const next = new Set(set);
  if (!next.delete(item)) next.add(item);
  return next;
}

function without<T>(map: ReadonlyMap<string, T>, key: string): ReadonlyMap<string, T> {
  const next = new Map(map);
  next.delete(key);
  return next;
}
