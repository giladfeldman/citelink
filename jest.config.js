export default {
  preset: 'ts-jest/presets/default-esm',
  testEnvironment: 'node',
  extensionsToTreatAsEsm: ['.ts'],
  // roots + testRegex, not a testMatch glob: a glob built from <rootDir> matches nothing when the
  // checkout sits under a dot-folder (a '.claude' worktree), and the run then reports 'No tests
  // found'. roots also keeps the crawl out of tmp/ (a scratch build there collides by name).
  roots: ['<rootDir>/tests'],
  testRegex: '\\.test\\.ts$',
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
};
