import { TestBed } from '@angular/core/testing';
import { newProgress } from '../core/memorizer';
import { Answer, Attempt, Entry, Miss, PlaceAttempt, Progress } from '../core/model';
import { IndexedDbStore } from '../data/indexeddb-store';
import { VerseStore } from '../data/verse-store';
import { ReviewSession } from './review-session';

const now = new Date(2026, 11, 23, 12, 0);

function entry(id: string, second = 0, progress: Partial<Progress> = {}): Entry {
  const createdAt = new Date(2026, 11, 1, 12, 0, second).toISOString();
  return {
    verse: {
      id,
      reference: id,
      translation: 'bl',
      text: 'texto de teste',
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    },
    progress: { ...newProgress(id, now), ...progress },
  };
}

describe('ReviewSession', () => {
  let store: VerseStore;
  let session: ReviewSession;

  beforeEach(() => {
    store = new IndexedDbStore(`decor-session-${crypto.randomUUID()}`);
    TestBed.configureTestingModule({
      providers: [{ provide: VerseStore, useValue: store }, ReviewSession],
    });
    session = TestBed.inject(ReviewSession);
  });

  const reviews = async () => (await store.readAll()).reviews;

  /** Escreve o versículo atual ("texto de teste") com o resultado pedido e passa ao próximo. */
  async function respond(answer: Answer, at = now): Promise<void> {
    const wrong = { byHeart: [], effort: ['texto'], forgot: ['texto', 'de', 'teste'] }[answer];
    const misses = wrong.map((word, index): Miss => ({
      index,
      word,
      kind: 'forgotten',
      typed: '',
    }));
    await session.finish({ words: 3, misses, slips: 0, seconds: 7 }, at);
    await session.advance();
  }

  it('mostra o texto guardado agora quando o versículo aparece de novo', async () => {
    await store.saveEntries([entry('v1'), entry('v2', 1)]);
    await session.start(now);
    await store.updateVerse('v2', (verse) => ({ ...verse, text: 'texto conferido' }));
    expect(session.current()?.verse.text).toBe('texto de teste');

    await respond('byHeart');

    expect(session.current()?.verse).toMatchObject({ id: 'v2', text: 'texto conferido' });
  });

  it('segue com o texto que tinha se não conseguir reler o próximo', async () => {
    await store.saveEntries([entry('v1'), entry('v2', 1)]);
    await session.start(now);
    vi.spyOn(store, 'getEntry').mockRejectedValue(new Error('banco fechado'));

    await respond('byHeart');

    expect(session.current()?.verse).toEqual(entry('v2', 1).verse);
  });

  it('leva um versículo novo até o fim com três respostas de cor', async () => {
    await store.saveEntries([entry('v1')]);
    await session.start(now);
    expect(session.current()).toEqual(entry('v1'));
    expect(session.remaining()).toBe(1);

    for (let step = 1; step <= 3; step++) await respond('byHeart');

    expect(session.current()).toBeNull();
    expect(session.remaining()).toBe(0);
    expect((await store.getEntry('v1'))?.progress.dueOn).toBe('2026-12-24');
    const saved = await reviews();
    expect(saved.map((review) => review.step).sort()).toEqual([1, 2, 3]);
    expect(saved[0]).toMatchObject({ verseId: 'v1', answer: 'byHeart', at: now.toISOString() });
  });

  it('retoma no passo 3 quando recriada após duas respostas', async () => {
    await store.saveEntries([entry('v1')]);
    await session.start(now);
    await respond('byHeart');
    await respond('byHeart');

    const again = TestBed.runInInjectionContext(() => new ReviewSession());
    await again.start(now);

    expect(again.current()?.progress.step).toBe(3);
  });

  it('mantém o versículo esquecido no passo 3', async () => {
    await store.saveEntries([entry('v1', 0, { step: 3 })]);
    await session.start(now);

    await respond('forgot');

    expect(session.current()?.progress).toMatchObject({ step: 2, dueOn: '2026-12-23' });
    expect(session.remaining()).toBe(1);
  });

  it('recoloca o versículo depois de outros dois', async () => {
    await store.saveEntries(['a', 'b', 'c', 'd'].map((id, i) => entry(id, i, { step: 2 })));
    await session.start(now);
    const seen: string[] = [];

    for (let i = 0; i < 4; i++) {
      seen.push(session.current()!.verse.id);
      await respond('effort');
    }

    expect(seen).toEqual(['a', 'b', 'c', 'a']);
    expect(session.remaining()).toBe(4);
  });

  describe('finish e advance', () => {
    const miss = (index: number, word: string): Miss => ({
      index,
      word,
      kind: 'forgotten',
      typed: '',
    });
    const attempt = (misses: Miss[] = [], words = 3): Attempt => ({
      words,
      misses,
      slips: 0,
      seconds: 7,
    });
    const perfect = attempt();
    const oneMiss = attempt([miss(1, 'de')]);
    const allWrong = attempt([miss(0, 'texto'), miss(1, 'de'), miss(2, 'teste')]);

    async function begin(...entries: Entry[]): Promise<void> {
      await store.saveEntries(entries);
      await session.start(now);
    }

    it('grava progresso e tentativa e mantém o versículo até advance', async () => {
      await begin(entry('v1', 0, { step: 3 }), entry('v2', 1));

      expect(await session.finish(oneMiss, now)).toEqual({ answer: 'effort', next: 'amanhã' });

      expect(session.current()).toEqual(entry('v1', 0, { step: 3 }));
      expect(session.remaining()).toBe(2);
      expect((await store.getEntry('v1'))?.progress.dueOn).toBe('2026-12-24');
      expect(await reviews()).toEqual([
        {
          id: expect.any(String),
          verseId: 'v1',
          step: 3,
          answer: 'effort',
          at: now.toISOString(),
          attempt: oneMiss,
        },
      ]);

      await session.advance();

      expect(session.current()?.verse.id).toBe('v2');
      expect(session.remaining()).toBe(1);
    });

    it.each([
      [1, perfect, 'byHeart', 'Completar'],
      [1, allWrong, 'forgot', 'Completar'],
      [2, perfect, 'byHeart', 'De cor'],
      [2, oneMiss, 'effort', 'Completar'],
      [2, allWrong, 'forgot', 'Escrever'],
      [3, perfect, 'byHeart', 'amanhã'],
      [3, allWrong, 'forgot', 'hoje'],
    ] as const)('no passo %s, com %j: %s, %s', async (step, typed, answer, next) => {
      await begin(entry('v1', 0, { step }));
      expect(await session.finish(typed, now)).toEqual({ answer, next });
    });

    it('diz em quantos dias volta', async () => {
      await begin(entry('v1', 0, { step: 3 }));
      await session.finish(perfect, now);
      const later = new Date(2026, 11, 24, 12, 0);
      await session.start(later);

      expect(await session.finish(perfect, later)).toEqual({
        answer: 'byHeart',
        next: 'em 8 dias',
      });
    });

    it('devolve à fila, depois de outros dois, o que ainda é de hoje', async () => {
      await begin(...['a', 'b', 'c', 'd'].map((id, i) => entry(id, i, { step: 2 })));
      const seen: string[] = [];
      for (let i = 0; i < 4; i++) {
        seen.push(session.current()!.verse.id);
        await session.finish(perfect, now);
        await session.advance();
      }
      expect(seen).toEqual(['a', 'b', 'c', 'a']);
      expect(session.current()?.progress).toMatchObject({ verseId: 'b', step: 3 });
    });

    it('dois toques, juntos ou seguidos, gravam uma vez e dão o mesmo resultado', async () => {
      await begin(entry('v1'));
      const results = await Promise.all([
        session.finish(perfect, now),
        session.finish(allWrong, now),
      ]);
      results.push(await session.finish(allWrong, now));

      expect(results).toEqual(Array(3).fill({ answer: 'byHeart', next: 'Completar' }));
      expect(await reviews()).toHaveLength(1);
    });

    it('se a gravação falha nada muda, e dá para repetir', async () => {
      await begin(entry('v1'));
      vi.spyOn(store, 'recordReview').mockRejectedValueOnce(new Error('sem espaço'));

      await expect(session.finish(perfect, now)).rejects.toThrow('sem espaço');
      await session.advance();
      expect(session.current()).toEqual(entry('v1'));
      expect(await store.getEntry('v1')).toEqual(entry('v1'));

      await session.finish(perfect, now);
      await session.advance();
      expect(session.current()?.progress.step).toBe(2);
      expect(await reviews()).toHaveLength(1);
    });

    it('advance sem finish não faz nada, e dois toques passam um versículo só', async () => {
      await begin(entry('a', 0, { step: 3 }), entry('b', 1), entry('c', 2));
      await session.advance();
      expect(session.current()?.verse.id).toBe('a');

      await session.finish(perfect, now);
      await Promise.all([session.advance(), session.advance()]);
      await session.advance();

      expect(session.current()?.verse.id).toBe('b');
      expect(session.remaining()).toBe(2);
    });

    it('advance traz o texto guardado agora', async () => {
      await begin(entry('v1'));
      await session.finish(perfect, now);
      await store.updateVerse('v1', (verse) => ({ ...verse, text: 'texto conferido' }));

      await session.advance();

      expect(session.current()).toMatchObject({
        verse: { text: 'texto conferido' },
        progress: { step: 2 },
      });
    });

    it('sem versículo, finish e hardWords não gravam nem inventam nada', async () => {
      expect(session.current()).toBeNull();
      expect(session.remaining()).toBe(0);
      await session.start(now);
      await expect(session.finish(perfect, now)).rejects.toThrow('Não há versículo em revisão.');
      expect(await session.hardWords()).toEqual([]);
      expect(await reviews()).toEqual([]);
    });

    it('hardWords dá as palavras erradas só na última tentativa medida', async () => {
      await begin(entry('v1', 0, { step: 2 }));
      expect(await session.hardWords()).toEqual([]);

      await session.finish(attempt([miss(0, 'texto')]), now);
      await session.advance();
      await session.finish(attempt([miss(1, 'de'), miss(2, 'teste')]), new Date(+now + 1000));
      await session.advance();
      // Uma resposta da versão antiga, sem medição.
      const at = new Date(+now + 2000).toISOString();
      const old = { id: 'antiga', verseId: 'v1', step: 2, answer: 'effort', at } as const;
      await store.recordReview(session.current()!.progress, old);

      expect(await session.hardWords()).toEqual([1, 2]);
    });

    it('hardWords esquece a palavra que mudou no texto conferido', async () => {
      await begin(entry('v1', 0, { step: 2 }));
      await session.finish(attempt([miss(0, 'texto'), miss(2, 'teste')]), now);
      await store.updateVerse('v1', (verse) => ({ ...verse, text: 'frase de teste' }));
      await session.advance();

      expect(await session.hardWords()).toEqual([2]);
    });
  });

  describe('a referência', () => {
    const yesterday = new Date(2026, 11, 22, 12, 0).toISOString();
    const recited = (
      id: string,
      reference: string,
      second: number,
      progress: Partial<Progress>,
    ) => {
      const item = entry(id, second, { step: 3, updatedAt: yesterday, ...progress });
      return { ...item, verse: { ...item.verse, reference } };
    };
    /** Só a referência venceu. */
    const placeDue = (id: string, second = 0) =>
      recited(id, 'João 3:16', second, {
        dueOn: '2026-12-30',
        place: { dueOn: '2026-12-23', memory: null },
      });
    const given = (verse: number, book = 'JHN'): PlaceAttempt => ({
      book,
      chapter: 3,
      verse,
      seconds: 5,
      learning: false,
    });
    const right = given(16);
    const unknown: PlaceAttempt = { ...right, book: '', chapter: 0, verse: 0 };
    const perfect: Attempt = { words: 3, misses: [], slips: 0, seconds: 7 };

    async function begin(...entries: Entry[]): Promise<void> {
      await store.saveEntries(entries);
      await session.start(now);
    }

    it('reabrir a revisão não dá mais cinco referências novas', async () => {
      const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
      await begin(...ids.map((id, second) => placeDue(id, second)));
      expect(session.remaining()).toBe(5);
      for (const _ of [1, 2, 3]) {
        await session.finishPlace(right, now);
        await session.advance();
      }

      await session.start(now);
      expect(session.remaining()).toBe(2);
      while (session.current()) {
        await session.finishPlace(right, now);
        await session.advance();
      }
      await session.start(now);
      expect(session.current()).toBeNull();
      await session.start(new Date(2026, 11, 24, 12, 0));
      expect(session.remaining()).toBe(5 + 2); // as respondidas voltam no dia seguinte
    });

    it('a referência que passou do limite deixa o texto vencido na fila', async () => {
      const both = recited('ambos', 'João 3:16', 9, {
        dueOn: '2026-12-23',
        place: { dueOn: '2026-12-22', memory: null },
      });
      const older = ['a', 'b', 'c', 'd', 'e'].map((id, second) =>
        recited(id, 'João 3:16', second, {
          dueOn: '2026-12-30',
          place: { dueOn: '2026-12-20', memory: null },
        }),
      );
      await begin(both, ...older);
      expect(session.remaining()).toBe(6);
      for (const _ of older) {
        expect(session.exercise()).toBe('place');
        await session.finishPlace(right, now);
        await session.advance();
      }

      expect(session.current()?.verse.id).toBe('ambos');
      expect(session.exercise()).toBe('text');
      expect(await session.finish(perfect, now)).toMatchObject({ answer: 'byHeart' });
      await session.advance();
      expect(session.current()).toBeNull();
    });

    it('grava a resposta uma vez e mantém o versículo até advance', async () => {
      const item = placeDue('v1');
      await begin(item, entry('v2', 1));

      const results = await Promise.all([
        session.finishPlace(given(17), now),
        session.finishPlace(right, now),
      ]);

      expect(results).toEqual(Array(2).fill({ answer: 'effort', next: 'amanhã' }));
      expect(session.current()).toEqual(item);
      expect(await reviews()).toEqual([
        {
          id: expect.any(String),
          verseId: 'v1',
          step: 3,
          answer: 'effort',
          at: now.toISOString(),
          place: given(17),
        },
      ]);
      expect((await store.getEntry('v1'))?.progress).toEqual({
        ...item.progress,
        updatedAt: now.toISOString(),
        place: { dueOn: '2026-12-24', memory: expect.any(Object), startedOn: '2026-12-23' },
      });

      await session.advance();
      expect(session.current()?.verse.id).toBe('v2');
      expect(session.exercise()).toBe('text');
    });

    it('se a gravação falha nada muda, e dá para repetir', async () => {
      await begin(placeDue('v1'));
      vi.spyOn(store, 'recordReview').mockRejectedValueOnce(new Error('sem espaço'));

      await expect(session.finishPlace(right, now)).rejects.toThrow('sem espaço');
      await session.advance();
      expect(session.current()).toEqual(placeDue('v1'));

      expect(await session.finishPlace(right, now)).toEqual({ answer: 'byHeart', next: 'amanhã' });
      await session.advance();
      expect(session.current()).toBeNull();
      expect(await reviews()).toHaveLength(1);
    });

    it('"Não lembro" vale Esqueci e volta depois de outros dois, ainda como referência', async () => {
      await begin(placeDue('a'), entry('b', 1), entry('c', 2), entry('d', 3));

      expect(await session.finishPlace(unknown, now)).toEqual({ answer: 'forgot', next: 'hoje' });
      await session.advance();
      await respond('byHeart');
      await respond('byHeart');

      expect(session.current()?.verse.id).toBe('a');
      expect(session.exercise()).toBe('place');
    });

    it('o versículo feito em um exercício não volta hoje para o outro', async () => {
      const both = { dueOn: '2026-12-20', updatedAt: yesterday };
      await begin(
        recited('texto', 'João 3:16', 0, { ...both, place: { dueOn: '2026-12-21', memory: null } }),
        recited('ref', 'João 3:16', 1, { ...both, place: { dueOn: '2026-12-19', memory: null } }),
      );

      expect(session.current()?.verse.id).toBe('ref');
      await session.finishPlace(right, now);
      await session.advance();
      expect(session.current()?.verse.id).toBe('texto');
      expect(session.exercise()).toBe('text');
      await session.finish(perfect, now);
      await session.advance();
      expect(session.current()).toBeNull();

      await session.start(now);
      expect(session.current()).toBeNull();
      await session.start(new Date(2026, 11, 24, 12, 0));
      expect(session.remaining()).toBe(2);
    });

    it('a primeira recitação marca a referência para amanhã, só se ela se entende', async () => {
      const first = { dueOn: null, updatedAt: now.toISOString() };
      await begin(recited('v1', 'João 3:16', 0, first), recited('v2', 'Ref 1', 1, first));
      await respond('byHeart');
      await respond('byHeart');

      expect((await store.getEntry('v1'))?.progress.place).toEqual({
        dueOn: '2026-12-24',
        memory: null,
      });
      expect((await store.getEntry('v2'))?.progress).not.toHaveProperty('place');
    });

    it('não aceita a resposta de um exercício no outro', async () => {
      await begin(placeDue('v1'));
      await expect(session.finish(perfect, now)).rejects.toThrow('outro exercício');
      expect(await reviews()).toEqual([]);

      await store.saveVerse({ ...placeDue('v1').verse, deletedAt: now.toISOString() });
      await begin(entry('v2'));
      await expect(session.finishPlace(right, now)).rejects.toThrow('outro exercício');
      expect(await reviews()).toEqual([]);
    });

    describe('ao aprender', () => {
      const learning = (progress: Partial<Progress> = { step: 2 }) => {
        const item = entry('v1', 0, progress);
        return { ...item, verse: { ...item.verse, reference: 'João 3:16' } };
      };

      it('notePlace só guarda a resposta', async () => {
        await begin(learning());
        await session.notePlace(given(16, 'ROM'), now);

        expect(session.current()).toEqual(learning());
        expect((await store.getEntry('v1'))?.progress).toEqual(learning().progress);
        expect(await reviews()).toEqual([
          {
            id: expect.any(String),
            verseId: 'v1',
            step: 2,
            answer: 'forgot',
            at: now.toISOString(),
            place: { ...given(16, 'ROM'), learning: true },
          },
        ]);
        expect(await session.hardWords()).toEqual([]);
      });

      it('não desfaz o progresso de um texto já gravado ou sendo gravado', async () => {
        await begin(learning());
        await Promise.all([session.finish(perfect, now), session.notePlace(right, now)]);
        await session.notePlace(right, now);
        expect((await store.getEntry('v1'))?.progress.step).toBe(3);

        await session.start(now);
        await Promise.all([session.notePlace(right, now), session.finish(perfect, now)]);
        expect((await store.getEntry('v1'))?.progress.dueOn).toBe('2026-12-24');
      });

      it('hardWords continua com os erros da última tentativa do texto', async () => {
        await begin(learning());
        const misses: Miss[] = [{ index: 1, word: 'de', kind: 'forgotten', typed: '' }];
        await session.finish({ ...perfect, misses }, now);
        await session.notePlace(right, new Date(+now + 1000));
        expect(await session.hardWords()).toEqual([1]);
      });

      it('sem versículo ou com referência que não se entende, não grava', async () => {
        await expect(session.notePlace(right, now)).rejects.toThrow('Não há versículo');
        await begin(entry('v1'));
        await expect(session.notePlace(right, now)).rejects.toThrow('referência');
        const wide = { ...entry('v1'), verse: { ...entry('v1').verse, reference: 'João 3:1618' } };
        await begin(wide);
        await expect(session.notePlace(right, now)).rejects.toThrow('referência');
        expect(await reviews()).toEqual([]);
      });
    });
  });
});
