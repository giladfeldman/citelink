/**
 * The timing helper the slow-pattern tests share: it must count work and not waiting.
 * Two-sided: a call that only waits reads near zero (the wall clock reads its full length), and
 * a call that works reads its length (so a slow pattern still fails its limit).
 */
import { describe, it, expect } from '@jest/globals';
import { cpuMs } from './cpuTime.js';

describe('cpuMs', () => {
  it('a call that waits 300 ms uses almost no processor time; the wall clock reads 300 ms', () => {
    const wait = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
    const w0 = Date.now();
    const cpu = cpuMs(wait);
    expect(Date.now() - w0).toBeGreaterThanOrEqual(290);
    expect(cpu).toBeLessThan(100);
  });
  it('a call that works until it has used 300 ms of processor reads 300 ms, in milliseconds', () => {
    const work = () => {
      const s = process.cpuUsage(); let x = 0;
      for (;;) { for (let i = 0; i < 1e5; i++) x += Math.sqrt(x + i); const u = process.cpuUsage(s); if (u.user + u.system >= 300_000) return x; }
    };
    const ms = cpuMs(work);
    expect(ms).toBeGreaterThanOrEqual(295);
    expect(ms).toBeLessThan(3000);
  });
});
