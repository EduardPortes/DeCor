import { Provider } from '@angular/core';
import { BOOKS } from '../app/core/books';
import { VerseSource } from '../app/core/model';
import { formatReference, Reference } from '../app/core/reference';
import { ApiKeyStore, BibleSource, Passage, Translation } from '../app/data/bible-source';

const upTo = (last: number) => Array.from({ length: last }, (_, i) => i + 1);

/** Uma API.Bible de mentira, com textos inventados, para os testes das telas. */
export class FakeBible extends BibleSource {
  list: Translation[] = [
    { id: 't1', name: 'Bíblia de Teste', abbreviation: 'BT', copyright: 'Créditos da BT' },
    { id: 't2', name: 'Outra de Teste', abbreviation: 'OT', copyright: 'Créditos da OT' },
  ];

  async translations() {
    return this.list;
  }
  async checkKey(_key: string) {
    return this.list;
  }
  async books(_translationId: string) {
    const counts: Record<string, number> = { JHN: 21, JUD: 1 };
    return BOOKS.map(({ code }) => ({ book: code, chapters: upTo(counts[code] ?? 3) }));
  }
  async verses(_translationId: string, book: string, chapter: number) {
    return upTo(book === 'JHN' && chapter === 3 ? 36 : 25);
  }
  async passage(translationId: string, ref: Reference): Promise<Passage> {
    const { abbreviation, copyright } = this.list.find(({ id }) => id === translationId)!;
    const reference = formatReference(ref);
    return {
      text: `Texto ${abbreviation} de ${reference}`,
      copyright,
      source: {
        translationId,
        passageId: `${ref.book}.${ref.chapter}.${ref.from}`,
        fumsToken: `${translationId} ${reference}`,
        checkedAt: '2026-12-23T12:00:00.000Z',
      },
    };
  }
  async purgeExpired() {}
  viewed(_source: VerseSource): void {}
}

export class FakeKeys extends ApiKeyStore {
  constructor(public key: string | null = 'chave-de-teste') {
    super();
  }
  async load() {
    return this.key;
  }
  async save(key: string) {
    this.key = key;
  }
  async clear() {
    this.key = null;
  }
}

export function provideFakeBible(bible = new FakeBible(), keys = new FakeKeys()): Provider[] {
  return [
    { provide: BibleSource, useValue: bible },
    { provide: ApiKeyStore, useValue: keys },
  ];
}
