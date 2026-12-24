import { ApiKeyStore } from './bible-source';

const STORAGE_KEY = 'decor.api-bible-key';

/** Fica no `localStorage`, fora do banco do app, e por isso fora da cópia de segurança. */
export class LocalApiKeyStore extends ApiKeyStore {
  /** `onChange` roda depois que a chave é salva ou apagada. */
  constructor(private readonly onChange: () => Promise<void>) {
    super();
  }

  async load(): Promise<string | null> {
    return localStorage.getItem(STORAGE_KEY);
  }

  async save(key: string): Promise<void> {
    const trimmed = key.trim();
    if (!trimmed) throw new Error('Cole a chave da API.Bible.');
    localStorage.setItem(STORAGE_KEY, trimmed);
    await this.onChange();
  }

  async clear(): Promise<void> {
    localStorage.removeItem(STORAGE_KEY);
    await this.onChange();
  }
}
