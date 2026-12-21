import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { ProjectView } from '../core/projects/types';
import type { ConnectionResult, OrbitaBridge } from '../core/bridge';

contextBridge.exposeInMainWorld('orbita', {
  getProjectView: (): Promise<ProjectView> => ipcRenderer.invoke('orbita:get-project-view'),
  selectArea: (areaId: string) => ipcRenderer.invoke('orbita:select-area', areaId),
  toggleArtifactFavorite: (type: 'document' | 'diagram', id: string, favorite: boolean) => ipcRenderer.invoke('orbita:toggle-artifact-favorite', type, id, favorite),
  updateArtifactMetadata: (type: 'document' | 'diagram', id: string, metadata: { description: string; tags: string[]; artifactClass: 'canonical' | 'temporary' }) => ipcRenderer.invoke('orbita:update-artifact-metadata', type, id, metadata),
  getArtifactVersions: (type: 'document' | 'diagram', id: string) => ipcRenderer.invoke('orbita:get-artifact-versions', type, id),
  restoreArtifactVersion: (type: 'document' | 'diagram', id: string, versionId: string) => ipcRenderer.invoke('orbita:restore-artifact-version', type, id, versionId),
  updateDiagramAnnotations: (id: string, annotations: Array<{ id: string; text: string; x: number; y: number }>) => ipcRenderer.invoke('orbita:update-diagram-annotations', id, annotations),
  addDiagramNode: (id: string, node: { name: string; technology: string; responsibility: string; external: boolean }) => ipcRenderer.invoke('orbita:add-diagram-node', id, node),
  createBlankDiagram: (title: string) => ipcRenderer.invoke('orbita:create-blank-diagram', title),
  createDiagramSteps: (id: string) => ipcRenderer.invoke('orbita:create-diagram-steps', id),
  deleteArtifact: (type: 'document' | 'diagram', id: string) => ipcRenderer.invoke('orbita:delete-artifact', type, id),
  getProjects: () => ipcRenderer.invoke('orbita:get-projects'),
  selectProject: (id: string) => ipcRenderer.invoke('orbita:select-project', id),
  addProject: () => ipcRenderer.invoke('orbita:add-project'),
  onProjectView: (listener: (view: ProjectView) => void) => {
    const handler = (_event: IpcRendererEvent, view: ProjectView) => listener(view);
    ipcRenderer.on('orbita:project-view', handler);
    return () => { ipcRenderer.removeListener('orbita:project-view', handler); };
  },
  connectCodex: (): Promise<ConnectionResult> => ipcRenderer.invoke('orbita:connect-codex'),
  restoreSession: (): Promise<ConnectionResult | null> => ipcRenderer.invoke('orbita:restore-session'),
  cancelConnection: (): Promise<void> => ipcRenderer.invoke('orbita:cancel-connect'),
  sendCommand: (text: string) => ipcRenderer.invoke('orbita:send-command', text),
  cancelCommand: (): Promise<void> => ipcRenderer.invoke('orbita:cancel-command'),
  undoDiagram: (): Promise<{ status: 'completed' | 'error'; message: string }> => ipcRenderer.invoke('orbita:undo-diagram'),
  selectDiagram: (id: string): Promise<{ status: 'completed' | 'error'; message: string }> => ipcRenderer.invoke('orbita:select-diagram', id),
  selectDocument: (name: string): Promise<{ status: 'completed' | 'error'; message: string }> => ipcRenderer.invoke('orbita:select-document', name),
  cancelEdit: (): Promise<{ status: 'completed' | 'error'; message: string }> => ipcRenderer.invoke('orbita:cancel-edit'),
  transcribeVoice: (audio: ArrayBuffer) => ipcRenderer.invoke('orbita:transcribe-voice', audio),
  exportArtifact: (format: 'png' | 'html', pngDataUrl?: string) => ipcRenderer.invoke('orbita:export-artifact', format, pngDataUrl),
} satisfies OrbitaBridge);
