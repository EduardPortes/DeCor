import { DBSchema, IDBPDatabase, IDBPTransaction, openDB, StoreNames } from 'idb';
import { Entry, Progress, Review, Settings, Snapshot, Step, Verse } from '../core/model';
import { VerseStore } from './verse-store';

interface DecorDb extends DBSchema {
  verses: { key: string; value: Verse };
  progress: { key: string; value: Progress };
  reviews: {
    key: string;
    value: Review;
    indexes: { at: string; verse: [verseId: string, at: string] };
  };
  settings: { key: 'settings'; value: Settings };
}

type Write<S extends StoreNames<DecorDb>> = (
  tx: IDBPTransaction<DecorDb, S[], 'readwrite'>,
) => Promise<void>;

/** Ler, Completar, Lembrar e Recitar, da versão 1, nos passos de agora. */
const STEP_FROM_V1: Record<number, Step> = { 1: 1, 2: 2, 3: 2, 4: 3 };

const defaultSettings = (): Settings => ({ translationId: '' });

export class IndexedDbStore extends VerseStore {
  private connection: Promise<IDBPDatabase<DecorDb>> | null = null;
  private askedToPersist = false;

  constructor(private readonly name = 'decor') {
    super();
  }

  async listEntries(): Promise<Entry[]> {
    const tx = (await this.open()).transaction(['verses', 'progress']);
    const [verses, progress] = await Promise.all([
      tx.objectStore('verses').getAll(),
      tx.objectStore('progress').getAll(),
    ]);
    const progressById = new Map(progress.map((item) => [item.verseId, item]));
    return verses.flatMap((verse) => {
      const found = progressById.get(verse.id);
      return found && !verse.deletedAt ? [{ verse, progress: found }] : [];
    });
  }

  async getEntry(id: string): Promise<Entry | null> {
    const tx = (await this.open()).transaction(['verses', 'progress']);
    const [verse, progress] = await Promise.all([
      tx.objectStore('verses').get(id),
      tx.objectStore('progress').get(id),
    ]);
    return verse && progress && !verse.deletedAt ? { verse, progress } : null;
  }

  async saveEntries(entries: Entry[]): Promise<void> {
    void this.requestPersistence();
    await this.writeAtomically(['verses', 'progress'], async (tx) => {
      for (const { verse, progress } of entries) {
        await tx.objectStore('verses').put(verse);
        await tx.objectStore('progress').put(progress);
      }
    });
  }

  async saveVerse(verse: Verse): Promise<void> {
    await (await this.open()).put('verses', verse);
  }

  async updateVerse(id: string, change: (verse: Verse) => Verse | null): Promise<void> {
    await this.writeAtomically(['verses'], async (tx) => {
      const verses = tx.objectStore('verses');
      const saved = await verses.get(id);
      const next = saved && !saved.deletedAt ? change(saved) : null;
      if (next) await verses.put(next);
    });
  }

  async recordReview(progress: Progress, review: Review): Promise<void> {
    await this.writeAtomically(['progress', 'reviews'], async (tx) => {
      await tx.objectStore('progress').put(progress);
      await tx.objectStore('reviews').put(review);
    });
  }

  async listReviewsSince(iso: string): Promise<Review[]> {
    return (await this.open()).getAllFromIndex('reviews', 'at', IDBKeyRange.lowerBound(iso));
  }

  async listReviews(verseId: string): Promise<Review[]> {
    // Uma lista fica depois de qualquer texto: vai do primeiro ao último instante do versículo.
    const range = IDBKeyRange.bound([verseId], [verseId, []]);
    return (await this.open()).getAllFromIndex('reviews', 'verse', range);
  }

  async loadSettings(): Promise<Settings> {
    return (await (await this.open()).get('settings', 'settings')) ?? defaultSettings();
  }

  async saveSettings(settings: Settings): Promise<void> {
    await (await this.open()).put('settings', settings, 'settings');
  }

