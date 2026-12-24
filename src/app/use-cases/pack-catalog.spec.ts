import { TestBed } from '@angular/core/testing';
import { PACKS } from '../core/packs';
import { Reference, formatReference } from '../core/reference';
import { BibleError, BibleSource, Passage, Translation } from '../data/bible-source';
import { IndexedDbStore } from '../data/indexeddb-store';
import { VerseStore } from '../data/verse-store';
import { PackCatalog } from './pack-catalog';
import { Verses } from './verses';

const now = new Date('2026-12-23T12:00:00.000Z');
const first: Translation = { id: 't1', name: 'Primeira', abbreviation: 'PT', copyright: '' };
const second: Translation = { id: 't2', name: 'Segunda', abbreviation: '', copyright: '' };
const pack = PACKS[0];
const choose = 'Escolha uma tradução no painel da API.Bible.';

function passageOf(translationId: string, ref: Reference): Passage {
  const reference = formatReference(ref);
  return {
    text: `texto de ${reference}`,
    copyright: '',
    source: {
      translationId,
      passageId: `${ref.book}.${ref.chapter}.${ref.from}`,
      fumsToken: 'fums-de-teste',
      checkedAt: now.toISOString(),
    },
  };
}

function fakeBible() {
  return {
    translations: vi.fn(async () => [first, second]),
    books: vi.fn(async (_translationId: string) => [{ book: 'JHN', chapters: [1, 2] }]),
    verses: vi.fn(async (_translationId: string, _book: string, _chapter: number) => [1, 2, 3]),
    passage: vi.fn(async (translationId: string, ref: Reference) => passageOf(translationId, ref)),
    viewed: vi.fn(),
  };
}

