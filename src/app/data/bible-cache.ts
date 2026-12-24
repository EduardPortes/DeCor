import { DBSchema, IDBPDatabase, openDB } from 'idb';

interface BibleDb extends DBSchema {
  responses: { key: string; value: { savedAt: string; value: unknown } };
}

const LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Respostas da API.Bible por 30 dias, em um banco separado dos dados do usuário. Se o banco
 * falhar, tudo continua vindo da rede.
 */
export class BibleCache {
  private connection: Promise<IDBPDatabase<BibleDb>> | null = null;
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private generation = 0; // muda a cada `clear`

  constructor(private readonly name = 'decor-bible') {}

  /**
   * Devolve o que está guardado em `key` ou chama `load` e guarda o resultado. Falhas não são
   * guardadas. `fresh` ignora o que está guardado.
   */
  read<T>(key: string, load: () => Promise<T>, { fresh = false } = {}): Promise<T> {
    // Um pedido `fresh` não pode pegar carona em um que talvez venha do banco.
    const flight = `${fresh ? 'fresh' : 'any'} ${key}`;
    let result = this.inFlight.get(flight) as Promise<T> | undefined;
    if (!result) {
      result = this.resolve(key, load, fresh);
      this.inFlight.set(flight, result);
      const done = () => {
        if (this.inFlight.get(flight) === result) this.inFlight.delete(flight);
      };
      result.then(done, done);
    }
    return result;
  }

  async clear(): Promise<void> {
    this.generation++;
    this.inFlight.clear();
    try {
      await (await this.open()).clear('responses');
    } catch {
      // Banco indisponível: não há o que apagar que possa ser lido.
    }
  }

  private async resolve<T>(key: string, load: () => Promise<T>, fresh: boolean): Promise<T> {
    const generation = this.generation;
    if (!fresh) {
      const saved = await this.get(key);
      if (saved) return saved.value as T;
    }
    const value = await load();
    await this.put(key, value, generation);
    return value;
  }

  /** Só o que ainda não venceu. */
  private async get(key: string): Promise<{ value: unknown } | null> {
    try {
      const saved = await (await this.open()).get('responses', key);
      if (!saved) return null;
      const age = Date.now() - Date.parse(saved.savedAt);
      return age >= 0 && age < LIFETIME_MS ? saved : null;
    } catch {
      return null;
    }
  }

  private async put(key: string, value: unknown, generation: number): Promise<void> {
    try {
      const db = await this.open();
      // Conferido logo antes de gravar: o que foi pedido antes de um `clear` não volta.
      if (generation !== this.generation) return;
      await db.put('responses', { savedAt: new Date().toISOString(), value }, key);
    } catch {
      // Sem espaço ou banco indisponível: segue sem guardar.
    }
  }

  private open(): Promise<IDBPDatabase<BibleDb>> {
    if (!this.connection) {
      const forget = () => (this.connection = null);
      this.connection = openDB<BibleDb>(this.name, 1, {
        upgrade: (db) => void db.createObjectStore('responses'),
        terminated: forget,
      });
      this.connection.catch(forget);
    }
    return this.connection;
  }
}
