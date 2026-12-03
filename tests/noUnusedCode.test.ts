/**
 * Unused imports, locals and parameters fail the build check (0.7.91: an import left behind by
 * the name-folding change in referenceParser.ts went unnoticed because the project tsconfig
 * does not set noUnusedLocals). Runs the compiler with both flags on the whole source.
 */
import { describe, it, expect } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const TSC = path.resolve('node_modules/typescript/bin/tsc');

describe('no unused code in src', () => {
  it('tsc --noUnusedLocals --noUnusedParameters reports nothing', () => {
    const r = spawnSync(process.execPath, [TSC, '--noEmit', '--noUnusedLocals', '--noUnusedParameters', '-p', '.'], {
      encoding: 'utf8',
    });
    expect(r.stdout + r.stderr).toBe('');
    expect(r.status).toBe(0);
  }, 120_000);
});
