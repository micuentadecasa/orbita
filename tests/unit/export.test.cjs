const test = require('node:test');
const assert = require('node:assert/strict');
const { createExportHtml, diagramExportSvg, safeFilename } = require('../../dist-electron/core/export.js');
const { notesDiagram } = require('../../dist-electron/core/projects/notes-diagram.js');

test('creates an embedded HTML export for diagrams and documents', () => {
  const view = { workspaceId: 'orbita-local', projectId: 'notes-test', name: 'Notes', areaId: 'architecture', diagrams: [notesDiagram, { ...notesDiagram, id: 'temporary-map', title: 'Temporary map' }] };
  const diagramHtml = createExportHtml(view, notesDiagram);
  assert.match(diagramHtml, /<svg /);
  assert.match(diagramHtml, /id="orbita-data"/);
  const documentHtml = createExportHtml(view, notesDiagram, { name: 'decisions', revision: 'r1', text: '<unsafe>', origin: 'session' });
  assert.match(documentHtml, /&lt;unsafe&gt;/);
  assert.match(documentHtml, /"projectId":"notes-test"/);
  assert.match(documentHtml, /Diagrama 2: Temporary map/);
  assert.match(documentHtml, /Content-Security-Policy/);
  assert.doesNotMatch(documentHtml, /script-src[^;]*unsafe-inline/);
  const longDocumentHtml = createExportHtml(view, notesDiagram, { name: 'flux-long', revision: 'r2', text: Array.from({ length: 240 }, (_, index) => `Sección ${index + 1}: arquitectura, estrategia y decisiones.`).join('\n'), origin: 'session' });
  assert.equal((longDocumentHtml.match(/<svg /g) ?? []).length, 2);
  assert.match(longDocumentHtml, /Sección 240/);
});

test('exports a complete SVG and safe filename', () => {
  const svg = diagramExportSvg(notesDiagram);
  assert.match(svg, /viewBox="0 0 1000 586"/);
  assert.match(svg, /Interfaz de práctica/);
  assert.equal(safeFilename('Árbol / Notes 02'), 'rbol-notes-02');
});
