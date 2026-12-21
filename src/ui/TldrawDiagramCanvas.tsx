import { Tldraw, createShapeId, toRichText, type Editor, type TLShapePartial } from 'tldraw';
import 'tldraw/tldraw.css';
import type { NotesDiagramState } from '../../core/projects/notes-diagram';

interface TldrawDiagramCanvasProps {
  diagram: NotesDiagramState;
}

function createShapes(diagram: NotesDiagramState): TLShapePartial[] {
  const nodeShapes = diagram.nodes.map((node) => {
    const position = diagram.layout.nodes[node.id] ?? { x: 0, y: 0 };
    return {
      id: createShapeId(`orbita-node-${node.id}`),
      type: 'geo' as const,
      x: position.x,
      y: position.y,
      props: {
        geo: 'rectangle' as const,
        w: 220,
        h: 96,
        richText: toRichText(`${node.name}\n${node.technology}`),
        color: node.external ? 'grey' as const : 'blue' as const,
        fill: 'solid' as const,
        size: 'm' as const,
      },
    };
  });
  const edgeShapes = diagram.relationships.flatMap((edge) => {
    const from = diagram.layout.nodes[edge.from];
    const to = diagram.layout.nodes[edge.to];
    if (!from || !to) return [];
    return [{
      id: createShapeId(`orbita-edge-${edge.id}`),
      type: 'arrow' as const,
      x: from.x + 110,
      y: from.y + 48,
      props: {
        start: { x: 0, y: 0 },
        end: { x: to.x - from.x, y: to.y - from.y },
        richText: toRichText(edge.purpose),
        color: 'grey' as const,
        size: 's' as const,
      },
    }];
  });
  return [...edgeShapes, ...nodeShapes];
}

function mountDiagram(editor: Editor, diagram: NotesDiagramState): void {
  editor.selectAll().deleteShapes(editor.getSelectedShapeIds());
  editor.createShapes(createShapes(diagram));
  editor.updateInstanceState({ isReadonly: true });
  editor.zoomToFit({ immediate: true });
}

export function TldrawDiagramCanvas({ diagram }: TldrawDiagramCanvasProps) {
  const licenseKey = import.meta.env.VITE_TLDRAW_LICENSE_KEY;
  if (!licenseKey) {
    return (
      <div className="tldraw-unavailable" data-testid="tldraw-unavailable" role="status">
        <strong>tldraw necesita una licencia para esta aplicación de escritorio.</strong>
        <p>La integración ya está preparada como capa visual de solo lectura, pero no se activa sin una licencia `VITE_TLDRAW_LICENSE_KEY`. El modelo semántico de Órbita permanece intacto.</p>
      </div>
    );
  }
  return (
    <div className="tldraw-diagram" data-testid="tldraw-diagram" aria-label="Canvas tldraw de solo lectura">
      <Tldraw
        key={`${diagram.id}:${diagram.updatedAt ?? ''}:${diagram.nodes.length}:${diagram.relationships.length}`}
        licenseKey={licenseKey}
        hideUi
        onMount={(editor) => mountDiagram(editor, diagram)}
      />
    </div>
  );
}
