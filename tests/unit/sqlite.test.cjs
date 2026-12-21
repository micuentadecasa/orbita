const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { openProjectStore } = require('../../dist-electron/core/storage/sqlite.js');
const { notesDiagram } = require('../../dist-electron/core/projects/notes-diagram.js');

test('stores session documents and diagrams in the scoped project database', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'orbita-store-test-'));
  const file = path.join(root, 'orbita.sqlite');
  const first = openProjectStore(file);
  first.replaceDocuments('notes-test', [{ name: 'worker-local', revision: 'r1', text: '# Worker', origin: 'session', kind: 'code', status: 'current', sourceRevisions: { 'README.md': 's1' }, relatedNodeIds: ['worker'], artifactClass: 'temporary', description: 'Exploración del worker local', tags: ['worker', 'temporal'], areaId: 'architecture', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', format: 'text', favorite: true }]);
  first.replaceDiagrams('notes-test', [{ ...notesDiagram, id: 'session-test', artifactClass: 'temporary', description: 'Variante temporal de Notes', tags: ['variante'], areaId: 'architecture', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }]);
  first.close();
  const second = openProjectStore(file);
  assert.deepEqual(second.loadDocuments('notes-test'), [{ name: 'worker-local', revision: 'r1', text: '# Worker', origin: 'session', kind: 'code', status: 'current', sourceRevisions: { 'README.md': 's1' }, relatedNodeIds: ['worker'], artifactClass: 'temporary', description: 'Exploración del worker local', tags: ['worker', 'temporal'], areaId: 'architecture', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', format: 'text', favorite: true }]);
  const storedDiagram = second.loadDiagrams('notes-test')[0];
  assert.equal(storedDiagram.id, 'session-test');
  assert.equal(storedDiagram.artifactClass, 'temporary');
  assert.equal(storedDiagram.description, 'Variante temporal de Notes');
  assert.equal(storedDiagram.favorite, true);
  assert.deepEqual(storedDiagram.tags, ['variante']);
  second.recordArtifactVersion('notes-test', {
    versionId: 'version-1', artifactType: 'diagram', artifactId: 'session-test', areaId: 'architecture',
    revision: 'diagram-r1', createdAt: '2026-01-02T00:00:00.000Z', snapshot: storedDiagram,
  });
  const versions = second.loadArtifactVersions('notes-test', 'architecture', 'diagram', 'session-test');
  assert.equal(versions.length, 1);
  assert.equal(versions[0].snapshot.id, 'session-test');
  assert.equal(second.loadArtifactVersions('notes-test', 'strategy', 'diagram', 'session-test').length, 0);
  second.close();
  await rm(root, { recursive: true, force: true });
});