describe('PackCatalog', () => {
  let database: string;
  let bible: ReturnType<typeof fakeBible>;
  let catalog: PackCatalog;
  let verses: Verses;

  function start(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: VerseStore, useValue: new IndexedDbStore(database) },
        { provide: BibleSource, useValue: bible },
      ],
    });
    catalog = TestBed.inject(PackCatalog);
    verses = TestBed.inject(Verses);
  }

  beforeEach(() => {
    database = `decor-packs-${crypto.randomUUID()}`;
    bible = fakeBible();
    start();
  });

  const inOrder = async () =>
    (await verses.list()).sort((a, b) => a.verse.createdAt.localeCompare(b.verse.createdAt));
  const addedOf = async (packId: string) =>
    (await catalog.open(packId)).filter((verse) => verse.added).map((verse) => verse.reference);

  describe('tradução', () => {
    it('sem escolha, vale a primeira disponível', async () => {
      expect(await catalog.translations()).toEqual([first, second]);
      expect(await catalog.selectedTranslation()).toEqual(first);
    });

    it('a escolhida permanece em uma nova instância', async () => {
      await catalog.selectTranslation('t2');
      start();

      expect(await catalog.selectedTranslation()).toEqual(second);
    });

    it('a que sumiu da chave dá lugar à primeira, sem perder a escolha', async () => {
      await catalog.selectTranslation('t2');
      bible.translations.mockResolvedValueOnce([first]);

      expect(await catalog.selectedTranslation()).toEqual(first);
      expect(await catalog.selectedTranslation()).toEqual(second);
    });

    it('é null quando a chave não alcança nenhuma', async () => {
      bible.translations.mockResolvedValue([]);

      expect(await catalog.selectedTranslation()).toBeNull();
    });
  });

  describe('books, verses e passage', () => {
    it('usam a tradução escolhida', async () => {
      await catalog.selectTranslation('t2');
      const ref = { book: 'JHN', chapter: 3, from: 16, to: 16 };

      expect(await catalog.books()).toEqual([{ book: 'JHN', chapters: [1, 2] }]);
      expect(await catalog.verses('JHN', 3)).toEqual([1, 2, 3]);
      expect(await catalog.passage(ref)).toEqual(passageOf('t2', ref));

      expect(bible.books).toHaveBeenCalledWith('t2');
      expect(bible.verses).toHaveBeenCalledWith('t2', 'JHN', 3);
      expect(bible.passage).toHaveBeenCalledWith('t2', ref);
      expect(bible.viewed).not.toHaveBeenCalled();
    });

    it('sem nenhuma tradução pedem para escolher uma', async () => {
      bible.translations.mockResolvedValue([]);
      const ref = { book: 'JHN', chapter: 3, from: 16, to: 16 };

      await expect(catalog.books()).rejects.toThrow(choose);
      await expect(catalog.verses('JHN', 3)).rejects.toThrow(choose);
      await expect(catalog.passage(ref)).rejects.toThrow(choose);
      await expect(catalog.add(['João 3:16'], now)).rejects.toThrow(choose);
    });

    it('repassam o BibleError como veio', async () => {
      const error = new BibleError('offline');
      bible.books.mockRejectedValue(error);

      await expect(catalog.books()).rejects.toBe(error);
    });
  });

  describe('add', () => {
    it('cria os versículos no passo 1, na ordem do pacote, com a origem', async () => {
      const references = [...PACKS[5].references];
      // Os primeiros demoram mais: a ordem não pode vir da chegada.
      bible.passage.mockImplementation(async (translationId, ref) => {
        const position = references.indexOf(formatReference(ref));
        await new Promise((resolve) => setTimeout(resolve, references.length - position));
        return passageOf(translationId, ref);
      });

      expect(references).toHaveLength(12);
      expect(await catalog.add(references, now)).toEqual({ added: 12, skipped: 0 });

      const entries = await inOrder();
      expect(entries.map(({ verse }) => verse.reference)).toEqual(references);
      expect(entries.every(({ progress }) => progress.step === 1)).toBe(true);
      const ref = { book: 'PSA', chapter: 23, from: 1, to: 1 };
      expect(entries[0].verse).toMatchObject({
        translation: 'PT',
        text: 'texto de Salmos 23:1',
        source: passageOf('t1', ref).source,
      });
      expect(bible.viewed).not.toHaveBeenCalled();
    });

    it('usa o nome quando a tradução não tem abreviação', async () => {
      await catalog.selectTranslation('t2');

      await catalog.add(['João 3:16'], now);

      expect((await verses.list())[0].verse.translation).toBe('Segunda');
    });

    it('repetir não busca texto algum', async () => {
      const references = [...PACKS[5].references];
      await catalog.add(references, now);
      bible.passage.mockClear();

      expect(await catalog.add(references, now)).toEqual({ added: 0, skipped: 12 });
      expect(bible.passage).not.toHaveBeenCalled();
    });

    it('busca só o que falta e conta as repetidas da própria lista', async () => {
      await catalog.add(['João 3:16'], now);
      bible.passage.mockClear();

      const result = await catalog.add(['João 3:16', 'Romanos 3:23', 'Romanos 3:23'], now);

      expect(result).toEqual({ added: 1, skipped: 2 });
      expect(bible.passage).toHaveBeenCalledTimes(1);
    });

    it('guarda a referência no formato canônico', async () => {
      await catalog.add(['jo 3.16'], now);

      expect((await verses.list())[0].verse.reference).toBe('João 3:16');
      expect(await catalog.add(['João 3:16'], now)).toEqual({ added: 0, skipped: 1 });
    });

    it('reconhece o que foi salvo com outra grafia', async () => {
      const store = TestBed.inject(VerseStore);
      await verses.add(
        [{ reference: 'João 3:16', translation: 'PT', text: 'texto de teste' }],
        now,
      );
      const [{ verse }] = await verses.list();
      await store.saveVerse({ ...verse, reference: 'Jo 3:16' });

      expect(await addedOf(pack.id)).toEqual(['João 3:16']);
      expect(await catalog.add(['João 3:16'], now)).toEqual({ added: 0, skipped: 1 });
    });

    it('usa os textos já lidos, menos os de outra tradução', async () => {
      const read = (translationId: string, reference: string) => {
        const [chapter, from] = [3, Number(reference.split(':')[1])];
        const passage = passageOf(translationId, { book: 'ROM', chapter, from, to: from });
        return [reference, { ...passage, text: `lido em ${translationId}` }] as const;
      };
      const known = new Map([read('t1', 'Romanos 3:23'), read('t2', 'Romanos 3:24')]);

      await catalog.add(['Romanos 3:23', 'Romanos 3:24'], now, known);

      expect((await inOrder()).map(({ verse }) => verse.text)).toEqual([
        'lido em t1',
        'texto de Romanos 3:24',
      ]);
      expect(bible.passage).toHaveBeenCalledTimes(1);
    });

    it('faz no máximo 4 pedidos ao mesmo tempo', async () => {
      let running = 0;
      let peak = 0;
      bible.passage.mockImplementation(async (translationId, ref) => {
        peak = Math.max(peak, ++running);
        await new Promise((resolve) => setTimeout(resolve, 1));
        running--;
        return passageOf(translationId, ref);
      });

      await catalog.add([...pack.references], now);

      expect(peak).toBe(4);
    });

    it('se um texto falha, nada é salvo, o erro chega e os pedidos param', async () => {
      const error = new BibleError('limit');
      bible.passage.mockImplementation(async (translationId, ref) => {
        if (ref.book === 'ROM') throw error;
        return passageOf(translationId, ref);
      });

      await expect(catalog.add([...pack.references], now)).rejects.toBe(error);

      expect(await verses.list()).toEqual([]);
      expect(bible.passage.mock.calls.length).toBeLessThan(pack.references.length);
    });

    it('referência que não se entende é erro antes de qualquer pedido', async () => {
      await expect(catalog.add(['João 3:16', 'isto não'], now)).rejects.toThrow(
        new Error('Referência inválida: isto não'),
      );

      expect(bible.translations).not.toHaveBeenCalled();
      expect(bible.passage).not.toHaveBeenCalled();
    });
  });

  describe('open', () => {
    it('lista o pacote e marca só o que já está na tradução escolhida', async () => {
      await verses.add(
        [
          { reference: 'João 3:16', translation: 'PT', text: 'texto de teste' },
          { reference: 'Romanos 3:23', translation: 'Segunda', text: 'texto de teste' },
        ],
        now,
      );

      expect((await catalog.open(pack.id)).map((verse) => verse.reference)).toEqual(
        pack.references,
      );
      expect(await addedOf(pack.id)).toEqual(['João 3:16']);
      await catalog.selectTranslation('t2');
      expect(await addedOf(pack.id)).toEqual(['Romanos 3:23']);
      expect(bible.passage).not.toHaveBeenCalled();
    });

    it.each(['no-key', 'offline'] as const)('com %s compara só a referência', async (kind) => {
      await verses.add(
        [{ reference: 'Romanos 3:23', translation: 'qualquer', text: 'texto de teste' }],
        now,
      );
      bible.translations.mockRejectedValue(new BibleError(kind));

      expect(await addedOf(pack.id)).toEqual(['Romanos 3:23']);
    });

    it('recusa um pacote que não existe', async () => {
      await expect(catalog.open('nada')).rejects.toThrow(new Error('Pacote desconhecido: nada'));
    });
  });
});
