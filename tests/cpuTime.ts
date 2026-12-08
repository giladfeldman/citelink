/**
 * Processor time a call used, in milliseconds, for the tests that guard against slow patterns.
 *
 * Mechanism these tests had wrong: they timed a call by the wall clock, which also counts the
 * time the process waits while other jobs hold the processor. On a busy machine a linear call
 * then read as slow (19.7 s against an 8 s limit for a call that takes 1.6 s alone), so the
 * limit failed with no change in the code. Processor time counts only the work this process
 * did, so a slow pattern still fails and a busy machine does not.
 */
export const cpuMs = (f: () => unknown): number => {
  const start = process.cpuUsage();
  f();
  const used = process.cpuUsage(start);
  return (used.user + used.system) / 1000;
};
