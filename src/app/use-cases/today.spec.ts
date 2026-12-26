import { TestBed } from '@angular/core/testing';
import { newProgress } from '../core/memorizer';
import { Entry, Progress, Review, Verse } from '../core/model';
import { IndexedDbStore } from '../data/indexeddb-store';
import { VerseStore } from '../data/verse-store';
import { Today } from './today';

const now = new Date(2026, 11, 23, 12, 0);

function entry(id: string, progress: Partial<Progress> = {}, verse: Partial<Verse> = {}): Entry {
  const createdAt = new Date(2026, 11, 1, 12, 0).toISOString();
  return {
    verse: {
      id,
      reference: id,
      translation: 'bl',
      text: 'texto de teste',
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
      ...verse,
    },
    progress: { ...newProgress(id, now), ...progress },
  };
}

const done = { step: 3, dueOn: '2026-12-24' } as const;

describe('Today', () => {
  let store: VerseStore;
  let today: Today;

  beforeEach(() => {
    store = new IndexedDbStore(`decor-today-${crypto.randomUUID()}`);
    TestBed.configureTestingModule({ providers: [{ provide: VerseStore, useValue: store }] });
    today = TestBed.inject(Today);
  });

  async function review(item: Entry, at: Date): Promise<void> {
    const record: Review = {
      id: crypto.randomUUID(),
      verseId: item.verse.id,
      step: 3,
      answer: 'byHeart',
      at: at.toISOString(),
    };
    await store.recordReview(item.progress, record);
  }

  it('sem versículos não há o que fazer', async () => {
    expect(await today.summary(now)).toEqual({
      remaining: 0,
      doneToday: 0,
      next: null,
      exercise: null,
    });
  });

  it('conta o que falta e mostra o próximo', async () => {
    const due = entry('vencido', { step: 3, dueOn: '2026-12-23' });
    await store.saveEntries([entry('novo'), due, entry('depois', done)]);

    expect(await today.summary(now)).toEqual({
      remaining: 2,
      doneToday: 0,
      next: due,
      exercise: 'text',
    });
  });

  it('conta como feitos só os revisados hoje que saíram da fila, uma vez cada', async () => {
    const finished = entry('feito', done);
    const pending = entry('pendente', { step: 2 });
    const yesterday = entry('ontem', done);
    const deleted = entry('apagado', done, { deletedAt: now.toISOString() });
    await store.saveEntries([finished, pending, yesterday, deleted]);
    await review(finished, new Date(2026, 11, 23, 0, 0));
    await review(finished, now);
    await review(pending, now);
    await review(yesterday, new Date(2026, 11, 22, 23, 59, 59, 999));
    await review(deleted, now);

    expect(await today.summary(now)).toEqual({
      remaining: 1,
      doneToday: 1,
      next: pending,
      exercise: 'text',
    });
  });

  describe('com a referência', () => {
    const updatedAt = new Date(2026, 11, 22, 12, 0).toISOString();
    const placeDue = (id: string) =>
      entry(
        id,
        { step: 3, dueOn: '2026-12-30', updatedAt, place: { dueOn: '2026-12-23', memory: null } },
        { reference: 'João 3:16' },
      );

    it('diz o exercício do próximo, só para quem aceita', async () => {
      const item = placeDue('v1');
      await store.saveEntries([item]);

      expect(await today.summary(now)).toMatchObject({ remaining: 0, next: null, exercise: null });
      expect(await today.summary(now, true)).toEqual({
        remaining: 1,
        doneToday: 0,
        next: item,
        exercise: 'place',
      });
    });

    it('conta cada exercício uma vez, e não a resposta dada ao aprender', async () => {
      const place = { book: 'JHN', chapter: 3, verse: 16, seconds: 5 };
      const respond = (item: Entry, learning: boolean, answer: Review['answer']) =>
        store.recordReview(item.progress, {
          id: crypto.randomUUID(),
          verseId: item.verse.id,
          step: 3,
          answer,
          at: now.toISOString(),
          place: { ...place, learning },
        });
      const later = { ...placeDue('feito').progress, updatedAt: now.toISOString() };
      const finished = { ...placeDue('feito'), progress: { ...later, place: undefined } };
      const noted = entry('anotado', done);
      await store.saveEntries([finished, noted, placeDue('falta')]);
      await respond(finished, false, 'forgot');
      await respond(finished, false, 'byHeart');
      await respond(noted, true, 'byHeart');

      expect(await today.summary(now, true)).toMatchObject({ remaining: 1, doneToday: 1 });
    });
  });
});
