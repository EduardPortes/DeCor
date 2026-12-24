import { TestBed } from '@angular/core/testing';
import { newProgress } from '../core/memorizer';
import { Entry, VerseSource } from '../core/model';
import { Reference } from '../core/reference';
import { BibleError, BibleErrorKind, BibleSource, Passage } from '../data/bible-source';
import { IndexedDbStore } from '../data/indexeddb-store';
import { VerseStore } from '../data/verse-store';
import { FakeBible } from '../../testing/fake-bible';
import { TextRefresh } from './text-refresh';

const now = new Date(2026, 11, 23, 12, 0);
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number, from = now) => new Date(from.getTime() - days * DAY).toISOString();

/** Uma entrada vinda da API, conferida há `age` dias; o capítulo diferencia os versículos. */
function entry(chapter: number, age = 30, text = 'texto antigo'): Entry {
  const id = `v${chapter}`;
  const createdAt = daysAgo(40);
  return {
    verse: {
      id,
      reference: `João ${chapter}:1`,
      translation: 'BT',
      text,
      source: {
        translationId: 't1',
        passageId: `JHN.${chapter}.1`,
        fumsToken: 'token antigo',
        checkedAt: daysAgo(age),
      },
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    },
    progress: { ...newProgress(id, now), step: 3 },
  };
}

class Bible extends FakeBible {
  readonly asked: { chapter: number; options?: { fresh?: boolean } }[] = [];
  errors: Partial<Record<number, BibleErrorKind>> = {};
  purges = 0;
  /** Roda antes de responder: o que acontece no aparelho enquanto a consulta está no ar. */
  meanwhile: () => Promise<unknown> = async () => {};

  override async passage(
    translationId: string,
    ref: Reference,
    options?: { fresh?: boolean },
  ): Promise<Passage> {
    this.asked.push({ chapter: ref.chapter, options });
    await this.meanwhile();
    const kind = this.errors[ref.chapter];
    if (kind) throw new BibleError(kind);
    return {
      text: `texto novo ${ref.chapter}`,
      copyright: '',
      source: source(translationId, ref.chapter),
    };
  }

  override async purgeExpired(): Promise<void> {
    this.purges++;
  }
}

function source(translationId: string, chapter: number): VerseSource {
  return {
    translationId,
    passageId: `JHN.${chapter}.1`,
    fumsToken: 'token novo',
    checkedAt: now.toISOString(),
  };
}

