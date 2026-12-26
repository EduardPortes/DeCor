import { TestBed } from '@angular/core/testing';
import { createMemorizer, newProgress } from '../core/memorizer';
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

    it('diz o exercício do próximo', async () => {
      const item = placeDue('v1');
      await store.saveEntries([item]);

      expect(await today.summary(now)).toEqual({
        remaining: 1,
        doneToday: 0,
        next: item,
        exercise: 'place',
      });
    });

    it('uma referência que não se pergunta não impede de terminar o dia', async () => {
      const wide = placeDue('v1');
      await store.saveEntries([{ ...wide, verse: { ...wide.verse, reference: 'João 3:1618' } }]);
      expect(await today.summary(now)).toMatchObject({ remaining: 0, next: null });
    });

    it('conta no máximo cinco referências novas por dia, também depois de respondê-las', async () => {
      const memorizer = await createMemorizer();
      const items = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(placeDue);
      await store.saveEntries(items);
      expect(await today.summary(now)).toMatchObject({ remaining: 5, doneToday: 0 });

      for (const { verse, progress } of items.slice(0, 5)) {
        await store.recordReview(memorizer.answerPlace(progress, 'byHeart', now), {
          id: crypto.randomUUID(),
          verseId: verse.id,
          step: 3,
          answer: 'byHeart',
          at: now.toISOString(),
          place: { book: 'JHN', chapter: 3, verse: 16, seconds: 5, learning: false },
        });
      }
      expect(await today.summary(now)).toMatchObject({ remaining: 0, doneToday: 5, next: null });
    });

    it('a referência que passou do limite não esconde o texto vencido', async () => {
      const both = placeDue('ambos');
      both.progress.dueOn = '2026-12-23';
      both.progress.place!.dueOn = '2026-12-22';
      const older = ['a', 'b', 'c', 'd', 'e'].map(placeDue);
      for (const { progress } of older) progress.place!.dueOn = '2026-12-20';
      await store.saveEntries([both, ...older]);
      expect(await today.summary(now)).toMatchObject({ remaining: 6, exercise: 'place' });

      for (const { progress } of older) {
        progress.place!.startedOn = '2026-12-23';
        progress.place!.dueOn = '2026-12-24';
      }
      await store.saveEntries(older);
      expect(await today.summary(now)).toMatchObject({
        remaining: 1,
        next: { verse: { id: 'ambos' } },
        exercise: 'text',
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

      expect(await today.summary(now)).toMatchObject({ remaining: 1, doneToday: 1 });
    });
  });
});
