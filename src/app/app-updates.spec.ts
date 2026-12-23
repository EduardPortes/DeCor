import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { SwUpdate, UnrecoverableStateEvent, VersionEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { AppUpdates, RELOAD_PAGE } from './app-updates';

@Component({ template: '' })
class Blank {}

const ready: VersionEvent = {
  type: 'VERSION_READY',
  currentVersion: { hash: 'a' },
  latestVersion: { hash: 'b' },
};
const broken: UnrecoverableStateEvent = { type: 'UNRECOVERABLE_STATE', reason: 'cache' };

function setup({ enabled = true } = {}) {
  const sw = {
    isEnabled: enabled,
    versionUpdates: new Subject<VersionEvent>(),
    unrecoverable: new Subject<UnrecoverableStateEvent>(),
    checkForUpdate: vi.fn(() => Promise.resolve(false)),
  };
  const reload = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: '', component: Blank },
        { path: 'revisao', component: Blank },
        { path: 'adicionar', component: Blank },
      ]),
      { provide: SwUpdate, useValue: sw },
      { provide: RELOAD_PAGE, useValue: reload },
    ],
  });
  const router = TestBed.inject(Router);
  TestBed.inject(AppUpdates).start();
  return { sw, reload, go: (url: string) => router.navigateByUrl(url) };
}

function show(state: DocumentVisibilityState): void {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('AppUpdates', () => {
  afterEach(() => vi.restoreAllMocks());

  it('recarrega quando a versão nova fica pronta em Hoje', async () => {
    const { sw, reload, go } = setup();
    await go('/');

    sw.versionUpdates.next(ready);

    expect(reload).toHaveBeenCalledTimes(1);
  });

  for (const route of ['/revisao', '/adicionar']) {
    it(`em ${route}, espera voltar para Hoje`, async () => {
      const { sw, reload, go } = setup();
      await go(route);

      sw.versionUpdates.next(ready);
      expect(reload).not.toHaveBeenCalled();

      await go('/');
      expect(reload).toHaveBeenCalledTimes(1);
    });
  }

  it('antes da primeira navegação, espera saber em que tela está', async () => {
    const { sw, reload, go } = setup();

    sw.versionUpdates.next(ready);
    expect(reload).not.toHaveBeenCalled();

    await go('/');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('recarrega uma vez só', async () => {
    const { sw, reload, go } = setup();
    await go('/');

    sw.versionUpdates.next(ready);
    sw.versionUpdates.next(ready);
    await go('/revisao');
    await go('/');

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('ignora os outros eventos de versão e as navegações sem versão nova', async () => {
    const { sw, reload, go } = setup();
    await go('/');

    sw.versionUpdates.next({ type: 'VERSION_DETECTED', version: { hash: 'b' } });
    await go('/adicionar');
    await go('/');

    expect(reload).not.toHaveBeenCalled();
  });

  it('com o app irrecuperável, segue a mesma regra', async () => {
    const { sw, reload, go } = setup();
    await go('/revisao');

    sw.unrecoverable.next(broken);
    expect(reload).not.toHaveBeenCalled();

    await go('/');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('procura versão nova quando o app volta a ficar visível', () => {
    const { sw } = setup();

    show('hidden');
    expect(sw.checkForUpdate).not.toHaveBeenCalled();

    show('visible');
    expect(sw.checkForUpdate).toHaveBeenCalledTimes(1);
  });

  it('ignora a falha ao procurar versão nova', async () => {
    const { sw } = setup();
    const failure = Promise.reject(new Error('sem rede'));
    const caught = vi.spyOn(failure, 'catch');
    sw.checkForUpdate.mockReturnValue(failure);

    show('visible');

    expect(caught).toHaveBeenCalled();
  });

  it('sem service worker, não faz nada', async () => {
    const { sw, reload, go } = setup({ enabled: false });
    await go('/');

    sw.versionUpdates.next(ready);
    sw.unrecoverable.next(broken);
    show('visible');

    expect(reload).not.toHaveBeenCalled();
    expect(sw.checkForUpdate).not.toHaveBeenCalled();
  });
});
