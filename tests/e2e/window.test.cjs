const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const testRoot = mkdtempSync(path.join(tmpdir(), 'orbita-window-test-'));
mkdirSync(path.join(testRoot, 'notes'));
writeFileSync(path.join(testRoot, 'notes', 'README.md'), '# DrumCoach\\n\\nProyecto sintético para probar la vista.');
writeFileSync(path.join(testRoot, 'notes', 'ROADMAP.md'), '# Roadmap de prueba');
writeFileSync(path.join(testRoot, 'notes', 'pyproject.toml'), '[project]\\nname = \"drumcoach\"');

const electron = require('electron');
const child = spawn(electron, [path.resolve('.')], {
  cwd: path.resolve('.'),
  env: { ...process.env, ORBITA_AUTOTEST: '1', ORBITA_TEST_ROOT: testRoot },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let stdout = '';
let stderr = '';
child.stdout.on('data', (chunk) => { stdout += chunk; });
child.stderr.on('data', (chunk) => { stderr += chunk; });

const timeout = setTimeout(() => child.kill('SIGTERM'), 15000);
child.on('close', (code, signal) => {
  clearTimeout(timeout);
  rmSync(testRoot, { recursive: true, force: true });
  try {
    assert.equal(signal, null, stderr || 'Electron was terminated before the window check completed');
    assert.equal(code, 0, stderr || stdout);
    assert.match(stdout, /E2E_PASS window-shell-ready/);
    console.log(stdout.trim());
  } catch (error) {
    console.error(stderr.trim());
    console.error(stdout.trim());
    console.error(error);
    process.exitCode = 1;
  }
});
