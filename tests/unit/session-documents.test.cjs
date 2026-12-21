const test = require('node:test');
const assert = require('node:assert/strict');
const { mergeSessionDocuments, upsertSessionDocument } = require('../../dist-electron/core/projects/session-documents.js');

const source = [
  { name: 'README.md', revision: 'readme-1', text: 'source', origin: 'source', status: 'current' },
];
const nodes = new Set(['worker']);

function input(content, name = 'Worker · funcionamiento') {
  return { name, kind: 'code', content, sourceDocuments: ['README.md'], relatedNodeIds: ['worker'] };
}

test('creates a private session document and records source revisions', () => {
  const result = upsertSessionDocument(source, [], input('# Worker'), nodes);
  assert.equal(result.action, 'created');
  assert.equal(result.document.origin, 'session');
  assert.deepEqual(result.document.sourceRevisions, { 'README.md': 'readme-1' });
  assert.deepEqual(result.document.relatedNodeIds, ['worker']);
  assert.equal(result.document.artifactClass, 'temporary');
  assert.match(result.document.description, /Documento temporal/);
  assert.deepEqual(result.document.tags, ['code', 'temporal']);
  assert.equal(result.document.areaId, 'architecture');
});

test('same name updates instead of duplicating', () => {
  const first = upsertSessionDocument(source, [], input('# old'), nodes);
  const second = upsertSessionDocument(source, first.documents, input('# new'), nodes);
  assert.equal(second.action, 'updated');
  assert.equal(second.documents.length, 1);
  assert.equal(second.document.text, '# new');
});

test('marks a document stale when an authorised source revision changes', () => {
  const first = upsertSessionDocument(source, [], input('# old'), nodes);
  const changedSource = [{ ...source[0], revision: 'readme-2' }];
  const merged = mergeSessionDocuments(changedSource, first.documents);
  assert.equal(merged[0].status, 'stale');
});

test('rejects source and node references outside the host scope', () => {
  assert.throws(() => upsertSessionDocument(source, [], { ...input('# bad'), sourceDocuments: ['secret.md'] }, nodes), /fuente no autorizada/);
  assert.throws(() => upsertSessionDocument(source, [], { ...input('# bad'), relatedNodeIds: ['missing'] }, nodes), /nodo inexistente/);
});
