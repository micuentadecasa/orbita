const test = require('node:test');
const assert = require('node:assert/strict');
const { createHostContext, isAllowedToolName } = require('../../dist-electron/core/contracts.js');

test('host context is immutable and scoped by the host', () => {
  const context = createHostContext({
    workspaceId: 'workspace-test',
    projectId: 'project-factoria',
    areaId: 'architecture',
    sessionId: 'session-test',
    generation: 1,
  });

  assert.equal(context.scope, 'host-controlled');
  assert.equal(context.projectId, 'project-factoria');
  context.projectId = 'project-other';
  assert.equal(context.projectId, 'project-factoria');
});

test('only the initial restricted tool contract is allowed', () => {
  assert.equal(isAllowedToolName('get_current_view'), true);
  assert.equal(isAllowedToolName('propose_patch'), true);
  assert.equal(isAllowedToolName('shell'), false);
  assert.equal(isAllowedToolName('write_file'), false);
});

test('invalid host scope is rejected before use', () => {
  assert.throws(
    () => createHostContext({ workspaceId: '', projectId: null, areaId: 'architecture', sessionId: 's', generation: 0 }),
    /workspaceId is required/,
  );
  assert.throws(
    () => createHostContext({ workspaceId: 'w', projectId: null, areaId: 'a', sessionId: 's', generation: -1 }),
    /generation must be a non-negative integer/,
  );
});
