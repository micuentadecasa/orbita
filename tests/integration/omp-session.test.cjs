const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, mkdir, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { OmpRpcClient } = require('../../dist-electron/runtime/omp/client.js');
const { recoverCodexSession } = require('../../dist-electron/runtime/omp/session.js');

test('real OMP starts without stored authorization and does not request interactive login', { timeout: 15000 }, async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'orbita-session-test-'));
  const agentDir = path.join(root, 'agent');
  await mkdir(agentDir);
  let openedUrl = false;
  const client = new OmpRpcClient({
    cwd: root, profile: 'default', agentDir,
    onOpenUrl: () => { openedUrl = true; },
    onStatus: () => {},
    onHostTool: async () => { throw new Error('Unexpected tool call'); },
  });
  try {
    await client.start();
    assert.equal(await recoverCodexSession(client, false), null);
    assert.equal(openedUrl, false);
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
  }
});
