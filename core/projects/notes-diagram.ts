export interface DiagramNode {
  id: string;
  name: string;
  technology: string;
  responsibility: string;
  external: boolean;
}

export interface DiagramAnnotation {
  id: string;
  text: string;
  x: number;
  y: number;
}


export interface DiagramRelationship {
  id: string;
  from: string;
  to: string;
  purpose: string;
}

export interface DiagramStep {
  id: string;
  title: string;
  description?: string;
  nodeIds: string[];
  relationshipIds: string[];
}

export interface DiagramPosition {
  x: number;
  y: number;
}

export interface DiagramEdgeLayout {
  path: string;
  x: number;
  y: number;
}

export interface NotesDiagramState {
  id: string;
  title: string;
  status: 'documentary-proposal' | 'session-draft';
  artifactClass?: 'canonical' | 'temporary';
  description?: string;
  tags?: string[];
  areaId?: string;
  createdAt?: string;
  updatedAt?: string;
  favorite?: boolean;
  sources: string[];
  nodes: DiagramNode[];
  relationships: DiagramRelationship[];
  layout: {
    nodes: Record<string, DiagramPosition>;
    relationships: Record<string, DiagramEdgeLayout>;
  };
  annotations?: DiagramAnnotation[];
  steps?: DiagramStep[];
}

const initialNodes: DiagramNode[] = [
  { id: 'browser', name: 'Interfaz de práctica', technology: 'Navegador · AlphaTab', responsibility: 'Importar, consultar la biblioteca y abrir notación.', external: true },
  { id: 'api', name: 'Aplicación local', technology: 'Python · FastAPI', responsibility: 'Exponer importaciones, canciones y revisiones de partituras.', external: false },
  { id: 'database', name: 'Catálogo y trabajos', technology: 'SQLite', responsibility: 'Persistir canciones, trabajos y revisiones.', external: false },
  { id: 'youtube', name: 'YouTube', technology: 'Fuente externa', responsibility: 'Proporcionar la grabación de origen.', external: true },
  { id: 'worker', name: 'Worker local', technology: 'Python · un proceso', responsibility: 'Procesar la cola de importación secuencialmente.', external: false },
  { id: 'transcription', name: 'Procesamiento de audio', technology: 'yt-dlp · FFmpeg / MuScriptor', responsibility: 'Descargar audio y transcribir batería localmente.', external: false },
  { id: 'scores', name: 'Partituras y artefactos', technology: 'Practice Score JSON · MusicXML', responsibility: 'Conservar el modelo canónico y la notación derivada.', external: false },
];

const initialRelationships: DiagramRelationship[] = [
  { id: 'browser-api', from: 'browser', to: 'api', purpose: 'consultas / importación' },
  { id: 'api-database', from: 'api', to: 'database', purpose: 'catálogo / trabajos' },
  { id: 'worker-database', from: 'worker', to: 'database', purpose: 'cola / estado' },
  { id: 'worker-transcription', from: 'worker', to: 'transcription', purpose: 'procesa audio' },
  { id: 'youtube-transcription', from: 'youtube', to: 'transcription', purpose: 'grabación de origen' },
  { id: 'transcription-scores', from: 'transcription', to: 'scores', purpose: 'genera' },
  { id: 'scores-browser', from: 'scores', to: 'browser', purpose: 'notación para practicar' },
];

const initialLayout = {
  nodes: {
    browser: { x: 45, y: 70 }, api: { x: 365, y: 70 }, database: { x: 700, y: 70 },
    youtube: { x: 45, y: 260 }, worker: { x: 365, y: 260 }, transcription: { x: 700, y: 260 },
    scores: { x: 700, y: 440 },
  },
  relationships: {
    'browser-api': { path: 'M 265 118 H 365', x: 315, y: 99 },
    'api-database': { path: 'M 585 118 H 700', x: 642, y: 99 },
    'worker-database': { path: 'M 475 260 V 210 H 810 V 166', x: 638, y: 201 },
    'worker-transcription': { path: 'M 585 308 H 700', x: 642, y: 296 },
    'youtube-transcription': { path: 'M 155 356 V 398 H 670 V 338 H 700', x: 475, y: 389 },
    'transcription-scores': { path: 'M 810 356 V 440', x: 862, y: 421 },
    'scores-browser': { path: 'M 700 488 H 20 V 118 H 45', x: 360, y: 479 },
  },
} satisfies NotesDiagramState['layout'];

export const notesDiagram: NotesDiagramState = {
  id: 'notes-components-preview', title: 'DrumCoach · importación y práctica', status: 'documentary-proposal',
  artifactClass: 'canonical', description: 'Arquitectura de referencia del proyecto Notes y su flujo de importación y práctica.',
  tags: ['arquitectura', 'c4', 'importación'], areaId: 'architecture', favorite: true,
  sources: ['README.md', 'pyproject.toml'], nodes: initialNodes, relationships: initialRelationships, layout: initialLayout,
};

function edgePath(from: DiagramPosition, to: DiagramPosition): DiagramEdgeLayout {
  const fromX = from.x + 110;
  const fromY = from.y + 48;
  const toX = to.x + 110;
  const toY = to.y + 48;
  return { path: `M ${fromX} ${fromY} L ${toX} ${toY}`, x: Math.round((fromX + toX) / 2), y: Math.round((fromY + toY) / 2 - 7) };
}

export interface QueuePatchResult {
  state: NotesDiagramState;
  message: string;
  changed: boolean;
}

export interface NewDiagramInput {
  title: string;
  description?: string;
  tags?: string[];
  nodes: Array<Pick<DiagramNode, 'id' | 'name' | 'technology' | 'responsibility' | 'external'>>;
  relationships: Array<Pick<DiagramRelationship, 'from' | 'to' | 'purpose'>>;
}

