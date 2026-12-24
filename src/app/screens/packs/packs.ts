import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { PACKS } from '../../core/packs';
import { creditOf, Credits } from '../../ui/credits';
import { TranslationSelect } from '../../ui/translation-select';
import { BibleError, Connection } from '../../use-cases/connection';
import { TranslationChoice } from '../../use-cases/translation-choice';

@Component({
  selector: 'app-packs',
  imports: [Credits, RouterLink, TranslationSelect],
  providers: [TranslationChoice],
  host: { class: 'screen' },
  template: `
    <header class="bar">
      <button type="button" class="icon back" aria-label="Voltar" (click)="leave()"></button>
      <h1>Pacotes</h1>
      <span class="icon-space"></span>
    </header>

    <main class="body list">
      <div class="translation">
        @if (connected() === false) {
          <a class="veiled" routerLink="/conexao" [queryParams]="{ voltar: 'pacotes' }"
            >Conectar à API.Bible</a
          >
        } @else if (error()) {
          <p class="muted" role="alert">{{ error() }}</p>
          <button type="button" class="veiled" (click)="load()">Tentar de novo</button>
        } @else if (choice.available().length) {
          <app-translation-select
            [translations]="choice.available()"
            [selected]="choice.selected()?.id ?? null"
            [disabled]="choice.saving()"
            (chosen)="translate($event!)"
          />
        }
      </div>

      <ul>
        @for (pack of packs; track pack.id) {
          <li>
            <a [routerLink]="['/pacotes', pack.id]">
              <strong>{{ pack.title }}</strong>
              <span class="muted">{{ pack.references.length }} versículos</span>
            </a>
          </li>
        }
      </ul>

      <app-credits [lines]="credits()" back="pacotes" />
    </main>

    <footer class="actions">
      <a class="primary" routerLink="/adicionar">Adicionar outro versículo</a>
    </footer>
  `,
  styles: `
    :host {
      background: radial-gradient(circle 300px at 50% 36%, var(--glow), transparent);
    }
    /* Reserva o lugar da pílula: a lista não pula quando as traduções chegam. */
    .translation {
      display: flex;
      flex: none;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      min-height: 44px;
      text-align: center;
    }
    .translation .veiled {
      min-height: 44px;
      padding: 0 20px;
    }
    ul {
      flex: none;
      margin: 12px 0 0;
      padding: 0;
      list-style: none;
    }
    li a {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 2px;
      min-height: 72px;
      color: inherit;
      text-decoration: none;
    }
    strong {
      font-size: 1.5rem;
      font-weight: 600;
    }
  `,
})
export class PacksScreen {
  private readonly connection = inject(Connection);
  private readonly router = inject(Router);
  protected readonly choice = inject(TranslationChoice);

  protected readonly packs = PACKS;
  /** `null` até saber se há chave. */
  protected readonly connected = signal<boolean | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly credits = computed(() => {
    const translation = this.choice.selected();
    return translation ? [creditOf(translation)] : [];
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.error.set(null);
    this.connected.set(await this.connection.hasKey().catch(() => false));
    if (!this.connected()) return;
    try {
      await this.choice.load();
      if (!this.choice.available().length) {
        this.error.set(new BibleError('no-translation').message);
      }
    } catch (error) {
      this.error.set(
        error instanceof BibleError ? error.message : 'Não consegui carregar. Tente de novo.',
      );
    }
  }

  protected async translate(id: string): Promise<void> {
    try {
      await this.choice.choose(id);
    } catch {
      this.error.set('Não consegui trocar a tradução. Tente de novo.');
    }
  }

  protected leave(): void {
    void this.router.navigateByUrl('/');
  }
}
