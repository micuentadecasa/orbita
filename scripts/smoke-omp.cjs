const { spawnSync } = require('node:child_process');

const started = process.hrtime.bigint();
const result = spawnSync('omp', ['--version'], { encoding: 'utf8' });
const durationMs = Number(process.hrtime.bigint() - started) / 1e6;

if (result.error || result.status !== 0) {
  console.error('smoke:omp failed: OMP is not available on PATH');
  if (result.error) console.error(result.error.message);
  process.exit(result.status || 1);
}

const version = `${result.stdout}${result.stderr}`.trim().replace(/\s+/g, ' ');
console.log(`provider=unverified model=unverified status=installed-only version=${version} duration_ms=${durationMs.toFixed(1)}`);
console.log('No provider request was attempted in T00; real authentication remains T01.');
