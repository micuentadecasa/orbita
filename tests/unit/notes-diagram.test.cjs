const test = require('node:test');
const assert = require('node:assert/strict');
const { addQueueBetween, createSessionDiagram, notesDiagram, sameDiagramStructure } = require('../../dist-electron/core/projects/notes-diagram.js');

test('same structure identifies a saved diagram despite a different title', () => {
  const saved = createSessionDiagram({
    title: 'Flujo original',
    nodes: [
      { id: 'editor', name: 'Editor', technology: 'Web', responsibility: 'Edita contenido.', external: true },
      { id: 'api', name: 'API', technology: 'HTTP', responsibility: 'Valida y publica.', external: false },
    ],
    relationships: [{ from: 'editor', to: 'api', purpose: 'publica' }],
  });
  assert.equal(sameDiagramStructure(saved, {
    title: 'Flujo repetido',
    nodes: [
      { id: 'editor', name: 'Otro nombre', technology: 'Web', responsibility: 'Otra descripción.', external: true },
      { id: 'api', name: 'Otra API', technology: 'HTTP', responsibility: 'Otra descripción.', external: false },
    ],
    relationships: [{ from: 'editor', to: 'api', purpose: 'envía' }],
  }), true);
});
test('add_queue replaces one direct relationship and preserves unrelated layout', () => {
  const result = addQueueBetween(notesDiagram, 'worker', 'transcription');
  assert.equal(result.changed, true);
  assert.equal(result.state.status, 'session-draft');
  assert.equal(result.state.nodes.some((node) => node.name === 'Cola de trabajos'), true);
  assert.equal(result.state.relationships.some((edge) => edge.from === 'worker' && edge.to === 'transcription'), false);
  assert.equal(result.state.relationships.some((edge) => edge.from === 'worker' && edge.to.endsWith('-queue-transcription')), true);
  assert.deepEqual(result.state.layout.nodes.browser, notesDiagram.layout.nodes.browser);
  assert.deepEqual(result.state.layout.nodes.api, notesDiagram.layout.nodes.api);
});

test('patch rejects unknown or non-direct endpoints without mutating the source', () => {
  assert.throws(() => addQueueBetween(notesDiagram, 'missing', 'transcription'), /no existen/);
  assert.throws(() => addQueueBetween(notesDiagram, 'api', 'worker'), /relación directa/);
  assert.equal(notesDiagram.nodes.some((node) => node.name === 'Cola de trabajos'), false);
});

test('repeating the same patch is idempotent on the session draft', () => {
  const first = addQueueBetween(notesDiagram, 'worker', 'transcription');
  const second = addQueueBetween(first.state, 'worker', 'transcription');
  assert.equal(second.changed, false);
  assert.equal(second.state, first.state);
});

test('creates a structured session diagram with an automatic layout', () => {
  const diagram = createSessionDiagram({
    title: 'Flujo de publicación',
    nodes: [
      { id: 'editor', name: 'Editor', technology: 'Web', responsibility: 'Edita contenido.', external: true },
      { id: 'api', name: 'API', technology: 'HTTP', responsibility: 'Valida y publica.', external: false },
    ],
    relationships: [{ from: 'editor', to: 'api', purpose: 'publica' }],
  });
  assert.equal(diagram.status, 'session-draft');
  assert.equal(diagram.nodes.length, 2);
  assert.equal(diagram.relationships.length, 1);
  assert.match(diagram.layout.relationships[diagram.relationships[0].id].path, /^M /);
});

test('rejects invalid new diagram relationships', () => {
  assert.throws(() => createSessionDiagram({
    title: 'Inválido',
    nodes: [
      { id: 'one', name: 'Uno', technology: 'x', responsibility: 'x', external: false },
      { id: 'two', name: 'Dos', technology: 'x', responsibility: 'x', external: false },
    ],
    relationships: [{ from: 'one', to: 'missing', purpose: 'x' }],
  }), /relación inválida/);
});