describe('TextRefresh', () => {
  let store: VerseStore;
  let bible: Bible;
  let refresh: TextRefresh;

  beforeEach(() => {
    store = new IndexedDbStore(`decor-refresh-${crypto.randomUUID()}`);
    bible = new Bible();
    TestBed.configureTestingModule({
      providers: [
        { provide: VerseStore, useValue: store },
        { provide: BibleSource, useValue: bible },
      ],
    });
    refresh = TestBed.inject(TextRefresh);
  });

  const chapters = () => bible.asked.map(({ chapter }) => chapter);
  const textOf = async (id: string) => (await store.getEntry(id))?.verse.text;

  it('busca sem cache o que foi conferido há 25 dias ou mais, do mais antigo ao mais novo', async () => {
    await store.saveEntries([entry(1, 25), entry(2, 24), entry(3, 40), entry(4, 0)]);

    await refresh.run(now);

    expect(bible.asked).toEqual([
      { chapter: 3, options: { fresh: true } },
      { chapter: 1, options: { fresh: true } },
    ]);
  });

  it('troca a origem e o texto, sem mexer no progresso', async () => {
    const before = entry(1);
    await store.saveEntries([before]);

    await refresh.run(now);

    expect(await store.getEntry('v1')).toEqual({
      verse: {
        ...before.verse,
        text: 'texto novo 1',
        source: source('t1', 1),
        updatedAt: now.toISOString(),
      },
      progress: before.progress,
    });
  });

  it('confere o texto que continua igual e só atualiza a origem', async () => {
    const before = entry(1, 30, 'texto novo 1');
    await store.saveEntries([before]);

    await refresh.run(now);

    expect((await store.getEntry('v1'))?.verse).toMatchObject({
      text: 'texto novo 1',
      source: source('t1', 1),
      updatedAt: before.verse.updatedAt,
    });
  });

  it('ignora o versículo colado', async () => {
    const pasted = entry(1);
    delete pasted.verse.source;
    await store.saveEntries([pasted]);

    await refresh.run(now);

    expect(bible.asked).toEqual([]);
    expect(await store.getEntry('v1')).toEqual(pasted);
  });

  it('confere no máximo 20 por abertura', async () => {
    await store.saveEntries(Array.from({ length: 25 }, (_, i) => entry(i + 1, 60 - i)));

    await refresh.run(now);
    await refresh.run(now);

    expect(chapters()).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it('faz uma consulta por vez', async () => {
    await store.saveEntries([entry(1), entry(2), entry(3)]);
    let open = 0;
    let most = 0;
    bible.meanwhile = async () => {
      most = Math.max(most, ++open);
      await new Promise((resolve) => setTimeout(resolve, 5));
      open--;
    };

    await refresh.run(now);

    expect(most).toBe(1);
    expect(chapters()).toHaveLength(3);
  });

  it.each<BibleErrorKind>(['offline', 'limit', 'no-key', 'invalid-key'])(
    'para no primeiro erro "%s", sem mudar nada',
    async (kind) => {
      const first = entry(1, 40);
      await store.saveEntries([first, entry(2, 30)]);
      bible.errors = { 1: kind };

      await expect(refresh.run(now)).resolves.toBeUndefined();

      expect(chapters()).toEqual([1]);
      expect(await store.getEntry('v1')).toEqual(first);
      expect(await textOf('v2')).toBe('texto antigo');
    },
  );

  it.each<BibleErrorKind>(['offline', 'no-key'])(
    'depois de "%s", tenta de novo quando o app volta',
    async (kind) => {
      await store.saveEntries([entry(1, 40), entry(2, 30)]);
      bible.errors = { 1: kind };
      await refresh.run(now);
      bible.errors = {};

      await refresh.run(now);

      expect(chapters()).toEqual([1, 1, 2]);
    },
  );

  it.each<BibleErrorKind>(['limit', 'invalid-key'])(
    'depois de "%s", só tenta de novo em outro dia',
    async (kind) => {
      await store.saveEntries([entry(1, 40)]);
      bible.errors = { 1: kind };
      await refresh.run(now);
      bible.errors = {};

      await refresh.run(new Date(2026, 11, 23, 23, 59));
      expect(chapters()).toEqual([1]);

      await refresh.run(new Date(2026, 11, 24, 0, 1));
      expect(chapters()).toEqual([1, 1]);
    },
  );

  it('conta a consulta interrompida entre as 20 da abertura', async () => {
    await store.saveEntries(Array.from({ length: 25 }, (_, i) => entry(i + 1, 60 - i)));
    bible.errors = { 11: 'offline' };
    await refresh.run(now);
    bible.errors = {};
    bible.asked.length = 0;

    await refresh.run(now);
    await refresh.run(now);

    expect(chapters()).toEqual(Array.from({ length: 9 }, (_, i) => i + 11));
  });

  it('não passa de 20 consultas no dia, por mais que o app volte sem rede', async () => {
    await store.saveEntries([entry(1)]);
    bible.errors = { 1: 'offline' };

    for (let i = 0; i < 25; i++) await refresh.run(now);

    expect(chapters()).toHaveLength(20);
  });

  it('a falta de chave não gasta as consultas, porque nada é pedido', async () => {
    await store.saveEntries(Array.from({ length: 25 }, (_, i) => entry(i + 1, 60 - i)));
    bible.errors = { 1: 'no-key' };
    for (let i = 0; i < 25; i++) await refresh.run(now);
    bible.errors = {};
    bible.asked.length = 0;

    await refresh.run(now);

    expect(chapters()).toHaveLength(20);
  });

  it('a consulta cuja gravação falhou também conta', async () => {
    await store.saveEntries(Array.from({ length: 25 }, (_, i) => entry(i + 1, 60 - i)));
    vi.spyOn(store, 'updateVerse').mockRejectedValueOnce(new Error('sem espaço'));
    await refresh.run(now);
    expect(chapters()).toEqual([1]);

    await refresh.run(now);

    expect(chapters()).toHaveLength(20);
  });

  it.each<BibleErrorKind>(['forbidden', 'not-found', 'no-translation', 'failed'])(
    'pula o versículo com erro "%s", anota a tentativa e segue',
    async (kind) => {
      const first = entry(1, 40);
      await store.saveEntries([first, entry(2, 30)]);
      bible.errors = { 1: kind };

      await refresh.run(now);

      expect(await store.getEntry('v1')).toEqual({
        ...first,
        verse: {
          ...first.verse,
          source: { ...first.verse.source!, triedAt: now.toISOString() },
        },
      });
      expect(await textOf('v2')).toBe('texto novo 2');
    },
  );

  it('os que sempre falham não ocupam as 20 vagas para sempre', async () => {
    await store.saveEntries(Array.from({ length: 25 }, (_, i) => entry(i + 1, 60 - i)));
    bible.errors = Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [i + 1, 'forbidden' as const]),
    );
    await refresh.run(now);
    bible.asked.length = 0;

    await refresh.run(new Date(2026, 11, 24, 12, 0));

    expect(chapters().slice(0, 5)).toEqual([21, 22, 23, 24, 25]);
    expect(chapters()).toHaveLength(20);
  });

  it('ordena pela última conferência ou tentativa e esquece a tentativa quando dá certo', async () => {
    const tried = entry(1, 60);
    tried.verse.source!.triedAt = daysAgo(1);
    await store.saveEntries([tried, entry(2, 30)]);

    await refresh.run(now);

    expect(chapters()).toEqual([2, 1]);
    expect((await store.getEntry('v1'))?.verse.source).toStrictEqual(source('t1', 1));
  });

  it('quem decide se está vencido é a conferência, não a tentativa', async () => {
    const checked = entry(1, 10);
    checked.verse.source!.triedAt = daysAgo(40);
    await store.saveEntries([checked]);

    await refresh.run(now);

    expect(bible.asked).toEqual([]);
  });

  it('não anota a tentativa em um versículo alterado durante a consulta', async () => {
    const before = entry(1);
    await store.saveEntries([before]);
    const changed = { ...before.verse, text: 'escrito à mão', source: undefined };
    bible.errors = { 1: 'forbidden' };
    bible.meanwhile = () => store.saveVerse(changed);

    await refresh.run(now);

    expect((await store.readAll()).verses).toEqual([changed]);
  });

  it('uma referência que não se entende não ocupa vaga', async () => {
    const odd = entry(1, 60);
    odd.verse.reference = 'sem referência';
    await store.saveEntries([odd, ...Array.from({ length: 20 }, (_, i) => entry(i + 2))]);

    await refresh.run(now);

    expect(chapters()).toHaveLength(20);
  });

  it('não falha quando o banco falha, e tenta de novo na próxima vez', async () => {
    await store.saveEntries([entry(1)]);
    vi.spyOn(store, 'listEntries').mockRejectedValueOnce(new Error('banco fechado'));

    await expect(refresh.run(now)).resolves.toBeUndefined();
    await refresh.run(now);

    expect(await textOf('v1')).toBe('texto novo 1');
  });

  it('depois de terminar, só volta a conferir em outro dia local', async () => {
    await store.saveEntries([entry(1)]);
    await refresh.run(now);
    await store.saveEntries([entry(2)]);

    await refresh.run(new Date(2026, 11, 23, 23, 59));
    expect(chapters()).toEqual([1]);

    await refresh.run(new Date(2026, 11, 24, 0, 1));
    expect(chapters()).toEqual([1, 2]);
  });

  it('não começa outra conferência enquanto uma está em andamento', async () => {
    await store.saveEntries([entry(1)]);

    await Promise.all([refresh.run(now), refresh.run(now)]);

    expect(chapters()).toEqual([1]);
  });

  it('confere de novo a data que ficou no futuro (relógio atrasado)', async () => {
    await store.saveEntries([entry(1, -2)]);

    await refresh.run(now);

    expect(chapters()).toEqual([1]);
  });

  it('pede para apagar os textos vencidos, mesmo sem versículos', async () => {
    await refresh.run(now);

    expect(bible.purges).toBe(1);
    expect(bible.asked).toEqual([]);
  });

  it('não desfaz uma resposta dada durante a consulta', async () => {
    const before = entry(1);
    await store.saveEntries([before]);
    const answered = { ...before.progress, step: 4 as const, updatedAt: now.toISOString() };
    bible.meanwhile = () =>
      store.recordReview(answered, {
        id: 'r1',
        verseId: 'v1',
        step: 3,
        answer: 'byHeart',
        at: now.toISOString(),
      });

    await refresh.run(now);

    expect(await store.getEntry('v1')).toMatchObject({
      verse: { text: 'texto novo 1' },
      progress: answered,
    });
  });

  it.each([
    ['apagado', { deletedAt: now.toISOString() }],
    ['com outro texto', { text: 'escrito à mão' }],
    ['sem a origem', { source: undefined }],
    ['com outra origem', { source: source('t2', 1) }],
  ])('não grava por cima de um versículo %s durante a consulta', async (_, change) => {
    const before = entry(1);
    await store.saveEntries([before]);
    const changed = { ...before.verse, ...change };
    bible.meanwhile = () => store.saveVerse(changed);

    await refresh.run(now);

    expect((await store.readAll()).verses).toEqual([changed]);
  });
});
