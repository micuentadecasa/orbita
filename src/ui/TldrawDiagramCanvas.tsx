import { useRef, useState } from 'react';
import { Tldraw, createShapeId, renderPlaintextFromRichText, toRichText, type Editor, type TLShapePartial, type TLShapeId } from 'tldraw';
import 'tldraw/tldraw.css';
import type { DiagramAnnotation, NotesDiagramState } from '../../core/projects/notes-diagram';

interface TldrawDiagramCanvasProps {
  diagram: NotesDiagramState;
  onAnnotationsChange?: (annotations: DiagramAnnotation[]) => void;
}

function createShapes(diagram: NotesDiagramState): TLShapePartial[] {
  const nodeShapes = diagram.nodes.map((node) => {
    const position = diagram.layout.nodes[node.id] ?? { x: 0, y: 0 };
    return {
      id: createShapeId(`orbita-node-${node.id}`),
      type: 'geo' as const,
      x: position.x,
      y: position.y,
      isLocked: true,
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
      isLocked: true,
      props: {
        start: { x: 0, y: 0 },
        end: { x: to.x - from.x, y: to.y - from.y },
        richText: toRichText(edge.purpose),
        color: 'grey' as const,
        size: 's' as const,
      },
    }];
  });
  const annotationShapes = (diagram.annotations ?? []).filter((annotation) => annotation.text.trim()).map((annotation) => ({
    id: annotation.id as TLShapeId,
    type: 'note' as const,
    x: annotation.x,
    y: annotation.y,
    props: { richText: toRichText(annotation.text) },
  }));
  return [...edgeShapes, ...nodeShapes, ...annotationShapes];
}

function readAnnotations(editor: Editor): DiagramAnnotation[] {
  return editor.getCurrentPageShapes().filter((shape) => shape.type === 'note').map((shape) => ({
    id: String(shape.id),
    text: renderPlaintextFromRichText(editor, shape.props.richText).trim(),
    x: shape.x,
    y: shape.y,
  })).filter((annotation) => annotation.text);
}

function mountDiagram(editor: Editor, diagram: NotesDiagramState, onAnnotationsChange?: (annotations: DiagramAnnotation[]) => void): void {
  editor.selectAll().deleteShapes(editor.getSelectedShapeIds());
  editor.createShapes(createShapes(diagram));
  editor.zoomToFit({ immediate: true });
  if (!onAnnotationsChange) return;
  let pending: ReturnType<typeof setTimeout> | undefined;
  editor.store.listen(() => {
    clearTimeout(pending);
    pending = setTimeout(() => onAnnotationsChange(readAnnotations(editor)), 250);
  });
}

export function TldrawDiagramCanvas({ diagram, onAnnotationsChange }: TldrawDiagramCanvasProps) {
  const licenseKey = import.meta.env.VITE_TLDRAW_LICENSE_KEY;
  const canUseTldraw = Boolean(licenseKey) || import.meta.env.DEV;
  const editorRef = useRef<Editor | null>(null);
  const [noteText, setNoteText] = useState('');
  if (!canUseTldraw) {
    return (
      <div className="tldraw-unavailable" data-testid="tldraw-unavailable" role="status">
        <strong>tldraw necesita una licencia para esta aplicación de escritorio.</strong>
        <p>La integración está preparada para notas interactivas, pero no se activa sin una licencia `VITE_TLDRAW_LICENSE_KEY`. El modelo semántico de Órbita permanece intacto.</p>
      </div>
    );
  }
  const addNote = () => {
    const editor = editorRef.current;
    const text = noteText.trim();
    if (!editor || !text) return;
    const bounds = editor.getCurrentPageBounds();
    editor.createShape({
      id: createShapeId(`orbita-note-${Date.now()}`),
      type: 'note',
      x: (bounds?.maxX ?? 220) + 32,
      y: bounds?.minY ?? 80,
      props: { richText: toRichText(text.slice(0, 1000)) },
    });
    setNoteText('');
  };
  return (
    <div className="tldraw-diagram" data-testid="tldraw-diagram" aria-label="Canvas tldraw interactivo">
      <div className="tldraw-toolbar">
        <input aria-label="Texto de nueva nota" value={noteText} maxLength={1000} placeholder="Escribe una nota…" onChange={(event) => setNoteText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') addNote(); }} />
        <button type="button" onClick={addNote} disabled={!noteText.trim()}>Añadir nota</button>
        <span>Los nodos semánticos están bloqueados; las notas se guardan aparte.</span>
      </div>
      <Tldraw
        key={`${diagram.id}:${diagram.nodes.length}:${diagram.relationships.length}`}
        licenseKey={licenseKey || undefined}
        hideUi
        onMount={(editor) => { editorRef.current = editor; mountDiagram(editor, diagram, onAnnotationsChange); }}
      />
    </div>
  );
}
