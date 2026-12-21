import type { NotesDiagramState } from './notes-diagram';

export type ProjectDocumentOrigin = 'source' | 'session';
export type ArtifactClass = 'canonical' | 'temporary';
export type ProjectDocumentFormat = 'text' | 'html';
export type ProjectDocumentKind = 'code' | 'app' | 'strategy';
export type ProjectDocumentStatus = 'current' | 'stale';
export type ArtifactType = 'document' | 'diagram';

export interface ArtifactVersion {
  versionId: string;
  artifactType: ArtifactType;
  artifactId: string;
  areaId: string;
  revision: string;
  createdAt: string;
  snapshot: ProjectDocument | NotesDiagramState;
}

export interface ProjectDocument {
  name: string;
  revision: string;
  text: string;
  origin: ProjectDocumentOrigin;
  kind?: ProjectDocumentKind;
  status?: ProjectDocumentStatus;
  sourceRevisions?: Record<string, string>;
  relatedNodeIds?: string[];
  artifactClass?: ArtifactClass;
  description?: string;
  tags?: string[];
  areaId?: string;
  createdAt?: string;
  updatedAt?: string;
  format?: ProjectDocumentFormat;
  sourceArtifactName?: string;
  favorite?: boolean;
}

export interface ProjectArea {
  areaId: string;
  title: string;
  status: 'available' | 'empty';
}

export interface ProjectSummary {
  workspaceId: string;
  projectId: string;
  name: string;
  alias: string;
  areaId: string;
}

export interface ProjectView {
  workspaceId: string;
  projectId: string;
  name: string;
  areaId: string;
  access: 'read-only';
  status: 'ready' | 'unavailable';
  message: string;
  documents: ProjectDocument[];
  areas?: ProjectArea[];
  diagram?: NotesDiagramState;
  diagrams?: NotesDiagramState[];
  focusDocument?: string;
  focusDiagram?: string;
  activeDocument?: string;
  diagramRevision?: string;
}
