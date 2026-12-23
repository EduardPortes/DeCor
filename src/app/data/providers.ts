import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { IndexedDbStore } from './indexeddb-store';
import { VerseStore } from './verse-store';

/** Único ponto que escolhe as implementações de dados. */
export function provideData(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: VerseStore, useFactory: () => new IndexedDbStore() },
  ]);
}
