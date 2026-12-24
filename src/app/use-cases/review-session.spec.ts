import { TestBed } from '@angular/core/testing';
import { newProgress } from '../core/memorizer';
import { Answer, Attempt, Entry, Miss, Progress } from '../core/model';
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

  async function answerAll(...answers: Answer[]): Promise<void> {
    for (const answer of answers) await session.answer(answer, now);
  }

  it('mostra o texto guardado agora quando o versículo aparece de novo', async () => {
    await store.saveEntries([entry('v1'), entry('v2', 1)]);
    await session.start(now);
    await store.updateVerse('v2', (verse) => ({ ...verse, text: 'texto conferido' }));
    expect(session.current()?.verse.text).toBe('texto de teste');

    await session.answer('byHeart', now);

    expect(session.current()?.verse).toMatchObject({ id: 'v2', text: 'texto conferido' });
  });

  it('segue com o texto que tinha se não conseguir reler o próximo', async () => {
    await store.saveEntries([entry('v1'), entry('v2', 1)]);
    await session.start(now);
    vi.spyOn(store, 'getEntry').mockRejectedValue(new Error('banco fechado'));

    await session.answer('byHeart', now);

    expect(session.current()?.verse).toEqual(entry('v2', 1).verse);
  });

  it('começa vazia e, sem versículo, ignora respostas', async () => {
    expect(session.current()).toBeNull();
    expect(session.remaining()).toBe(0);
    await session.start(now);
    const save = vi.spyOn(store, 'recordReview');

    await session.answer('byHeart', now);

    expect(save).not.toHaveBeenCalled();
    expect(() => session.hints(now)).toThrow('Não há versículo em revisão.');
  });

  it('leva um versículo novo até o fim com três respostas de cor', async () => {
    await store.saveEntries([entry('v1')]);
    await session.start(now);
    expect(session.current()).toEqual(entry('v1'));
    expect(session.remaining()).toBe(1);

    await answerAll('byHeart', 'byHeart', 'byHeart');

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
    await answerAll('byHeart', 'byHeart');

    const again = TestBed.runInInjectionContext(() => new ReviewSession());
    await again.start(now);

    expect(again.current()?.progress.step).toBe(3);
  });

  it('mantém o versículo esquecido no passo 3', async () => {
    await store.saveEntries([entry('v1', 0, { step: 3 })]);
    await session.start(now);

    await session.answer('forgot', now);

    expect(session.current()?.progress).toMatchObject({ step: 2, dueOn: '2026-12-23' });
    expect(session.remaining()).toBe(1);
  });

  it('recoloca o versículo depois de outros dois', async () => {
    await store.saveEntries(['a', 'b', 'c', 'd'].map((id, i) => entry(id, i, { step: 2 })));
    await session.start(now);
    const seen: string[] = [];

    for (let i = 0; i < 4; i++) {
      seen.push(session.current()!.verse.id);
      await session.answer('effort', now);
    }

    expect(seen).toEqual(['a', 'b', 'c', 'a']);
    expect(session.remaining()).toBe(4);
  });

  it('dá as dicas do versículo atual', async () => {
    await store.saveEntries([entry('v1', 0, { step: 3 })]);
    await session.start(now);

    expect(session.hints(now)).toEqual({ forgot: 'hoje', effort: 'amanhã', byHeart: 'amanhã' });
  });

  it('grava uma revisão só no toque duplo', async () => {
    await store.saveEntries([entry('v1')]);
    await session.start(now);

    await Promise.all([session.answer('byHeart', now), session.answer('byHeart', now)]);

    expect(await reviews()).toHaveLength(1);
    expect(session.current()?.progress.step).toBe(2);
  });

  it('não muda quando a gravação falha e aceita nova tentativa', async () => {
    await store.saveEntries([entry('v1')]);
    await session.start(now);
    vi.spyOn(store, 'recordReview').mockRejectedValueOnce(new Error('sem espaço'));

    await expect(session.answer('byHeart', now)).rejects.toThrow('sem espaço');
    expect(session.current()).toEqual(entry('v1'));
    expect(session.remaining()).toBe(1);

    await session.answer('byHeart', now);

    expect(session.current()?.progress.step).toBe(2);
    expect(await reviews()).toHaveLength(1);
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
      await session.answer('effort', new Date(+now + 2000));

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
});
