import { TestBed } from '@angular/core/testing';
import { newProgress } from '../core/memorizer';
import { Entry, Review } from '../core/model';
import { IndexedDbStore } from '../data/indexeddb-store';
import { VerseStore } from '../data/verse-store';
import { VerseEvolution } from './verse-evolution';

const now = new Date('2026-12-23T12:00:00.000Z');
const at = now.toISOString();

function entry(id: string, deletedAt: string | null = null): Entry {
  return {
    verse: {
      id,
      reference: 'Ref 1',
      translation: 'BT',
      text: 'casa azul',
      createdAt: at,
      updatedAt: at,
      deletedAt,
    },
    progress: newProgress(id, now),
  };
}

const review = (verseId: string, seconds: number): Review => ({
  id: crypto.randomUUID(),
  verseId,
  step: 2,
  answer: 'effort',
  at,
  attempt: {
    words: 2,
    misses: [{ index: 1, word: 'azul', kind: 'forgotten', typed: '' }],
    slips: 0,
    seconds,
  },
});

describe('VerseEvolution', () => {
  let store: VerseStore;
  let evolution: VerseEvolution;

  beforeEach(() => {
    store = new IndexedDbStore(`decor-evolucao-${crypto.randomUUID()}`);
    TestBed.configureTestingModule({ providers: [{ provide: VerseStore, useValue: store }] });
    evolution = TestBed.inject(VerseEvolution);
  });

  it('junta o versículo e a evolução das suas próprias respostas', async () => {
    await store.saveEntries([entry('a'), entry('b')]);
    await store.recordReview(entry('a').progress, review('a', 42));
    await store.recordReview(entry('b').progress, review('b', 7));

    const found = await evolution.of('a');

    expect(found!.entry).toEqual(entry('a'));
    expect(found!.evolution).toMatchObject({
      attempts: 1,
      seconds: 42,
      first: 0.5,
      hardWords: [{ index: 1, word: 'azul', misses: 1 }],
    });
  });

  it('é null para um versículo apagado ou inexistente', async () => {
    await store.saveEntries([entry('a', at)]);

    expect(await evolution.of('a')).toBeNull();
    expect(await evolution.of('nada')).toBeNull();
  });
});
