import { Component, input, output } from '@angular/core';
import { Translation } from '../use-cases/pack-catalog';

/** Valor da opção "Outra tradução"; nenhum id da API é vazio. */
const OTHER = '';

/** A tradução em uma pílula; o `<select>` abre o seletor do próprio iPhone. */
@Component({
  selector: 'app-translation-select',
  template: `
    <select #field aria-label="Tradução" [disabled]="disabled()" (change)="choose(field)">
      @for (translation of translations(); track translation.id) {
        <option [value]="translation.id" [selected]="translation.id === selected()">
          {{ labelOf(translation) }}
        </option>
      }
      @if (other()) {
        <option [value]="otherValue" [selected]="selected() === null">Outra tradução</option>
      }
    </select>
  `,
  styles: `
    :host {
      display: block;
      position: relative;
      flex: none;
      align-self: center;
      max-width: 100%;
    }
    select {
      display: block;
      max-width: 100%;
      min-height: 44px;
      padding: 0 40px 0 20px;
      border: 1px solid var(--veil-border);
      border-radius: 999px;
      appearance: none;
      background: var(--veil);
      font-weight: 600;
      text-overflow: ellipsis;
      cursor: pointer;
      /* A pílula acompanha a escolhida, e não a maior opção. */
      field-sizing: content;
    }
    option {
      background: var(--surface);
    }
    :host::after {
      content: '';
      position: absolute;
      top: 50%;
      right: 20px;
      width: 7px;
      height: 7px;
      border: solid var(--text-dim);
      border-width: 0 2px 2px 0;
      transform: translateY(-70%) rotate(45deg);
      pointer-events: none;
    }
  `,
})
export class TranslationSelect {
  readonly translations = input.required<Translation[]>();
  /** O id da escolhida; `null` é "Outra tradução". */
  readonly selected = input.required<string | null>();
  readonly disabled = input(false);
  /** Oferece "Outra tradução". */
  readonly other = input(false);
  readonly chosen = output<string | null>();

  protected readonly otherValue = OTHER;

  /** O campo volta ao que `selected` diz: se a troca falhar, ele não fica mostrando outra coisa. */
  protected choose(field: HTMLSelectElement): void {
    const value = field.value;
    field.value = this.selected() ?? OTHER;
    this.chosen.emit(value || null);
  }

  protected labelOf({ abbreviation, name }: Translation): string {
    return abbreviation && abbreviation !== name ? `${abbreviation} · ${name}` : name;
  }
}
