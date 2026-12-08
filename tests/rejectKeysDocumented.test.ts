/**
 * Every reason the readers count in `rejects` is documented in docs/API.md (0.7.96).
 *
 * Mechanism: a reason added to the code with no row in the documentation is a count a user
 * receives and cannot read. Nine had no row (three Harvard list reasons from 0.7.95, six
 * reference-splitter and entry-filter reasons from 0.7.96). The reasons are read from the source
 * (`countReject('…')` and the reason given to `rejectIf(…, '…')`), so a new one is checked
 * without a hand-kept list. Two-sided: the scan must find the known reasons, and a reason
 * missing from the documentation must be reported.
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

const reasonsIn = (source: string): string[] => [
  ...[...source.matchAll(/countReject\(\s*'([^']+)'/g)].map((m) => m[1]),
  ...[...source.matchAll(/rejectIf\([\s\S]*?,\s*'([a-z][a-z-]*(?::[a-z-]+)?)'\s*\)/g)].map((m) => m[1]),
];
const missingFrom = (doc: string, reasons: string[]) => [...new Set(reasons)].filter((r) => !doc.includes(`\`${r}\``));

const src = join(process.cwd(), 'src');
const reasons = readdirSync(src).filter((f) => f.endsWith('.ts')).flatMap((f) => reasonsIn(readFileSync(join(src, f), 'utf8')));
const api = readFileSync(join(process.cwd(), 'docs', 'API.md'), 'utf8');

describe('reject reasons are documented', () => {
  it('the scan finds the reasons the readers count', () => {
    expect(new Set(reasons).size).toBeGreaterThanOrEqual(50);
    for (const r of ['split:after-page-range', 'sentence-connector', 'duplicate:list-span', 'entry:prose-as-author']) expect(reasons).toContain(r);
  });
  it('a reason with no row is reported', () => {
    expect(missingFrom(api, reasonsIn("if (rejectIf(x, 'split:planted-reason')) continue; countReject('entry:planted');")))
      .toEqual(['entry:planted', 'split:planted-reason']);
  });
  it('every reason in src/ has a row in docs/API.md', () => {
    expect(missingFrom(api, reasons)).toEqual([]);
  });
});
