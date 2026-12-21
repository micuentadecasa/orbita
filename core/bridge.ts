import type { ProjectSummary, ProjectView } from './projects/types';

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
  toggleArtifactFavorite(type: 'document' | 'diagram', id: string, favorite: boolean): Promise<{ status: 'completed' | 'error'; message: string }>;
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
