import { TestBed } from '@angular/core/testing';
import { ApiBibleSource } from './api-bible-source';
import { LocalApiKeyStore } from './api-key-store';
import { ApiKeyStore, BibleSource } from './bible-source';
import { provideData } from './providers';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('provideData', () => {
  it('liga a fonte bíblica à chave: trocar ou apagar a chave limpa o cache', async () => {
    const bible = { id: 't1', name: 'Teste', abbreviation: 'T' };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: [bible] })));
    vi.stubGlobal('fetch', fetchMock);
    TestBed.configureTestingModule({ providers: [provideData()] });
    const source = TestBed.inject(BibleSource);
    const keys = TestBed.inject(ApiKeyStore);
    expect(source).toBeInstanceOf(ApiBibleSource);
    expect(keys).toBeInstanceOf(LocalApiKeyStore);

    await keys.save('chave-de-teste');
    await source.translations();
    await source.translations();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await keys.save('chave-de-teste-2');
    await source.translations();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await keys.clear();
    await expect(source.translations()).rejects.toMatchObject({ kind: 'no-key' });
  });
});
