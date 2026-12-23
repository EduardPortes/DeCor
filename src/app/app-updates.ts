import { DestroyRef, DOCUMENT, inject, Injectable, InjectionToken } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { filter, fromEvent, merge } from 'rxjs';

/** Recarrega a página; os testes trocam para não mexer no endereço de verdade. */
export const RELOAD_PAGE = new InjectionToken<() => void>('RELOAD_PAGE', {
  providedIn: 'root',
  factory: () => {
    const document = inject(DOCUMENT);
    return () => document.location.reload();
  },
});

/**
 * Põe no ar a versão nova do app. Recarrega só em Hoje, porque Revisão e
 * Adicionar podem ter algo ainda não guardado.
 */
@Injectable({ providedIn: 'root' })
export class AppUpdates {
  private readonly updates = inject(SwUpdate);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly reload = inject(RELOAD_PAGE);
  private readonly destroyRef = inject(DestroyRef);

  private pending = false;
  private reloaded = false;

  start(): void {
    if (!this.updates.isEnabled) return;

    merge(
      this.updates.versionUpdates.pipe(filter((event) => event.type === 'VERSION_READY')),
      this.updates.unrecoverable,
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.pending = true;
        this.reloadIfSafe();
      });

    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.reloadIfSafe());

    // O app fica aberto por dias no telefone.
    fromEvent(this.document, 'visibilitychange')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.document.visibilityState !== 'visible') return;
        // Sem rede, fica para a próxima vez.
        this.updates.checkForUpdate().catch(() => {});
      });
  }

  private reloadIfSafe(): void {
    // Antes da primeira navegação, o endereço do roteador ainda é "/".
    const onToday = this.router.navigated && this.router.url === '/';
    if (!this.pending || this.reloaded || !onToday) return;
    this.reloaded = true;
    this.reload();
  }
}
