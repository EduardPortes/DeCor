import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

/** As duas telas principais. Só aparece nelas. */
@Component({
  selector: 'app-tab-bar',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav aria-label="Telas principais">
      @for (tab of tabs; track tab.path) {
        <a
          [routerLink]="tab.path"
          routerLinkActive="active"
          [routerLinkActiveOptions]="{ exact: true }"
          ariaCurrentWhenActive="page"
          ><span>{{ tab.label }}</span></a
        >
      }
    </nav>
  `,
  styles: `
    :host {
      flex: none;
      margin-top: min(3dvh, 26px);
    }
    nav {
      display: flex;
      height: 68px;
      border: 1px solid var(--veil-border);
      border-radius: 999px;
      background: var(--surface);
    }
    /* A área de toque é metade da barra; a pílula abraça o nome. */
    a {
      display: flex;
      flex: 1;
      align-items: center;
      justify-content: center;
      border-radius: 999px;
      color: var(--text-dim);
      font-size: 0.875rem;
      font-weight: 500;
      text-decoration: none;
    }
    span {
      padding: 15px 24px;
      border-radius: 999px;
      line-height: 18px;
      transition:
        background-color 200ms,
        color 200ms;
    }
    .active {
      color: var(--button);
    }
    .active span {
      background: var(--surface-active);
    }
    @media (prefers-reduced-motion: reduce) {
      span {
        transition: none;
      }
    }
  `,
})
export class TabBar {
  protected readonly tabs = [
    { path: '/', label: 'Hoje' },
    { path: '/versiculos', label: 'Meus versículos' },
  ];
}
