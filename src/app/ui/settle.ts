/** Tempo em que uma tela recém-mudada ignora toques. */
const SETTLE_MS = 400;

/**
 * O segundo toque de um toque duplo cairia no que acabou de aparecer no mesmo lugar. Quem muda a
 * tela chama `changed`; quem recebe o toque pergunta `ready`.
 */
export class Settle {
  private changedAt = -Infinity;

  changed(): void {
    this.changedAt = performance.now();
  }

  ready(): boolean {
    return performance.now() - this.changedAt >= SETTLE_MS;
  }
}
