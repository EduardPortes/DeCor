import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Verse } from '../core/model';
import { Translation } from '../use-cases/pack-catalog';

/** Os créditos de uma tradução; sem o texto deles, o nome dela. */
export function creditOf({ name, copyright }: Translation): string {
  return copyright ? `${name}. ${copyright}` : name;
}

/** Uma linha por tradução da API.Bible em uso; sem os créditos dela, o nome guardado. */
export function creditsOf(verses: Verse[], translations: Translation[]): string[] {
  const used = new Map(
    verses.flatMap(({ source, translation }) =>
      source ? [[source.translationId, translation] as const] : [],
    ),
  );
  return [...used].map(([id, label]) => {
    const translation = translations.find((found) => found.id === id);
    return translation ? creditOf(translation) : label;
  });
}

/** Créditos das traduções, de onde vêm os textos e, se pedido, o acesso à Conexão. */
@Component({
  selector: 'app-credits',
  imports: [RouterLink],
  template: `
    @for (line of lines(); track line) {
      <p>{{ line }}</p>
    }
    <a class="quiet" href="https://api.bible" target="_blank" rel="noopener noreferrer"
      >Textos por API.Bible</a
    >
    @if (back(); as back) {
      <a class="quiet" routerLink="/conexao" [queryParams]="{ voltar: back }">Conexão</a>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex: none;
      flex-wrap: wrap;
      justify-content: center;
      column-gap: 24px;
      padding-top: 24px;
      color: var(--text-dim);
      font-size: 0.8125rem;
      line-height: 1.45;
      text-align: center;
      overflow-wrap: anywhere;
    }
    p {
      width: 100%;
      margin-bottom: 8px;
    }
  `,
})
export class Credits {
  readonly lines = input.required<string[]>();
  /** Rota para onde a Conexão volta; sem ela, o acesso não aparece. */
  readonly back = input<string>();
}