function diagramId(title: string): string {
  const slug = title.toLocaleLowerCase('es').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  return `session-${slug || 'diagram'}`;
}

export function sameDiagramStructure(state: NotesDiagramState, input: NewDiagramInput): boolean {
  const stateNodeIds = state.nodes.map((node) => node.id).sort().join('|');
  const inputNodeIds = input.nodes.map((node) => node.id).sort().join('|');
  if (stateNodeIds !== inputNodeIds || state.relationships.length !== input.relationships.length) return false;
  const stateEdges = state.relationships.map((edge) => `${edge.from}>${edge.to}`).sort().join('|');
  const inputEdges = input.relationships.map((edge) => `${edge.from}>${edge.to}`).sort().join('|');
  return stateEdges === inputEdges;
}

export function createSessionDiagram(input: NewDiagramInput): NotesDiagramState {
  if (typeof input.title !== 'string' || !input.title.trim() || input.title.length > 120) throw new Error('El título del diagrama no es válido.');
  if (!Array.isArray(input.nodes) || input.nodes.length < 2 || input.nodes.length > 12) throw new Error('El diagrama necesita entre 2 y 12 nodos.');
  if (!Array.isArray(input.relationships) || input.relationships.length > 40) throw new Error('El diagrama supera el límite de relaciones.');
  const ids = new Set<string>();
  const nodes = input.nodes.map((node) => {
    if (!node || typeof node.id !== 'string' || !/^[a-z0-9_-]+$/u.test(node.id) || ids.has(node.id)) throw new Error('El diagrama contiene un ID de nodo inválido o duplicado.');
    if (typeof node.name !== 'string' || typeof node.technology !== 'string' || typeof node.responsibility !== 'string') throw new Error('Faltan datos de un nodo.');
    ids.add(node.id);
    return { ...node, id: node.id, name: node.name.trim(), technology: node.technology.trim(), responsibility: node.responsibility.trim(), external: Boolean(node.external) };
  });
  const relationships = input.relationships.map((edge, index) => {
    if (!edge || !ids.has(edge.from) || !ids.has(edge.to) || edge.from === edge.to || typeof edge.purpose !== 'string') throw new Error('El diagrama contiene una relación inválida.');
    return { id: `${edge.from}-${edge.to}-${index + 1}`, from: edge.from, to: edge.to, purpose: edge.purpose.trim() };
  });
  const positions = Object.fromEntries(nodes.map((node, index) => [node.id, { x: 45 + (index % 3) * 320, y: 70 + Math.floor(index / 3) * 170 }]));
  const relationshipsLayout: Record<string, DiagramEdgeLayout> = {};
  for (const edge of relationships) relationshipsLayout[edge.id] = edgePath(positions[edge.from], positions[edge.to]);
  const now = new Date().toISOString();
  return {
    id: diagramId(input.title),
    title: input.title.trim(),
    status: 'session-draft',
    artifactClass: 'temporary',
    description: typeof input.description === 'string' && input.description.trim() ? input.description.trim() : `Exploración temporal: ${input.title.trim()}`,
    tags: Array.isArray(input.tags) ? input.tags.filter((tag): tag is string => typeof tag === 'string').map((tag) => tag.trim()).filter(Boolean).slice(0, 12) : [],
    areaId: 'architecture',
    createdAt: now,
    updatedAt: now,
    sources: [],
    nodes,
    relationships,
    layout: { nodes: positions, relationships: relationshipsLayout },
  };
}

export function addQueueBetween(state: NotesDiagramState, fromId: string, toId: string): QueuePatchResult {
  const from = state.nodes.find((node) => node.id === fromId);
  const to = state.nodes.find((node) => node.id === toId);
  if (!from || !to || fromId === toId) throw new Error('Los extremos de la relación no existen.');
  const queueId = `${fromId}-queue-${toId}`;
  if (state.nodes.some((node) => node.id === queueId)) return { state, message: 'La cola ya existe.', changed: false };
  const direct = state.relationships.find((edge) => edge.from === fromId && edge.to === toId);
  if (!direct) throw new Error('No existe una relación directa que reemplazar.');
  const fromPosition = state.layout.nodes[fromId];
  const toPosition = state.layout.nodes[toId];
  const queuePosition = { x: Math.round((fromPosition.x + toPosition.x) / 2), y: Math.min(440, Math.max(fromPosition.y, toPosition.y) + 115) };
  const queue: DiagramNode = {
    id: queueId, name: 'Cola de trabajos', technology: 'Cola · propuesta',
    responsibility: 'Desacoplar la entrega de trabajos del consumidor.', external: false,
  };
  const nextPositions = { ...state.layout.nodes, [queueId]: queuePosition };
  const first: DiagramRelationship = { id: `${fromId}-${queueId}`, from: fromId, to: queueId, purpose: 'encola trabajo' };
  const second: DiagramRelationship = { id: `${queueId}-${toId}`, from: queueId, to: toId, purpose: 'consume trabajo' };
  const nextLayout = { ...state.layout, nodes: nextPositions, relationships: { ...state.layout.relationships } };
  nextLayout.relationships[first.id] = edgePath(nextPositions[fromId], queuePosition);
  nextLayout.relationships[second.id] = edgePath(queuePosition, nextPositions[toId]);
  delete nextLayout.relationships[direct.id];
  return {
    state: {
      ...state, status: 'session-draft', nodes: [...state.nodes, queue],
      relationships: state.relationships.filter((edge) => edge.id !== direct.id).concat(first, second), layout: nextLayout,
    },
    message: `Cola añadida entre ${from.name} y ${to.name} · Deshacer`, changed: true,
  };
}