  async readAll(): Promise<Snapshot> {
    const tx = (await this.open()).transaction(['verses', 'progress', 'reviews', 'settings']);
    const [verses, progress, reviews, settings] = await Promise.all([
      tx.objectStore('verses').getAll(),
      tx.objectStore('progress').getAll(),
      tx.objectStore('reviews').getAll(),
      tx.objectStore('settings').get('settings'),
    ]);
    return { verses, progress, reviews, settings: settings ?? defaultSettings() };
  }

  async replaceAll(snapshot: Snapshot): Promise<void> {
    await this.writeAtomically(['verses', 'progress', 'reviews', 'settings'], async (tx) => {
      const verses = tx.objectStore('verses');
      const progress = tx.objectStore('progress');
      const reviews = tx.objectStore('reviews');
      await verses.clear();
      await progress.clear();
      await reviews.clear();
      for (const item of snapshot.verses) await verses.put(item);
      for (const item of snapshot.progress) await progress.put(item);
      for (const item of snapshot.reviews) await reviews.put(item);
      await tx.objectStore('settings').put(snapshot.settings, 'settings');
    });
  }

  /**
   * Grava em várias tabelas, tudo ou nada. `write` só pode esperar por pedidos ao IndexedDB:
   * qualquer outra espera encerra a transação.
   */
  private async writeAtomically<S extends StoreNames<DecorDb>>(
    stores: S[],
    write: Write<S>,
  ): Promise<void> {
    const tx = (await this.open()).transaction(stores, 'readwrite');
    try {
      await write(tx);
      await tx.done;
    } catch (error) {
      // O erro que interessa é o original; o cancelamento também rejeita `done`.
      tx.done.catch(() => {});
      try {
        // Um `put` que lança na hora (DataCloneError) não cancela a transação sozinho.
        tx.abort();
      } catch {
        // O banco já tinha encerrado a transação.
      }
      throw error;
    }
  }

  /**
   * Abre uma vez e reaproveita; esquece a conexão se abrir falhar ou se ela fechar. Se outra
   * janela segura uma versão antiga do banco, a abertura espera e continua quando ela fechar.
   */
  private open(): Promise<IDBPDatabase<DecorDb>> {
    if (!this.connection) {
      const forget = () => (this.connection = null);
      this.connection = openDB<DecorDb>(this.name, 2, {
        upgrade(db, oldVersion, _newVersion, tx) {
          if (oldVersion < 1) {
            db.createObjectStore('verses', { keyPath: 'id' });
            db.createObjectStore('progress', { keyPath: 'verseId' });
            db.createObjectStore('reviews', { keyPath: 'id' }).createIndex('at', 'at');
            db.createObjectStore('settings');
          }
          if (oldVersion < 2) {
            tx.objectStore('reviews').createIndex('verse', ['verseId', 'at']);
            void convertSteps(tx);
          }
        },
        // Uma versão mais nova do app quer abrir o banco: esta janela sai da frente.
        blocking(_currentVersion, _blockedVersion, event) {
          (event.target as IDBDatabase).close();
          forget();
        },
        terminated: forget,
      });
      this.connection.catch(forget);
    }
    return this.connection;
  }

  /** Pede ao navegador, uma vez por sessão, que não apague os dados. A recusa não importa. */
  private async requestPersistence(): Promise<void> {
    if (this.askedToPersist) return;
    this.askedToPersist = true;
    try {
      await navigator.storage?.persist?.();
    } catch {
      // Sem armazenamento persistente o app continua salvando normalmente.
    }
  }
}

/**
 * Passa o progresso da versão 1 para os três passos, na própria transação que muda a versão do
 * banco: acontece uma vez ou, se algo falhar, nenhuma. Datas e memória não mudam.
 */
async function convertSteps(
  tx: IDBPTransaction<DecorDb, StoreNames<DecorDb>[], 'versionchange'>,
): Promise<void> {
  // Quem abre o banco já recebe a falha.
  tx.done.catch(() => {});
  try {
    const store = tx.objectStore('progress');
    for (const progress of await store.getAll()) {
      await store.put({ ...progress, step: STEP_FROM_V1[progress.step] });
    }
  } catch {
    try {
      tx.abort();
    } catch {
      // O banco já tinha cancelado a transação.
    }
  }
}
