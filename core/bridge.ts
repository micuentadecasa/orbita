import type { ArtifactType, ArtifactVersion, ProjectSummary, ProjectView } from './projects/types';
import type { DiagramAnnotation, DiagramNode, DiagramStep } from './projects/notes-diagram';

export interface ConnectionResult {
  state: 'ready';
  provider: string;
  model: string;
  response: string;
  durationMs: number;
  restored: boolean;
}

export type CommandResult =
  | { status: 'completed'; text: string }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

export type VoiceTranscriptionResult =
  | { status: 'completed'; text: string }
  | { status: 'error'; message: string };

export type ExportFormat = 'png' | 'html';
export type ExportResult =
  | { status: 'completed'; path: string }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

export interface OrbitaBridge {
  getProjectView(): Promise<ProjectView>;
  selectArea(areaId: string): Promise<{ status: 'completed' | 'error'; message: string }>;
  toggleArtifactFavorite(type: ArtifactType, id: string, favorite: boolean): Promise<{ status: 'completed' | 'error'; message: string }>;
  updateArtifactMetadata(type: ArtifactType, id: string, metadata: { description: string; tags: string[]; artifactClass: 'canonical' | 'temporary' }): Promise<{ status: 'completed' | 'error'; message: string }>;
  getArtifactVersions(type: ArtifactType, id: string): Promise<ArtifactVersion[]>;
  restoreArtifactVersion(type: ArtifactType, id: string, versionId: string): Promise<{ status: 'completed' | 'error'; message: string }>;
  updateDiagramAnnotations(id: string, annotations: DiagramAnnotation[]): Promise<{ status: 'completed' | 'error'; message: string }>;
  addDiagramNode(id: string, node: Pick<DiagramNode, 'name' | 'technology' | 'responsibility' | 'external'>): Promise<{ status: 'completed' | 'error'; message: string }>;
  createBlankDiagram(title: string): Promise<{ status: 'completed' | 'error'; message: string }>;
  createDiagramSteps(id: string): Promise<{ status: 'completed' | 'error'; message: string; steps?: DiagramStep[] }>;
  deleteArtifact(type: ArtifactType, id: string): Promise<{ status: 'completed' | 'error'; message: string }>;
  getProjects(): Promise<ProjectSummary[]>;
  selectProject(id: string): Promise<{ status: 'completed' | 'error'; message: string }>;
  addProject(): Promise<{ status: 'completed' | 'cancelled' | 'error'; message: string; project?: ProjectSummary }>;
  onProjectView(listener: (view: ProjectView) => void): () => void;
  connectCodex(): Promise<ConnectionResult>;
  restoreSession(): Promise<ConnectionResult | null>;
  cancelConnection(): Promise<void>;
  sendCommand(text: string): Promise<CommandResult>;
  cancelCommand(): Promise<void>;
  undoDiagram(): Promise<{ status: 'completed' | 'error'; message: string }>;
  selectDiagram(id: string): Promise<{ status: 'completed' | 'error'; message: string }>;
  selectDocument(name: string): Promise<{ status: 'completed' | 'error'; message: string }>;
  cancelEdit(): Promise<{ status: 'completed' | 'error'; message: string }>;
  transcribeVoice(audio: ArrayBuffer): Promise<VoiceTranscriptionResult>;
  exportArtifact(format: ExportFormat, pngDataUrl?: string): Promise<ExportResult>;
}
