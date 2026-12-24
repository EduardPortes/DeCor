const ENDPOINT = 'https://fums.api.bible/f3';
const DEVICE_KEY = 'decor.fums-device-id';

/**
 * Relatório de uso exigido pela API.Bible (https://docs.api.bible/resources/fair-use/), pelo
 * endereço HTTP, sem carregar o script deles e sem identificar o usuário.
 */
export class Fums {
  private readonly sessionId = crypto.randomUUID();
  private deviceId: string | null = null;

  /** Envia e esquece: não espera resposta e nunca falha. */
  report(token: string): void {
    if (!token || navigator.onLine === false) return;
    try {
      const params = new URLSearchParams({ t: token, dId: this.device(), sId: this.sessionId });
      fetch(`${ENDPOINT}?${params}`, {
        mode: 'no-cors',
        keepalive: true,
        cache: 'no-store',
      }).catch(() => {});
    } catch {
      // O relatório não pode atrapalhar a leitura.
    }
  }

  /** Aleatório, criado aqui e reaproveitado neste aparelho. */
  private device(): string {
    if (this.deviceId) return this.deviceId;
    try {
      this.deviceId = localStorage.getItem(DEVICE_KEY);
      if (!this.deviceId) {
        this.deviceId = crypto.randomUUID();
        localStorage.setItem(DEVICE_KEY, this.deviceId);
      }
    } catch {
      // Sem armazenamento, o identificador dura só esta sessão.
      this.deviceId ??= crypto.randomUUID();
    }
    return this.deviceId;
  }
}
