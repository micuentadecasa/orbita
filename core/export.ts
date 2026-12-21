import type { NotesDiagramState } from './projects/notes-diagram';
import type { ProjectDocument, ProjectView } from './projects/types';

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] as string));
}

export function safeFilename(value: string): string {
  return value.toLocaleLowerCase('es').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'orbita-export';
}

export function diagramExportSvg(diagram: NotesDiagramState): string {
  const positions = Object.values(diagram.layout.nodes);
  const width = Math.max(1000, ...positions.map((position) => position.x + 265));
  const height = Math.max(570, ...positions.map((position) => position.y + 146));
  const edges = diagram.relationships.map((edge) => {
    const layout = diagram.layout.relationships[edge.id];
    return layout ? `<g class="edge"><path d="${escapeHtml(layout.path)}"/><text x="${layout.x}" y="${layout.y}">${escapeHtml(edge.purpose)}</text></g>` : '';
  }).join('');
  const nodes = diagram.nodes.map((node) => {
    const position = diagram.layout.nodes[node.id];
    return `<g class="node${node.external ? ' external' : ''}" transform="translate(${position.x} ${position.y})"><rect width="220" height="96" rx="12"/><text class="title" x="110" y="29" text-anchor="middle">${escapeHtml(node.name)}</text>${node.technology.split(' · ').map((line, index) => `<text x="110" y="${54 + index * 19}" text-anchor="middle">${escapeHtml(line)}</text>`).join('')}</g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><style>svg{font-family:system-ui,sans-serif;background:#fff}.edge path{stroke:#6a7e9f;stroke-width:1.8;fill:none}.edge text{fill:#506481;font-size:11px;text-anchor:middle;paint-order:stroke;stroke:#fff;stroke-width:3px}.node rect{fill:#edf4ff;stroke:#7fa8e5;stroke-width:1.5}.node.external rect{fill:#fff;stroke:#bdc8d8}.node text{fill:#516683;font-size:14px}.node .title{fill:#18395e;font-size:16px;font-weight:650}</style>${edges}${nodes}</svg>`;
}

export function createExportHtml(view: ProjectView, diagram: NotesDiagramState, document?: ProjectDocument): string {
  const title = document?.name ?? diagram.title;
  const embeddedDiagrams = document ? (view.diagrams?.length ? view.diagrams : [diagram]) : [diagram];
  const payload = JSON.stringify({
    workspaceId: view.workspaceId, projectId: view.projectId, areaId: view.areaId, title,
    document: document ?? null, diagram: document ? null : diagram, diagrams: embeddedDiagrams,
  }).replace(/</g, '\\u003c');
  const diagramSections = embeddedDiagrams.map((item, index) => `<section><h2>Diagrama ${index + 1}: ${escapeHtml(item.title)}</h2>${diagramExportSvg(item)}</section>`).join('');
  const body = document ? `<article><pre>${escapeHtml(document.text)}</pre></article>${diagramSections}` : diagramExportSvg(diagram);
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"><title>${escapeHtml(title)}</title><style>body{margin:32px;color:#172033;background:#fff;font:14px/1.5 system-ui,sans-serif}h1{font-size:24px}h2{margin-top:36px;font-size:18px}pre{white-space:pre-wrap;font:14px/1.6 ui-monospace,monospace}section{break-inside:avoid;margin-top:24px}svg{max-width:100%;height:auto}</style></head><body><h1>${escapeHtml(title)}</h1>${body}<script type="application/json" id="orbita-data">${payload}</script></body></html>`;
}
