import { inject, Injectable, signal } from '@angular/core';
import { PackCatalog, Translation } from './pack-catalog';

/** O seletor de tradução de uma tela. Cada tela fornece o seu; a escolha vale para todas. */
@Injectable()
export class TranslationChoice {
  private readonly catalog = inject(PackCatalog);
  private readonly _available = signal<Translation[]>([]);
  private readonly _selected = signal<Translation | null>(null);
  private readonly _saving = signal(false);

  readonly available = this._available.asReadonly();
  readonly selected = this._selected.asReadonly();
  readonly saving = this._saving.asReadonly();

  async load(): Promise<void> {
    const [available, selected] = await Promise.all([
      this.catalog.translations(),
      this.catalog.selectedTranslation(),
    ]);
    this._available.set(available);
    this._selected.set(selected);
  }

  /** Mostra a escolha na hora; se não conseguir guardá-la, volta à anterior e repassa o erro. */
  async choose(id: string): Promise<void> {
    const chosen = this._available().find((translation) => translation.id === id);
    if (!chosen || this._saving()) return;
    const previous = this._selected();
    this._selected.set(chosen);
    this._saving.set(true);
    try {
      await this.catalog.selectTranslation(id);
    } catch (error) {
      this._selected.set(previous);
      throw error;
    } finally {
      this._saving.set(false);
    }
  }
}
