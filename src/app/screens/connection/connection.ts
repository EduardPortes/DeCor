import { Component, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { PACKS } from '../../core/packs';
import { Settle } from '../../ui/settle';
import { BibleError, Connection, Translation } from '../../use-cases/connection';

@Component({
  selector: 'app-connection',
  host: { class: 'screen', '[class.connected]': "view() === 'connected'" },
  template: `
    <header class="bar">
      <button type="button" class="icon back" aria-label="Voltar" (click)="leave()"></button>
      <h1>Conexão</h1>
      <span class="icon-space"></span>
    </header>

    @switch (view()) {
      @case ('form') {
        <form novalidate (submit)="$event.preventDefault(); connect()">
          <div class="body">
            <p class="lead">
              Crie sua chave em
              <a href="https://api.bible" target="_blank" rel="noopener noreferrer">api.bible</a>
              e cole aqui: ela fica só neste aparelho.
            </p>
            <label for="api-key">Chave da API.Bible</label>
            <input
              #field
              id="api-key"
              type="password"
              autocomplete="off"
              autocapitalize="off"
              autocorrect="off"
              spellcheck="false"
              enterkeyhint="go"
              [readOnly]="busy()"
              [value]="key()"
              (input)="key.set(field.value)"
            />
          </div>
          <footer class="actions">
            @if (error()) {
              <p role="alert">{{ error() }}</p>
            }
            <button type="submit" class="primary" [disabled]="busy()">Testar e salvar</button>
          </footer>
        </form>
      }
      @case ('saved') {
        <div class="body">
          <p class="center title">Chave salva neste aparelho</p>
        </div>
        <footer class="actions">
          <button type="button" class="veiled" (click)="show('form')">Trocar</button>
          <button type="button" class="veiled" (click)="show('confirm')">Remover</button>
        </footer>
      }
      @case ('confirm') {
        <div class="body">
          <div class="center">
            <p class="title">Remover a chave deste aparelho?</p>
            <p class="muted note">Os versículos salvos continuam no aparelho.</p>
          </div>
        </div>
        <footer class="actions">
          @if (error()) {
            <p role="alert">{{ error() }}</p>
          }
          <!-- Cancelar fica onde estava Remover: um toque duplo não apaga a chave. -->
          <button type="button" class="primary" [disabled]="busy()" (click)="remove()">
            Remover
          </button>
          <button type="button" class="veiled" (click)="show('saved')">Cancelar</button>
        </footer>
      }
      @case ('connected') {
        <div class="body">
          <div class="center" role="status">
            @if (translations().length) {
              <p class="title">Conectado</p>
              <p class="note">Traduções da sua chave</p>
              <ul>
                @for (translation of translations(); track translation.id) {
                  <li>
                    <strong>{{ translation.abbreviation }}</strong>
                    <span>{{ translation.name }}</span>
                  </li>
                }
              </ul>
            } @else {
              <p class="title">
                Chave salva. Escolha suas traduções no painel da
                <a href="https://api.bible" target="_blank" rel="noopener noreferrer">API.Bible</a>.
              </p>
            }
          </div>
        </div>
        <footer class="actions">
          <button type="button" class="primary" (click)="proceed()">Continuar</button>
        </footer>
      }
    }
  `,
  styles: `
    /* Brilho atrás do campo; ao conectar, o verde do acerto aparece por cima. */
    :host::before,
    :host::after {
      content: '';
      position: fixed;
      inset: 0;
      z-index: -1;
      pointer-events: none;
    }
    :host::before {
      background: radial-gradient(circle 300px at 50% 30%, var(--glow), transparent);
    }
    :host::after {
      background: linear-gradient(var(--ok-top), var(--ok-bottom) 65%);
      opacity: 0;
      transition: opacity 400ms;
    }
    :host(.connected)::after {
      opacity: 1;
    }
    @media (prefers-reduced-motion: reduce) {
      :host::after {
        transition: none;
      }
    }
    form {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 0;
    }
    form .body {
      padding-top: min(8dvh, 72px);
      text-align: center;
    }
    .lead {
      margin-bottom: 40px;
      font-size: 1.375rem;
      font-weight: 600;
      line-height: 1.4;
      text-wrap: balance;
    }
    /* No meio da frase: a área de toque cresce para 44 px sem afastar as linhas. */
    a {
      position: relative;
      color: var(--arc-on);
    }
    a::after {
      content: '';
      position: absolute;
      inset: 50% -4px auto;
      height: 44px;
      transform: translateY(-50%);
    }
    label {
      margin-bottom: 8px;
      color: var(--text-dim);
    }
    input {
      flex: none;
      width: 100%;
      min-height: 56px;
      padding: 0 24px;
      border: 1px solid var(--veil-border);
      border-radius: 999px;
      background: var(--veil);
      font-size: 1.0625rem;
      text-align: center;
    }
    .note {
      margin-top: 8px;
    }
    :host(.connected) .note {
      color: rgb(243 248 247 / 75%);
    }
    ul {
      margin: 32px 0 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 12px 0;
    }
    li strong {
      font-size: 1.375rem;
    }
  `,
})
export class ConnectionScreen {
  private readonly connection = inject(Connection);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly view = signal<'loading' | 'form' | 'saved' | 'confirm' | 'connected'>(
    'loading',
  );
  /** O que foi digitado; some ao dar certo e ao sair da tela. */
  protected readonly key = signal('');
  protected readonly translations = signal<Translation[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly settle = new Settle();

  constructor() {
    this.destroyRef.onDestroy(() => this.key.set(''));
    void this.load();
  }

  private async load(): Promise<void> {
    // Com o armazenamento bloqueado o campo aparece, e salvar avisa da falha.
    const saved = await this.connection.hasKey().catch(() => false);
    this.view.set(saved ? 'saved' : 'form');
  }

  protected async connect(): Promise<void> {
    if (this.busy()) return;
    this.error.set(null);
    if (!this.key().trim()) {
      this.error.set('Cole a chave da API.Bible.');
      return;
    }
    this.busy.set(true);
    try {
      this.translations.set(await this.connection.connect(this.key()));
      this.key.set('');
      this.view.set('connected');
      this.settle.changed();
    } catch (error) {
      if (!(error instanceof BibleError)) {
        this.error.set('Não consegui salvar a chave neste aparelho. Tente de novo.');
      } else if (error.kind === 'invalid-key') {
        this.error.set('A API.Bible não aceitou esta chave.');
      } else {
        this.error.set(error.message);
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.connection.disconnect();
      this.show('form');
    } catch {
      this.error.set('Não consegui remover a chave. Tente de novo.');
    } finally {
      this.busy.set(false);
    }
  }

  protected show(view: 'form' | 'saved' | 'confirm'): void {
    this.error.set(null);
    this.view.set(view);
  }

  /** "Continuar" aparece no lugar de "Testar e salvar". */
  protected proceed(): void {
    if (this.settle.ready()) this.leave();
  }

  /** Volta para a tela pedida em `voltar`, se for uma das rotas do app; senão, para Hoje. */
  protected leave(): void {
    const back = this.route.snapshot.queryParamMap.get('voltar');
    const known =
      PACKS.some(({ id }) => back === `pacotes/${id}`) ||
      this.router.config.some(
        ({ path }) => path === back && path !== 'conexao' && !path.includes(':'),
      );
    void this.router.navigateByUrl(known ? `/${back}` : '/');
  }
}
