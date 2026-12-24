import { Component, DestroyRef, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NewVerse, Verses } from '../../use-cases/verses';

@Component({
  selector: 'app-add',
  imports: [RouterLink],
  host: { class: 'screen' },
  template: `
    <header class="bar">
      <button type="button" class="icon" aria-label="Fechar" (click)="close()">✕</button>
      <h1>Adicionar</h1>
      <span class="icon-space"></span>
    </header>

    <form
      novalidate
      (submit)="
        $event.preventDefault();
        save({ reference: reference.value, translation: translation.value, text: text.value })
      "
    >
      <div class="body">
        <label>Referência <input #reference name="reference" autocomplete="off" /></label>
        <label>Tradução <input #translation name="translation" autocomplete="off" /></label>
        <label>Texto <textarea #text name="text" rows="6"></textarea></label>
        <a class="muted connect" routerLink="/conexao" [queryParams]="{ voltar: 'adicionar' }">
          Conectar à API.Bible
        </a>
      </div>

      <footer class="actions">
        @if (error()) {
          <p role="alert">{{ error() }}</p>
        }
        <button type="submit" class="primary" [disabled]="saving()">Salvar</button>
      </footer>
    </form>
  `,
  styles: `
    form {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 0;
    }
    label {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-bottom: 16px;
    }
    input,
    textarea {
      min-height: 44px;
      padding: 10px 12px;
      border: 1px solid var(--surface-active);
      border-radius: 12px;
      background: var(--surface);
    }
    .connect {
      flex: none;
      align-self: center;
      padding: 12px;
      line-height: 20px;
    }
  `,
})
export class AddScreen {
  private readonly verses = inject(Verses);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async save(verse: NewVerse): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      const { skipped } = await this.verses.add([verse], new Date());
      if (skipped > 0) {
        this.error.set('Este versículo já está na sua lista.');
        this.saving.set(false);
      } else if (!this.destroyRef.destroyed) {
        this.close();
      }
    } catch (error) {
      // Só o erro de preenchimento tem mensagem em português; os do banco não.
      const incomplete = !verse.reference.trim() || !verse.text.trim();
      this.error.set(incomplete ? (error as Error).message : 'Não consegui salvar. Tente de novo.');
      this.saving.set(false);
    }
  }

  protected close(): void {
    void this.router.navigateByUrl('/');
  }
}
