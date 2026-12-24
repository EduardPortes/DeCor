import { inject, Injectable } from '@angular/core';
import { ApiKeyStore, BibleError, BibleSource, Translation } from '../data/bible-source';

// As telas não importam `data/`: o que elas precisam do contrato passa por aqui.
export { BibleError };
export type { Translation };

/** Só os erros da API.Bible têm mensagem em português; para os outros vale `fallback`. */
export function messageOf(
  error: unknown,
  fallback = 'Não consegui carregar. Tente de novo.',
): string {
  return error instanceof BibleError ? error.message : fallback;
}

/** A ligação do aparelho com a API.Bible, pela chave do usuário. */
@Injectable({ providedIn: 'root' })
export class Connection {
  private readonly keys = inject(ApiKeyStore);
  private readonly bible = inject(BibleSource);

  async hasKey(): Promise<boolean> {
    return (await this.keys.load()) !== null;
  }

  /**
   * Guarda a chave só se a API.Bible a aceitar; senão fica a anterior. Devolve as traduções em
   * português que ela alcança.
   */
  async connect(key: string): Promise<Translation[]> {
    const candidate = key.trim();
    const translations = await this.bible.checkKey(candidate);
    await this.keys.save(candidate);
    return translations;
  }

  disconnect(): Promise<void> {
    return this.keys.clear();
  }
}
