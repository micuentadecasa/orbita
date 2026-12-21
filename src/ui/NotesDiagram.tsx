import type { NotesDiagramState } from '../../core/projects/notes-diagram';

interface NotesDiagramProps {
  diagram: NotesDiagramState;
  projectName?: string;
}

export function NotesDiagram({ diagram, projectName = 'Proyecto' }: NotesDiagramProps) {
  const positions = Object.values(diagram.layout.nodes);
  const canvasWidth = Math.max(1000, ...positions.map((position) => position.x + 265));
  const canvasHeight = Math.max(570, ...positions.map((position) => position.y + 146));
  return (
    <figure className="notes-diagram">
      <svg viewBox={`0 0 ${canvasWidth} ${canvasHeight}`} width={canvasWidth} height={canvasHeight} role="img" aria-labelledby="notes-diagram-title notes-diagram-description">
        <title id="notes-diagram-title">{diagram.title}</title>
        <desc id="notes-diagram-description">Diagrama documental del proyecto Notes. La semántica y la disposición se actualizan por pasos estructurados.</desc>
        <defs>
          <marker id="notes-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
          </marker>
        </defs>
        <rect className="diagram-boundary" x="335" y="25" width="630" height="530" rx="18" />
        <text className="diagram-boundary-title" x="355" y="49">Proyecto · {projectName}</text>
        {diagram.relationships.map((edge) => {
          const layout = diagram.layout.relationships[edge.id];
          return layout && (
            <g key={edge.id} className="diagram-edge">
              <path d={layout.path} fill="none" markerEnd="url(#notes-arrow)" />
              <text x={layout.x} y={layout.y} textAnchor="middle">{edge.purpose}</text>
            </g>
          );
        })}
        {diagram.nodes.map((node) => {
          const position = diagram.layout.nodes[node.id];
          return (
            <g key={node.id} className={`diagram-node${node.external ? ' external' : ''}`} transform={`translate(${position.x} ${position.y})`}>
              <title>{node.responsibility}</title>
              <rect width="220" height="96" rx="12" />
              <text className="diagram-node-title" x="110" y="29" textAnchor="middle">{node.name}</text>
              {node.technology.split(' · ').map((line, index) => <text key={line} x="110" y={54 + index * 19} textAnchor="middle">{line}</text>)}
            </g>
          );
        })}
      </svg>
      <figcaption>{diagram.status === 'session-draft' ? 'Borrador de sesión · cambio reversible · la referencia original permanece intacta.' : 'Propuesta documental basada en README.md y pyproject.toml. No es una revisión aprobada.'}</figcaption>
    </figure>
  );
}
