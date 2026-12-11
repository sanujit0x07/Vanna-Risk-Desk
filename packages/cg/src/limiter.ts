/** Token bucket: at most `perMinute` calls per rolling minute, shared by every caller. */
export class RateLimiter {
  private tokens: number;
  private last = Date.now();
  private readonly ratePerMs: number;

  constructor(private readonly perMinute: number) {
    this.tokens = perMinute;
    this.ratePerMs = perMinute / 60_000;
  }

  async take(): Promise<void> {
    for (;;) {
      const now = Date.now();
      this.tokens = Math.min(this.perMinute, this.tokens + (now - this.last) * this.ratePerMs);
      this.last = now;
      if (this.tokens >= 1) {
        this.tokens -= 1;
        return;
      }
      await sleep(Math.ceil((1 - this.tokens) / this.ratePerMs));
    }
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
