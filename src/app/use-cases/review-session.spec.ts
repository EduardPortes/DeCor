import { TestBed } from '@angular/core/testing';
import { newProgress } from '../core/memorizer';
import { Answer, Entry, Progress } from '../core/model';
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

  it('leva um versículo novo até o fim com quatro respostas de cor', async () => {
    await store.saveEntries([entry('v1')]);
    await session.start(now);
    expect(session.current()).toEqual(entry('v1'));
    expect(session.remaining()).toBe(1);

    await answerAll('byHeart', 'byHeart', 'byHeart', 'byHeart');

    expect(session.current()).toBeNull();
    expect(session.remaining()).toBe(0);
    expect((await store.getEntry('v1'))?.progress.dueOn).toBe('2026-12-24');
    const saved = await reviews();
    expect(saved.map((review) => review.step).sort()).toEqual([1, 2, 3, 4]);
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

  it('mantém o versículo esquecido no passo 4', async () => {
    await store.saveEntries([entry('v1', 0, { step: 4 })]);
    await session.start(now);

    await session.answer('forgot', now);

    expect(session.current()?.progress).toMatchObject({ step: 3, dueOn: '2026-12-23' });
    expect(session.remaining()).toBe(1);
  });

  it('recoloca o versículo depois de outros dois', async () => {
    await store.saveEntries([entry('a', 1), entry('b', 2), entry('c', 3), entry('d', 4)]);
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
    await store.saveEntries([entry('v1', 0, { step: 4 })]);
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
});
