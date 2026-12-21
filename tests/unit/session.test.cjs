const test = require('node:test');
const assert = require('node:assert/strict');
const { recoverCodexSession } = require('../../dist-electron/runtime/omp/session.js');

function fixture(authenticated, overrides = {}) {
  const calls = [];
  const client = {
    request: async ({ type }) => {
      calls.push(type);
      if (type in overrides) return overrides[type];
      if (type === 'get_login_providers') return { success: true, data: { providers: [{ id: 'openai-codex', authenticated }] } };
      if (type === 'get_state') return { success: true, data: { model: { provider: 'openai-codex', id: 'gpt-5.6-luna' } } };
      if (type === 'get_last_assistant_text') return { success: true, data: { text: 'Respuesta anterior conservada.' } };
      if (type === 'login') return { success: true };
      throw new Error('Unexpected request');
    },
    prompt: async () => { calls.push('prompt'); return { type: 'prompt_result', status: 'completed' }; },
    abort: async () => {},
  };
  return { client, calls };
}

test('saved authorization restores the conversation without login or a new model request', async () => {
  const { client, calls } = fixture(true);
  const result = await recoverCodexSession(client, false);
  assert.equal(result.restored, true);
  assert.equal(result.response, 'Respuesta anterior conservada.');
  assert.equal(result.provider, 'openai-codex');
  assert.deepEqual(calls, ['get_login_providers', 'get_state', 'get_last_assistant_text']);
});

test('first launch without authorization stays disconnected and never opens login', async () => {
  const { client, calls } = fixture(false);
  assert.equal(await recoverCodexSession(client, false), null);
  assert.deepEqual(calls, ['get_login_providers']);
});

test('interactive connection authorizes once and validates a real prompt outcome', async () => {
  const { client, calls } = fixture(false);
  const result = await recoverCodexSession(client, true);
  assert.equal(result.restored, false);
  assert.equal(result.response, 'Respuesta anterior conservada.');
  assert.deepEqual(calls, ['get_login_providers', 'login', 'get_state', 'prompt', 'get_last_assistant_text']);
});

test('unavailable authorization and another provider fail without silent fallback', async () => {
  for (const overrides of [
    { get_login_providers: { success: false } },
    { get_state: { success: true, data: { model: { provider: 'openai', id: 'paid-api' } } } },
    { get_last_assistant_text: { success: false } },
  ]) {
    const { client, calls } = fixture(true, overrides);
    await assert.rejects(recoverCodexSession(client, false));
    assert.ok(!calls.includes('prompt') && !calls.includes('login'));
  }
});
