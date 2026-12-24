/**
 * O segundo toque de um toque duplo cairia no que acabou de aparecer no mesmo lugar. Quem muda a
 * tela chama `changed`; quem recebe o toque pergunta `ready`.
 */
export class Settle {
  private changedAt = -Infinity;

  /** Tempo em que a tela recém-mudada ignora toques. */
  constructor(private readonly ms = 400) {}

  changed(): void {
    this.changedAt = performance.now();
  }

  ready(): boolean {
    return performance.now() - this.changedAt >= this.ms;
  }
}
