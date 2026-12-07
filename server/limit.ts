/** Sliding-window rate limiter kept in memory. */
export class Limiter {
  private hits = new Map<string, number[]>();
  constructor(private max: number, private windowMs: number) { setInterval(() => this.sweep(), windowMs).unref(); }
  allow(key: string): boolean {
    const now = Date.now(), h = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    const ok = h.length < this.max;
    if (ok) h.push(now);
    this.hits.set(key, h);
    return ok;
  }
  blocked(key: string) { const now = Date.now(); return (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs).length >= this.max; }
  reset(key: string) { this.hits.delete(key); }
  private sweep() { const now = Date.now(); for (const [k, h] of this.hits) if (!h.some((t) => now - t < this.windowMs)) this.hits.delete(k); }
}
