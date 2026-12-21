import type { OrbitaBridge, ConnectionResult, CommandResult, ExportResult, VoiceTranscriptionResult } from '../../core/bridge';
import type { ArtifactType, ArtifactVersion, ProjectSummary, ProjectView } from '../../core/projects/types';
import { notesDiagram, type DiagramAnnotation, type NotesDiagramState } from '../../core/projects/notes-diagram';

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export function createWebBridge(): OrbitaBridge {
  const listeners = new Set<(view: ProjectView) => void>();
  const summary: ProjectSummary = { workspaceId: 'orbita-local', projectId: 'notes-test', name: 'Notes', alias: '@notes', areaId: 'architecture' };
  let diagram: NotesDiagramState = clone(notesDiagram);
  let areaId = 'architecture';

  const view = (): ProjectView => ({
    workspaceId: summary.workspaceId,
    projectId: summary.projectId,
    name: summary.name,
    areaId,
    access: 'read-only',
    status: 'ready',
    message: 'Órbita Studio en modo web local.',
    documents: [],
    areas: [
      { areaId: 'architecture', title: 'Arquitectura', status: 'available' },
      { areaId: 'strategy', title: 'Estrategia', status: 'empty' },
      { areaId: 'presentations', title: 'Presentaciones', status: 'empty' },
    ],
    diagram: areaId === 'architecture' ? clone(diagram) : undefined,
    diagrams: areaId === 'architecture' ? [clone(diagram)] : [],
    diagramRevision: diagram.updatedAt ?? 'web-local',
  });
  const publish = () => {
    const next = view();
    listeners.forEach((listener) => listener(next));
  };
  const ready = (): ConnectionResult => ({ state: 'ready', provider: 'web-local', model: 'semantic-ui', response: 'Modo web local activo.', durationMs: 0, restored: true });
  const notAvailable = (message: string): CommandResult => ({ status: 'error', message });

  return {
    getProjectView: async () => view(),
    selectArea: async (nextAreaId) => {
      areaId = nextAreaId;
      publish();
      return { status: 'completed', message: `Área «${nextAreaId}» abierta.` };
    },
    toggleArtifactFavorite: async () => ({ status: 'error', message: 'Los favoritos requieren la app Electron.' }),
    updateArtifactMetadata: async () => ({ status: 'error', message: 'La edición de fichas requiere la app Electron.' }),
    getArtifactVersions: async (_type: ArtifactType, _id: string): Promise<ArtifactVersion[]> => [],
    restoreArtifactVersion: async () => ({ status: 'error', message: 'Las versiones requieren la app Electron.' }),
    updateDiagramAnnotations: async (id: string, annotations: DiagramAnnotation[]) => {
      if (id !== diagram.id) return { status: 'error', message: 'Diagrama no encontrado.' };
      diagram = { ...diagram, annotations: clone(annotations), updatedAt: new Date().toISOString() };
      publish();
      return { status: 'completed', message: 'Notas guardadas en esta sesión web.' };
    },
    deleteArtifact: async () => ({ status: 'error', message: 'El borrado requiere la app Electron.' }),
    getProjects: async () => [summary],
    selectProject: async () => ({ status: 'completed', message: 'Proyecto Notes abierto en modo web.' }),
    addProject: async () => ({ status: 'error', message: 'Añadir proyectos requiere la app Electron.' }),
    onProjectView: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    connectCodex: async () => ready(),
    restoreSession: async () => ready(),
    cancelConnection: async () => undefined,
    sendCommand: async (_text): Promise<CommandResult> => notAvailable('Las órdenes del agente requieren la app Electron.'),
    cancelCommand: async () => undefined,
    undoDiagram: async () => ({ status: 'error', message: 'Deshacer requiere la app Electron.' }),
    selectDiagram: async () => {
      areaId = 'architecture';
      publish();
      return { status: 'completed', message: 'Diagrama abierto.' };
    },
    selectDocument: async () => ({ status: 'error', message: 'No hay documentos en el modo web.' }),
    cancelEdit: async () => ({ status: 'error', message: 'No hay una edición abierta.' }),
    transcribeVoice: async (_audio): Promise<VoiceTranscriptionResult> => ({ status: 'error', message: 'El dictado requiere la app Electron.' }),
    exportArtifact: async (_format): Promise<ExportResult> => ({ status: 'error', message: 'La exportación requiere la app Electron.' }),
  };
}
