import { spawnSync } from 'node:child_process';
import { availableParallelism } from 'node:os';

// Runs the building plan's test files, given as arguments (`npm test`): several at once on CI, one at a
// time elsewhere, where they share the computer with other work.

const atOnce = process.env.CI ? availableParallelism() : 1;
const { status } = spawnSync(
  process.execPath,
  ['--test', `--test-concurrency=${atOnce}`, ...process.argv.slice(2)],
  { stdio: 'inherit' }
);
process.exit(status ?? 1);
