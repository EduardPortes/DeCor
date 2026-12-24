import { TestBed } from '@angular/core/testing';
import { IndexedDbStore } from '../data/indexeddb-store';
import { VerseStore } from '../data/verse-store';
import { NewVerse, Verses } from './verses';

const now = new Date('2026-12-23T12:00:00.000Z');

function item(reference: string, extra: Partial<NewVerse> = {}): NewVerse {
  return { reference, translation: 'bl', text: 'texto de teste', ...extra };
}

describe('Verses', () => {
  let store: VerseStore;
  let verses: Verses;

  beforeEach(() => {
    store = new IndexedDbStore(`decor-verses-${crypto.randomUUID()}`);
    TestBed.configureTestingModule({ providers: [{ provide: VerseStore, useValue: store }] });
    verses = TestBed.inject(Verses);
  });

  const byCreation = async () =>
    (await verses.list()).sort((a, b) => a.verse.createdAt.localeCompare(b.verse.createdAt));

  it('recorta os espaços, preserva as quebras de linha e cria o progresso novo', async () => {
    const added = await verses.add(
      [{ reference: '  Jo 3:16 ', translation: ' bl ', text: '\n linha um\nlinha dois  ' }],
      now,
    );

    expect(added).toEqual({ added: 1, skipped: 0 });
    const [{ verse, progress }] = await verses.list();
    expect(verse).toEqual({
      id: verse.id,
      reference: 'João 3:16',
      translation: 'bl',
      text: 'linha um\nlinha dois',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      deletedAt: null,
    });
    expect(progress).toEqual({
      verseId: verse.id,
      step: 1,
      dueOn: null,
      memory: null,
      updatedAt: now.toISOString(),
    });
    expect(await verses.get(verse.id)).toEqual({ verse, progress });
    expect(await verses.get('nada')).toBeNull();
  });

  it('aceita tradução vazia', async () => {
    await verses.add([item('Jo 3:16', { translation: '  ' })], now);

    expect((await verses.list())[0].verse.translation).toBe('');
  });

  it.each([
    ['referência', item('   ')],
    ['texto', item('Sl 23:1', { text: ' \n ' })],
  ])('recusa %s em branco sem salvar nenhum item', async (_, invalid) => {
    await expect(verses.add([item('Jo 3:16'), invalid], now)).rejects.toThrow(
      new Error('Preencha a referência e o texto.'),
    );

    expect(await verses.list()).toEqual([]);
  });

  it('mantém a ordem recebida com um milissegundo entre os itens', async () => {
    await verses.add([item('C'), item('A'), item('B')], now);

    expect((await byCreation()).map(({ verse }) => [verse.reference, verse.createdAt])).toEqual([
      ['C', '2026-12-23T12:00:00.000Z'],
      ['A', '2026-12-23T12:00:00.001Z'],
      ['B', '2026-12-23T12:00:00.002Z'],
    ]);
  });

  it('ignora referência e tradução repetidas, no banco ou na própria lista', async () => {
    await verses.add([item('Jo 3:16')], now);

    const result = await verses.add(
      [
        item(' Jo 3:16 '),
        item('Jo 3:16', { translation: 'onbv' }),
        item('Sl 23:1'),
        item('Sl 23:1', { text: 'outro texto' }),
      ],
      now,
    );

    expect(result).toEqual({ added: 2, skipped: 2 });
    expect(await verses.list()).toHaveLength(3);
  });

  it('não grava nada quando não há o que adicionar', async () => {
    const save = vi.spyOn(store, 'saveEntries');

    expect(await verses.add([], now)).toEqual({ added: 0, skipped: 0 });
    expect(save).not.toHaveBeenCalled();
  });

  it('guarda a referência no formato canônico e não repete outra grafia', async () => {
    const item = { reference: ' jo 3.16 ', translation: 'BT', text: 'texto de teste' };
    await verses.add([item], new Date());

    expect((await verses.list())[0].verse.reference).toBe('João 3:16');
    expect(await verses.add([{ ...item, reference: 'João 3:16' }], new Date())).toEqual({
      added: 0,
      skipped: 1,
    });
  });

  it('uma referência que não se entende fica como foi digitada', async () => {
    await verses.add([{ reference: ' Ref 1 ', translation: 'BT', text: 'texto' }], new Date());

    expect((await verses.list())[0].verse.reference).toBe('Ref 1');
  });
});
