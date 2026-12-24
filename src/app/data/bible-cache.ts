import { DBSchema, IDBPDatabase, openDB } from 'idb';

interface BibleDb extends DBSchema {
  responses: { key: string; value: { savedAt: string; owner: string; value: unknown } };
}

const LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

const isAlive = (savedAt: string) => Date.now() - Date.parse(savedAt) < LIFETIME_MS;

/**
 * Respostas da API.Bible por 30 dias, em um banco separado dos dados do usuário. Se o banco
 * falhar, tudo continua vindo da rede.
 */
export class BibleCache {
  private connection: Promise<IDBPDatabase<BibleDb>> | null = null;
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(private readonly name = 'decor-bible') {}

  /**
   * Devolve o que está guardado em `key` ou chama `load` e guarda o resultado. Falhas não são
   * guardadas, nem listas vazias. `fresh` ignora o que está guardado.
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
    this.inFlight.clear();
    // Primeiro o dono: mesmo que o banco não apague, o que ficou não é mais lido.
    try {
      localStorage.removeItem(this.ownerKey);
    } catch {
      // Com o armazenamento bloqueado o banco já não é usado.
    }
    try {
      await (await this.open()).clear('responses');
    } catch {
      // Banco indisponível: não há o que apagar que possa ser lido.
    }
  }

  /** Apaga os vencidos agora: o app pode ficar aberto por dias sem reabrir o banco. */
  async purge(): Promise<void> {
    try {
      await purgeExpired(await this.open());
    } catch {
      // Banco indisponível: o que venceu também não é lido.
    }
  }

  private async resolve<T>(key: string, load: () => Promise<T>, fresh: boolean): Promise<T> {
    const owner = this.owner(); // o de quando o pedido começou
    if (!owner) return load();
    if (!fresh) {
      const saved = await this.get(key, owner);
      if (saved) return saved.value as T;
    }
    const value = await load();
    if (!(Array.isArray(value) && value.length === 0)) await this.put(key, value, owner);
    return value;
  }

  private get ownerKey(): string {
    return `${this.name}.owner`;
  }

  /**
   * Identificador aleatório de quem pode ler o que está guardado; `clear` o descarta, e nasce
   * outro. Não vem da chave da API. `null` quando o `localStorage` está bloqueado.
   */
  private owner(): string | null {
    try {
      let owner = localStorage.getItem(this.ownerKey);
      if (!owner) {
        owner = crypto.randomUUID();
        localStorage.setItem(this.ownerKey, owner);
      }
      return owner;
    } catch {
      return null;
    }
  }

  /** Só o que é deste dono e ainda não venceu. */
  private async get(key: string, owner: string): Promise<{ value: unknown } | null> {
    try {
      const saved = await (await this.open()).get('responses', key);
      if (!saved || saved.owner !== owner || !isAlive(saved.savedAt)) return null;
      // Data no futuro é relógio atrasado: melhor buscar de novo.
      return Date.parse(saved.savedAt) <= Date.now() ? saved : null;
    } catch {
      return null;
    }
  }

  private async put(key: string, value: unknown, owner: string): Promise<void> {
    try {
      const db = await this.open();
      // Conferido logo antes de gravar: o que foi pedido antes de um `clear` não volta.
      if (owner !== this.owner()) return;
      await db.put('responses', { savedAt: new Date().toISOString(), owner, value }, key);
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
      }).then(async (db) => {
        await purgeExpired(db).catch(() => {});
        return db;
      });
      this.connection.catch(forget);
    }
    return this.connection;
  }
}

/** O texto é licenciado: o que venceu não fica no aparelho. */
async function purgeExpired(db: IDBPDatabase<BibleDb>): Promise<void> {
  const tx = db.transaction('responses', 'readwrite');
  // Um erro já chega por quem percorre; sem isto `done` rejeitaria sem ninguém ouvindo.
  tx.done.catch(() => {});
  for (let cursor = await tx.store.openCursor(); cursor; cursor = await cursor.continue()) {
    if (!isAlive(cursor.value.savedAt)) await cursor.delete();
  }
  await tx.done;
}
