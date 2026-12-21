const test = require('node:test');
const assert = require('node:assert/strict');
const { TextCommands } = require('../../dist-electron/runtime/omp/commands.js');
const { OmpRpcClient } = require('../../dist-electron/runtime/omp/client.js');

const completed = { type: 'prompt_result', status: 'completed' };
const answer = { type: 'response', success: true, data: { text: 'Reducir el tiempo de alta.' } };

function fixture(overrides = {}) {
  const messages = [];
  const client = {
    prompt: async (text) => { messages.push(text); return completed; },
    request: async () => answer,
    abort: async () => {},
    ...overrides,
  };
  return { commands: new TextCommands(client), messages };
}

test('text commands return the actual assistant reply', async () => {
  const { commands, messages } = fixture();
  assert.deepEqual(await commands.send('  Resume el objetivo  '), { status: 'completed', text: answer.data.text });
  assert.deepEqual(messages, ['Resume el objetivo']);
});

test('blank, oversized, non-text and native slash commands never reach OMP', async () => {
  const { commands, messages } = fixture();
  for (const input of ['', '  ', 'a'.repeat(8001), null, {}, ' /login', '/bash echo test']) {
    assert.equal((await commands.send(input)).status, 'error');
  }
  assert.deepEqual(messages, []);
  assert.equal((await commands.send('a'.repeat(8000))).status, 'completed');
});

test('provider errors and aborted turns cannot reuse the previous response', async () => {
  for (const status of ['error', 'aborted']) {
    const { commands } = fixture({
      prompt: async () => ({ type: 'prompt_result', status }),
      request: async () => { assert.fail('must not fetch stale reply'); },
    });
    assert.equal((await commands.send('Consulta')).status, status === 'aborted' ? 'cancelled' : 'error');
  }
});

test('missing text and failed transport do not claim success; retry remains possible', async () => {
  let attempt = 0;
  const { commands } = fixture({
    prompt: async () => {
      if (++attempt === 1) throw new Error('private provider details');
      return completed;
    },
  });
  const error = await commands.send('Consulta');
  assert.equal(error.status, 'error');
  assert.doesNotMatch(error.message, /private provider details/);
  assert.equal((await commands.send('Consulta')).status, 'completed');
  const empty = fixture({ request: async () => ({ success: true, data: { text: null } }) });
  assert.equal((await empty.commands.send('Consulta')).status, 'error');
});

test('duplicate submissions are rejected and cancellation discards a late completion', async () => {
  const gate = Promise.withResolvers();
  let aborts = 0;
  const { commands, messages } = fixture({
    prompt: async (text) => { messages.push(text); return gate.promise; },
    abort: async () => { aborts++; },
    request: async () => { assert.fail('cancelled command must not fetch text'); },
  });
  const first = commands.send('Consulta');
  assert.equal((await commands.send('Duplicado')).status, 'error');
  await commands.cancel();
  gate.resolve(completed);
  assert.deepEqual(await first, { status: 'cancelled' });
  assert.deepEqual(messages, ['Consulta']);
  assert.equal(aborts, 1);
});

test('cancellation while reading the reply also discards it', async () => {
  const gate = Promise.withResolvers();
  const reading = Promise.withResolvers();
  const { commands } = fixture({ request: async () => { reading.resolve(); return gate.promise; } });
  const result = commands.send('Consulta');
  await reading.promise;
  await commands.cancel();
  gate.resolve(answer);
  assert.deepEqual(await result, { status: 'cancelled' });
});

test('RPC prompt waits for its own completion, not acknowledgement or another turn', async () => {
  const client = new OmpRpcClient({});
  const frames = [];
  client.write = (frame) => frames.push(frame);
  const result = client.prompt('Consulta');
  const id = frames[0].id;
  client.handleLine(JSON.stringify({ type: 'response', id, success: true }));
  client.handleLine(JSON.stringify({ ...completed, id: 'unrelated' }));
  client.handleLine(JSON.stringify({ ...completed, id }));
  assert.deepEqual(await result, { ...completed, id });
});

test('RPC rejection and exit reject promptly without an orphaned completion', async () => {
  for (const failure of ['rejected', 'exit']) {
    const client = new OmpRpcClient({});
    let id;
    client.write = (frame) => { id = frame.id; };
    const result = client.prompt('Consulta');
    const rejection = assert.rejects(result);
    if (failure === 'exit') client.rejectPending(new Error('closed'));
    else client.handleLine(JSON.stringify({ type: 'response', id, success: false }));
    await rejection;
    assert.equal(client.promptResults.size, 0);
  }
});
