import { EnvironmentProviders, inject, makeEnvironmentProviders } from '@angular/core';
import { ApiBibleSource } from './api-bible-source';
import { LocalApiKeyStore } from './api-key-store';
import { BibleCache } from './bible-cache';
import { ApiKeyStore, BibleSource } from './bible-source';
import { Fums } from './fums';
import { IndexedDbStore } from './indexeddb-store';
import { VerseStore } from './verse-store';

/** Único ponto que escolhe as implementações de dados. */
export function provideData(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: VerseStore, useFactory: () => new IndexedDbStore() },
    { provide: BibleCache, useFactory: () => new BibleCache() },
    {
      provide: ApiKeyStore,
      useFactory: () => {
        const cache = inject(BibleCache);
        // O que foi buscado com uma chave não vale para a outra.
        return new LocalApiKeyStore(() => cache.clear());
      },
    },
    {
      provide: BibleSource,
      useFactory: () => new ApiBibleSource(inject(ApiKeyStore), inject(BibleCache), new Fums()),
    },
  ]);
}
