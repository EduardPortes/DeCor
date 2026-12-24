/** Conta o tempo desde `start`, sem o que passou em pausa. */
export class Stopwatch {
  private total = 0;
  private since: number | null = null;
  private started = false;

  /** Só a primeira chamada vale. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.resume();
  }

  pause(): void {
    if (this.since !== null) this.total += performance.now() - this.since;
    this.since = null;
  }

  resume(): void {
    if (this.started) this.since ??= performance.now();
  }

  /** Volta a zero e devolve os segundos, arredondados. */
  stop(): number {
    this.pause();
    const seconds = Math.round(this.total / 1000);
    this.total = 0;
    this.started = false;
    return seconds;
  }
}
