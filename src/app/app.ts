import { afterNextRender, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppUpdates } from './app-updates';
import { TextRefresh } from './use-cases/text-refresh';

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
  host: { '(document:visibilitychange)': 'onVisibilityChange()' },
})
export class App {
  private readonly texts = inject(TextRefresh);

  constructor() {
    inject(AppUpdates).start();
    afterNextRender(() => this.refreshTexts());
  }

  /** O app pode ficar na memória do telefone por dias. */
  protected onVisibilityChange(): void {
    if (document.visibilityState === 'visible') this.refreshTexts();
  }

  /** Em segundo plano e sem avisar nada. */
  private refreshTexts(): void {
    void this.texts.run(new Date());
  }
}
