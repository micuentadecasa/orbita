import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { readNotesProject } from '../core/projects/source';
import { addQueueBetween, createSessionDiagram, notesDiagram, sameDiagramStructure, type DiagramAnnotation, type DiagramNode, type NewDiagramInput, type NotesDiagramState } from '../core/projects/notes-diagram';
import path from 'node:path';
import { OmpRpcClient, type RpcFrame } from '../runtime/omp/client';
import { TextCommands } from '../runtime/omp/commands';
import { recoverCodexSession } from '../runtime/omp/session';
import type { ConnectionResult, VoiceTranscriptionResult } from '../core/bridge';
import type { ArtifactType, ArtifactVersion, ProjectDocument, ProjectSummary, ProjectView } from '../core/projects/types';
import { mergeSessionDocuments, upsertSessionDocument, type SessionDocumentInput } from '../core/projects/session-documents';
import { openProjectStore, type ProjectStore, type StoredProject } from '../core/storage/sqlite';
import { createExportHtml, safeFilename } from '../core/export';

const isAutotest = process.env.ORBITA_AUTOTEST === '1';
app.setName('Órbita Studio');
if (isAutotest) {
  if (!process.env.ORBITA_TEST_ROOT) throw new Error('E2E requires an isolated data directory');
  const privateRoot = path.join(process.env.ORBITA_TEST_ROOT, 'private');
  mkdirSync(privateRoot, { recursive: true });
  app.setPath('userData', privateRoot);
}
const ompProfile = isAutotest ? 'default' : 'orbita-studio';
let ompClient: OmpRpcClient | null = null;

let textCommands: TextCommands | null = null;
let connectionResult: ConnectionResult | null = null;
let connectionAttempt: Promise<ConnectionResult | null> | null = null;
let connectionGeneration = 0;
let activeDiagram: NotesDiagramState = notesDiagram;
const diagramCatalog: NotesDiagramState[] = [notesDiagram];
const defaultProject: StoredProject = { workspaceId: 'orbita-local', projectId: 'notes-test', name: 'Notes', alias: '@notes', areaId: 'architecture', rootPath: path.join(app.getPath('home'), 'projects', 'notes') };
let activeProject: StoredProject = defaultProject;
const diagramHistory: NotesDiagramState[] = [];
interface PendingEdit {
  id: string;
  baseRevision: string;
  previous: NotesDiagramState;
  state: NotesDiagramState;
  steps: Array<{ stepId: string; payload: string; receipt: Record<string, unknown> }>;
}
let pendingEdit: PendingEdit | null = null;
const sessionDocumentPath = () => path.join(app.getPath('userData'), 'generated-documents', 'notes-test.json');
const sessionDiagramPath = () => path.join(app.getPath('userData'), 'generated-diagrams', 'notes-test.json');
let sessionDocuments: ProjectDocument[] = [];
let sessionDocumentsLoaded = false;
let sessionDiagramsLoaded = false;
let projectStore: ProjectStore | null = null;
let activeDocumentName: string | undefined;

async function loadSessionDocuments(): Promise<void> {
  if (sessionDocumentsLoaded) return;
  sessionDocumentsLoaded = true;
  const stored = projectStore?.loadDocuments(activeProject.projectId) ?? [];
  if (stored.length > 0) {
    sessionDocuments = stored;
    return;
  }
  if (activeProject.projectId !== 'notes-test') return;
  try {
    const parsed: unknown = JSON.parse(await readFile(sessionDocumentPath(), 'utf8'));
    if (!Array.isArray(parsed)) return;
    sessionDocuments = parsed.filter((document): document is ProjectDocument => (
      typeof document === 'object' && document !== null
      && (document as ProjectDocument).origin === 'session'
      && typeof (document as ProjectDocument).name === 'string'
      && typeof (document as ProjectDocument).revision === 'string'
      && typeof (document as ProjectDocument).text === 'string'
    ));
    projectStore?.replaceDocuments(activeProject.projectId, sessionDocuments);
  } catch {
    sessionDocuments = [];
  }
}

async function saveSessionDocuments(): Promise<void> {
  if (projectStore) {
    projectStore.replaceDocuments(activeProject.projectId, sessionDocuments);
    return;
  }
  const file = sessionDocumentPath();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(sessionDocuments, null, 2), { encoding: 'utf8', mode: 0o600 });
}

async function loadSessionDiagrams(): Promise<void> {
  if (sessionDiagramsLoaded) return;
  sessionDiagramsLoaded = true;
  const stored = projectStore?.loadDiagrams(activeProject.projectId) ?? [];
  if (stored.length > 0) {
    for (const diagram of stored) if (diagramCatalog.every((candidate) => candidate.id !== diagram.id)) diagramCatalog.push(diagram);
    return;
  }
  if (activeProject.projectId !== 'notes-test') return;
  try {
    const parsed: unknown = JSON.parse(await readFile(sessionDiagramPath(), 'utf8'));
    if (!Array.isArray(parsed)) return;
    for (const diagram of parsed) {
      if (typeof diagram !== 'object' || diagram === null || typeof (diagram as NotesDiagramState).id !== 'string' || typeof (diagram as NotesDiagramState).title !== 'string') continue;
      if (diagramCatalog.every((candidate) => candidate.id !== (diagram as NotesDiagramState).id)) diagramCatalog.push(diagram as NotesDiagramState);
    }
    projectStore?.replaceDiagrams(activeProject.projectId, diagramCatalog.filter((diagram) => diagram.id !== notesDiagram.id));
  } catch {
    // No generated diagrams yet.
  }
}

async function saveSessionDiagrams(): Promise<void> {
  const sessionDiagrams = diagramCatalog.filter((diagram) => diagram.id !== notesDiagram.id);
  if (projectStore) {
    projectStore.replaceDiagrams(activeProject.projectId, sessionDiagrams);
    return;
  }
  const file = sessionDiagramPath();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(sessionDiagrams, null, 2), { encoding: 'utf8', mode: 0o600 });
}

async function persistActiveDiagram(): Promise<void> {
  const index = diagramCatalog.findIndex((diagram) => diagram.id === activeDiagram.id);
  if (index >= 0) diagramCatalog[index] = activeDiagram;
  if (activeDiagram.id !== notesDiagram.id) await saveSessionDiagrams();
}

async function loadProjectView() {
  const root = activeProject.rootPath;
  await Promise.all([loadSessionDocuments(), loadSessionDiagrams()]);
  const view = await readNotesProject(root, app.getPath('userData'), {
    projectId: activeProject.projectId,
    name: activeProject.name,
    areaId: activeProject.areaId,
  });
  const visibleSourceDocuments = view.documents.filter((document) => (document.areaId ?? 'architecture') === activeProject.areaId);
  const visibleDocuments = sessionDocuments.filter((document) => (document.areaId ?? 'architecture') === activeProject.areaId);
  const visibleDiagrams = diagramCatalog.filter((diagram) => (diagram.areaId ?? 'architecture') === activeProject.areaId);
  const visibleActiveDiagram = visibleDiagrams.find((diagram) => diagram.id === activeDiagram.id) ?? visibleDiagrams[0];
  return {
    ...view,
    documents: [...visibleSourceDocuments, ...mergeSessionDocuments(visibleSourceDocuments, visibleDocuments)],
    ...(visibleActiveDiagram ? { diagram: visibleActiveDiagram } : {}),
    diagrams: visibleDiagrams,
    areas: projectStore?.listAreas(activeProject.projectId) ?? [{ areaId: 'architecture', title: 'Arquitectura', status: 'available' }],
    ...(activeDocumentName ? { activeDocument: activeDocumentName } : {}),
    diagramRevision: diagramRevision(activeDiagram),
  };
}

function projectOverviewDiagram(project: StoredProject): NotesDiagramState {
  const diagram = createSessionDiagram({
    title: `${project.name} · visión general`,
    description: `Vista canónica de referencia para ${project.name}.`,
    tags: ['arquitectura', 'visión general'],
    nodes: [
      { id: 'source', name: 'Documentación fuente', technology: 'Archivos autorizados', responsibility: 'Recoger la documentación de referencia del proyecto.', external: true },
      { id: 'workspace', name: project.name, technology: 'Proyecto local', responsibility: 'Contexto activo para consultas y documentación.', external: false },
    ],
    relationships: [{ from: 'source', to: 'workspace', purpose: 'documenta' }],
  });
  return { ...diagram, artifactClass: 'canonical', areaId: 'architecture' };
}

async function switchProject(project: StoredProject): Promise<{ status: 'completed' | 'error'; message: string }> {
  const view = await readNotesProject(project.rootPath, app.getPath('userData'), {
    projectId: project.projectId,
    name: project.name,
    areaId: project.areaId,
  });
  if (view.status !== 'ready') return { status: 'error', message: view.message };
  activeProject = project;
  sessionDocuments = [];
  sessionDocumentsLoaded = false;
  sessionDiagramsLoaded = false;
  activeDocumentName = undefined;
  pendingEdit = null;
  diagramHistory.length = 0;
  activeDiagram = project.projectId === 'notes-test' ? notesDiagram : projectOverviewDiagram(project);
  diagramCatalog.length = 0;
  diagramCatalog.push(activeDiagram);
  const nextView = await loadProjectView();
  publishProjectView(nextView, undefined, activeDiagram.id);
  return { status: 'completed', message: `Proyecto «${project.name}» abierto.` };
}

async function selectArea(areaId: string): Promise<{ status: 'completed' | 'error'; message: string }> {
  const area = projectStore?.listAreas(activeProject.projectId).find((candidate) => candidate.areaId === areaId);
  if (!area) return { status: 'error', message: 'Área no encontrada en el proyecto activo.' };
  activeProject = { ...activeProject, areaId };
  activeDocumentName = undefined;
  pendingEdit = null;
  diagramHistory.length = 0;
  publishProjectView(await loadProjectView());
  return { status: 'completed', message: `Área «${area.title}» abierta en ${activeProject.name}.` };
}

async function toggleArtifactFavorite(type: 'document' | 'diagram', id: string, favorite: boolean): Promise<{ status: 'completed' | 'error'; message: string }> {
  if (type === 'document') {
    const index = sessionDocuments.findIndex((document) => document.name === id && artifactArea(document) === activeProject.areaId);
    if (index < 0) return { status: 'error', message: 'Documento no encontrado en el área activa.' };
    sessionDocuments[index] = { ...sessionDocuments[index], favorite };
    await saveSessionDocuments();
    publishProjectView(await loadProjectView(), sessionDocuments[index].name);
    return { status: 'completed', message: favorite ? `Documento «${id}» añadido a favoritos.` : `Documento «${id}» quitado de favoritos.` };
  }
  if (id === notesDiagram.id) return { status: 'error', message: 'El diagrama base de Notes no se puede modificar.' };
  const index = diagramCatalog.findIndex((diagram) => diagram.id === id && artifactArea(diagram) === activeProject.areaId);
  if (index < 0) return { status: 'error', message: 'Diagrama no encontrado en el área activa.' };
  diagramCatalog[index] = { ...diagramCatalog[index], favorite };
  if (activeDiagram.id === id) activeDiagram = diagramCatalog[index];
  await saveSessionDiagrams();
  publishProjectView(await loadProjectView(), undefined, id);
  return { status: 'completed', message: favorite ? `Diagrama «${diagramCatalog[index].title}» añadido a favoritos.` : `Diagrama «${diagramCatalog[index].title}» quitado de favoritos.` };
}

function recordArtifactVersion(type: ArtifactType, artifact: ProjectDocument | NotesDiagramState): void {
  if (!projectStore) return;
  const artifactId = type === 'document' ? (artifact as ProjectDocument).name : (artifact as NotesDiagramState).id;
  const revision = type === 'document' ? (artifact as ProjectDocument).revision : diagramRevision(artifact as NotesDiagramState);
  const version: ArtifactVersion = {
    versionId: randomUUID(),
    artifactType: type,
    artifactId,
    areaId: artifactArea(artifact),
    revision,
    createdAt: new Date().toISOString(),
    snapshot: structuredClone(artifact),
  };
  projectStore.recordArtifactVersion(activeProject.projectId, version);
}

function normalizedMetadata(metadata: { description: string; tags: string[]; artifactClass: 'canonical' | 'temporary' }) {
  const description = metadata.description.trim().slice(0, 500);
  const tags = [...new Set(metadata.tags.map((tag) => tag.trim().toLocaleLowerCase('es')).filter(Boolean))].slice(0, 12);
  if (metadata.tags.some((tag) => tag.trim().length > 48)) throw new Error('Cada etiqueta admite como máximo 48 caracteres.');
  return { description, tags, artifactClass: artifactClass(metadata.artifactClass) };
}

async function updateArtifactMetadata(type: ArtifactType, id: string, metadata: { description: string; tags: string[]; artifactClass: 'canonical' | 'temporary' }): Promise<{ status: 'completed' | 'error'; message: string }> {
  try {
    const nextMetadata = normalizedMetadata(metadata);
    if (type === 'document') {
      const index = sessionDocuments.findIndex((document) => document.name === id && artifactArea(document) === activeProject.areaId);
      if (index < 0) return { status: 'error', message: 'Solo se pueden editar metadatos de documentos de sesión del área activa.' };
      recordArtifactVersion('document', sessionDocuments[index]);
      sessionDocuments[index] = { ...sessionDocuments[index], ...nextMetadata, updatedAt: new Date().toISOString() };
      await saveSessionDocuments();
      publishProjectView(await loadProjectView(), sessionDocuments[index].name);
      return { status: 'completed', message: `Ficha de «${id}» actualizada.` };
    }
    if (id === notesDiagram.id) return { status: 'error', message: 'El diagrama base de Notes no se puede modificar.' };
    const index = diagramCatalog.findIndex((diagram) => diagram.id === id && artifactArea(diagram) === activeProject.areaId);
    if (index < 0) return { status: 'error', message: 'Diagrama no encontrado en el área activa.' };
    recordArtifactVersion('diagram', diagramCatalog[index]);
    diagramCatalog[index] = { ...diagramCatalog[index], ...nextMetadata, updatedAt: new Date().toISOString() };
    if (activeDiagram.id === id) activeDiagram = diagramCatalog[index];
    await saveSessionDiagrams();
    publishProjectView(await loadProjectView(), undefined, id);
    return { status: 'completed', message: `Ficha de «${diagramCatalog[index].title}» actualizada.` };
  } catch (error) {
    return { status: 'error', message: error instanceof Error ? error.message : 'No se pudo actualizar la ficha.' };
  }
}

function getArtifactVersions(type: ArtifactType, id: string): ArtifactVersion[] {
  return projectStore?.loadArtifactVersions(activeProject.projectId, activeProject.areaId, type, id) ?? [];
}

async function restoreArtifactVersion(type: ArtifactType, id: string, versionId: string): Promise<{ status: 'completed' | 'error'; message: string }> {
  const version = getArtifactVersions(type, id).find((candidate) => candidate.versionId === versionId);
  if (!version) return { status: 'error', message: 'Versión no encontrada en el área activa.' };
  const now = new Date().toISOString();
  if (type === 'document') {
    const snapshot = version.snapshot as ProjectDocument;
    const baseName = `${snapshot.name} · restaurado`;
    let name = baseName;
    let suffix = 2;
    while (sessionDocuments.some((document) => document.name === name)) name = `${baseName} ${suffix++}`;
    const restored = {
      ...snapshot,
      name,
      origin: 'session' as const,
      artifactClass: 'temporary' as const,
      favorite: false,
      createdAt: now,
      updatedAt: now,
      revision: createHash('sha256').update(`${snapshot.text}:${now}`).digest('hex'),
    };
    sessionDocuments = [...sessionDocuments, restored];
    await saveSessionDocuments();
    activeDocumentName = restored.name;
    publishProjectView(await loadProjectView(), restored.name);
    return { status: 'completed', message: `Se creó «${restored.name}» como borrador restaurado.` };
  }
  const snapshot = version.snapshot as NotesDiagramState;
  const restoredId = `${snapshot.id}-restored-${randomUUID().slice(0, 8)}`;
  const restored = {
    ...structuredClone(snapshot),
    id: restoredId,
    title: `${snapshot.title} · restaurado`,
    status: 'session-draft' as const,
    artifactClass: 'temporary' as const,
    favorite: false,
    createdAt: now,
    updatedAt: now,
  };
  diagramHistory.push(activeDiagram);
  activeDiagram = restored;
  diagramCatalog.push(restored);
  await saveSessionDiagrams();
  publishProjectView(await loadProjectView(), undefined, restored.id);
  return { status: 'completed', message: `Se creó «${restored.title}» como borrador restaurado.` };
}

async function updateDiagramAnnotations(id: string, annotations: DiagramAnnotation[]): Promise<{ status: 'completed' | 'error'; message: string }> {
  if (annotations.length > 100) return { status: 'error', message: 'El diagrama admite como máximo 100 notas.' };
  const clean = annotations.map((annotation) => ({
    id: annotation.id.trim(),
    text: annotation.text.trim().slice(0, 1000),
    x: annotation.x,
    y: annotation.y,
  }));
  if (clean.some((annotation) => !annotation.id || !annotation.text || !Number.isFinite(annotation.x) || !Number.isFinite(annotation.y))) {
    return { status: 'error', message: 'Una nota del canvas no es válida.' };
  }
  const index = diagramCatalog.findIndex((diagram) => diagram.id === id && artifactArea(diagram) === activeProject.areaId);
  if (index < 0 || id === notesDiagram.id) return { status: 'error', message: 'Diagrama no encontrado o no editable en el área activa.' };
  const current = diagramCatalog[index];
  if (JSON.stringify(current.annotations ?? []) === JSON.stringify(clean)) return { status: 'completed', message: 'Notas sin cambios.' };
  recordArtifactVersion('diagram', current);
  diagramCatalog[index] = { ...current, annotations: clean, updatedAt: new Date().toISOString() };
  if (activeDiagram.id === id) activeDiagram = diagramCatalog[index];
  await saveSessionDiagrams();
  publishProjectView(await loadProjectView(), undefined, id);
  return { status: 'completed', message: `Notas del diagrama «${current.title}» guardadas.` };
}

function nodeIdForName(name: string, existing: NotesDiagramState['nodes']): string {
  const base = name.toLocaleLowerCase('es').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'node';
  let candidate = base;
  let suffix = 2;
  while (existing.some((node) => node.id === candidate)) candidate = `${base}-${suffix++}`;
  return candidate;
}

function draftFromCanonical(diagram: NotesDiagramState): NotesDiagramState {
  const now = new Date().toISOString();
  return {
    ...diagram,
    id: `${diagram.id}-draft-${Date.now()}`,
    title: `${diagram.title} · borrador`,
    status: 'session-draft',
    artifactClass: 'temporary',
    createdAt: now,
    updatedAt: now,
    nodes: diagram.nodes.map((node) => ({ ...node })),
    relationships: diagram.relationships.map((relationship) => ({ ...relationship })),
    layout: {
      nodes: Object.fromEntries(Object.entries(diagram.layout.nodes).map(([id, position]) => [id, { ...position }])),
      relationships: Object.fromEntries(Object.entries(diagram.layout.relationships).map(([id, edge]) => [id, { ...edge }])),
    },
    annotations: (diagram.annotations ?? []).map((annotation) => ({ ...annotation })),
    steps: (diagram.steps ?? []).map((step) => ({ ...step, nodeIds: [...step.nodeIds], relationshipIds: [...step.relationshipIds] })),
  };
}

async function createBlankDiagram(title: string): Promise<{ status: 'completed' | 'error'; message: string }> {
  const cleanTitle = title.trim().slice(0, 120);
  if (!cleanTitle) return { status: 'error', message: 'El diagrama necesita un título.' };
  const id = `session-${cleanTitle.toLocaleLowerCase('es').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'diagram'}-${Date.now()}`;
  const now = new Date().toISOString();
  const created: NotesDiagramState = {
    id,
    title: cleanTitle,
    status: 'session-draft',
    artifactClass: 'temporary',
    description: `Diagrama creado desde el canvas: ${cleanTitle}.`,
    tags: ['canvas'],
    areaId: activeProject.areaId,
    createdAt: now,
    updatedAt: now,
    sources: [],
    nodes: [],
    relationships: [],
    layout: { nodes: {}, relationships: {} },
    annotations: [],
    steps: [],
  };
  diagramCatalog.push(created);
  activeDiagram = created;
  activeDocumentName = undefined;
  await saveSessionDiagrams();
  publishProjectView(await loadProjectView(), undefined, created.id);
  return { status: 'completed', message: `Diagrama «${cleanTitle}» creado desde cero.` };
}

async function addDiagramNode(id: string, input: Pick<DiagramNode, 'name' | 'technology' | 'responsibility' | 'external'>): Promise<{ status: 'completed' | 'error'; message: string }> {
  const index = diagramCatalog.findIndex((diagram) => diagram.id === id && artifactArea(diagram) === activeProject.areaId);
  if (index < 0) return { status: 'error', message: 'Diagrama no encontrado en el área activa.' };
  const current = diagramCatalog[index];
  const target = current.id === notesDiagram.id ? draftFromCanonical(current) : { ...current, nodes: current.nodes.map((node) => ({ ...node })), layout: { ...current.layout, nodes: { ...current.layout.nodes } } };
  const name = input.name.trim().slice(0, 120);
  if (!name) return { status: 'error', message: 'La caja necesita un nombre.' };
  const nodeId = nodeIdForName(name, target.nodes);
  const node = { id: nodeId, name, technology: input.technology.trim().slice(0, 120), responsibility: input.responsibility.trim().slice(0, 240), external: Boolean(input.external) };
  const positions = Object.values(target.layout.nodes);
  const x = positions.length === 0 ? 80 : Math.max(...positions.map((position) => position.x)) + 280;
  const y = positions.length === 0 ? 80 : positions[(target.nodes.length) % positions.length]?.y ?? 80;
  const updated: NotesDiagramState = { ...target, nodes: [...target.nodes, node], layout: { ...target.layout, nodes: { ...target.layout.nodes, [nodeId]: { x, y } } }, updatedAt: new Date().toISOString() };
  if (current.id !== notesDiagram.id) {
    recordArtifactVersion('diagram', current);
    diagramCatalog[index] = updated;
  } else {
    diagramCatalog.push(updated);
  }
  activeDiagram = updated;
  await saveSessionDiagrams();
  publishProjectView(await loadProjectView(), undefined, updated.id);
  return { status: 'completed', message: `Caja «${name}» añadida al diagrama.` };
}

async function createDiagramSteps(id: string): Promise<{ status: 'completed' | 'error'; message: string; steps?: NotesDiagramState['steps'] }> {
  const index = diagramCatalog.findIndex((diagram) => diagram.id === id && artifactArea(diagram) === activeProject.areaId);
  if (index < 0) return { status: 'error', message: 'Diagrama no encontrado en el área activa.' };
  const current = diagramCatalog[index];
  const target = current.id === notesDiagram.id ? draftFromCanonical(current) : { ...current, nodes: current.nodes.map((node) => ({ ...node })), relationships: current.relationships.map((relationship) => ({ ...relationship })) };
  const steps = target.nodes.map((node, position) => {
    const nodeIds = target.nodes.slice(0, position + 1).map((candidate) => candidate.id);
    const visible = new Set(nodeIds);
    return {
      id: `${target.id}-step-${position + 1}`,
      title: `Paso ${position + 1}: ${node.name}`,
      description: `Incorpora ${node.name} al recorrido.`,
      nodeIds,
      relationshipIds: target.relationships.filter((relationship) => visible.has(relationship.from) && visible.has(relationship.to)).map((relationship) => relationship.id),
    };
  });
  const updated = { ...target, steps, updatedAt: new Date().toISOString() };
  if (current.id !== notesDiagram.id) {
    recordArtifactVersion('diagram', current);
    diagramCatalog[index] = updated;
  } else {
    diagramCatalog.push(updated);
  }
  activeDiagram = updated;
  await saveSessionDiagrams();
  publishProjectView(await loadProjectView(), undefined, updated.id);
  return { status: 'completed', message: `Mini demo creada con ${steps.length} pasos.`, steps };
}

async function deleteArtifact(type: ArtifactType, id: string): Promise<{ status: 'completed' | 'error'; message: string }> {
  if (type === 'document') {
    const index = sessionDocuments.findIndex((document) => document.name === id && artifactArea(document) === activeProject.areaId);
    if (index < 0) return { status: 'error', message: 'Documento no encontrado en el área activa.' };
    sessionDocuments.splice(index, 1);
    projectStore?.deleteArtifactVersions(activeProject.projectId, 'document', id);
    if (activeDocumentName === id) activeDocumentName = undefined;
    await saveSessionDocuments();
    publishProjectView(await loadProjectView(), undefined, activeDiagram.id);
    return { status: 'completed', message: `Documento «${id}» eliminado.` };
  }
  if (id === notesDiagram.id) return { status: 'error', message: 'El diagrama base de Notes no se puede eliminar.' };
  const index = diagramCatalog.findIndex((diagram) => diagram.id === id && artifactArea(diagram) === activeProject.areaId);
  if (index < 0) return { status: 'error', message: 'Diagrama no encontrado en el área activa.' };
  const wasActive = activeDiagram.id === id;
  diagramCatalog.splice(index, 1);
  projectStore?.deleteArtifactVersions(activeProject.projectId, 'diagram', id);
  if (wasActive) {
    activeDiagram = diagramCatalog.find((diagram) => artifactArea(diagram) === activeProject.areaId) ?? projectOverviewDiagram(activeProject);
    if (diagramCatalog.every((diagram) => diagram.id !== activeDiagram.id)) diagramCatalog.push(activeDiagram);
  }
  await saveSessionDiagrams();
  publishProjectView(await loadProjectView(), undefined, activeDiagram.id);
  return { status: 'completed', message: `Diagrama «${id}» eliminado.` };
}

async function listProjects(): Promise<ProjectSummary[]> {
  return projectStore?.listProjects() ?? [defaultProject];
}

async function addProjectFromDialog(owner: BrowserWindow): Promise<{ status: 'completed' | 'cancelled' | 'error'; message: string; project?: ProjectSummary }> {
  const result = await dialog.showOpenDialog(owner, { title: 'Añadir proyecto', properties: ['openDirectory'] });
  if (result.canceled || !result.filePaths[0]) return { status: 'cancelled', message: 'Selección cancelada.' };
  const root = await realpath(result.filePaths[0]).catch(() => '');
  if (!root || root === app.getPath('userData') || root.startsWith(`${app.getPath('userData')}${path.sep}`)) {
    return { status: 'error', message: 'La carpeta del proyecto no puede estar dentro del almacén privado de Órbita.' };
  }
  const existing = (projectStore?.listProjects() ?? []).map((summary) => projectStore?.getProject(summary.projectId)).find((project) => project?.rootPath === root);
  if (existing) {
    const switched = await switchProject(existing);
    return switched.status === 'completed' ? { ...switched, project: existing } : switched;
  }
  const name = path.basename(root) || 'Proyecto';
  const slug = name.toLocaleLowerCase('es').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
  const project: StoredProject = {
    workspaceId: 'orbita-local',
    projectId: `project-${createHash('sha256').update(root).digest('hex').slice(0, 12)}`,
    name,
    alias: `@${slug}`,
    areaId: 'architecture',
    rootPath: root,
  };
  const validation = await readNotesProject(root, app.getPath('userData'), project);
  if (validation.status !== 'ready') return { status: 'error', message: `No se puede añadir «${name}»: ${validation.message}` };
  projectStore?.addProject(project);
  const switched = await switchProject(project);
  return switched.status === 'completed' ? { ...switched, project } : switched;
}

function publishProjectView(view: ProjectView, focusDocument?: string, focusDiagram?: string): void {
  const nextView = { ...view, ...(focusDocument ? { focusDocument } : {}), ...(focusDiagram ? { focusDiagram } : {}) };
  for (const window of BrowserWindow.getAllWindows()) window.webContents.send('orbita:project-view', nextView);
}

function resolveDiagramNode(reference: unknown): string {
  if (typeof reference !== 'string' || !reference.trim()) throw new Error('Falta el nodo del diagrama.');
  const normalized = reference.trim().toLocaleLowerCase('es');
  const node = activeDiagram.nodes.find((candidate) => candidate.id === normalized || candidate.name.toLocaleLowerCase('es') === normalized);
  if (!node) throw new Error(`Nodo no encontrado: ${reference}`);
  return node.id;
}

function diagramRevision(diagram: NotesDiagramState): string {
  return createHash('sha256').update(JSON.stringify({ nodes: diagram.nodes, relationships: diagram.relationships, layout: diagram.layout })).digest('hex');
}

function stringArray(value: unknown, label: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string')) throw new Error(`${label} no es válido.`);
  return value;
}
function artifactArea(value: { areaId?: string }): string {
  return value.areaId ?? 'architecture';
}

function artifactClass(value: unknown): 'canonical' | 'temporary' {
  if (value === 'canonical' || value === 'temporary') return value;
  throw new Error('La clase del artefacto debe ser canonical o temporary.');
}

function artifactCatalog(filter: { artifactClass?: unknown; query?: unknown }, sourceDocuments: ProjectDocument[] = []) {
  const requestedClass = filter.artifactClass === undefined ? undefined : artifactClass(filter.artifactClass);
  const query = typeof filter.query === 'string' ? filter.query.trim().toLocaleLowerCase('es') : '';
  const matches = (title: string, description: string, tags: string[]) => !query || `${title} ${description} ${tags.join(' ')}`.toLocaleLowerCase('es').includes(query);
  const documents = [...sourceDocuments, ...sessionDocuments]
    .filter((document) => artifactArea(document) === activeProject.areaId)
    .filter((document) => !requestedClass || artifactClass(document.artifactClass ?? 'temporary') === requestedClass)
    .filter((document) => matches(document.name, document.description ?? '', document.tags ?? []))
    .map((document) => ({
      type: 'document', id: document.name, title: document.name, artifactClass: document.artifactClass ?? 'temporary',
      description: document.description ?? '', tags: document.tags ?? [], areaId: artifactArea(document),
      status: document.status ?? 'current', updatedAt: document.updatedAt ?? '',
    }));
  const diagrams = diagramCatalog
    .filter((diagram) => artifactArea(diagram) === activeProject.areaId)
    .filter((diagram) => !requestedClass || artifactClass(diagram.artifactClass ?? 'temporary') === requestedClass)
    .filter((diagram) => matches(diagram.title, diagram.description ?? '', diagram.tags ?? []))
    .map((diagram) => ({
      type: 'diagram', id: diagram.id, title: diagram.title, artifactClass: diagram.artifactClass ?? 'temporary',
      description: diagram.description ?? '', tags: diagram.tags ?? [], areaId: artifactArea(diagram),
      status: diagram.status, updatedAt: diagram.updatedAt ?? '',
    }));
  return [...documents, ...diagrams];
}

function ompWorkspace(): string {
  // Project transcripts never mix with the former synthetic demo session.
  return path.join(app.getPath('userData'), 'omp-workspace', 'notes-test');
}

function executableCandidates(name: string): string[] {
  return [process.env[`ORBITA_${name.toUpperCase()}_BIN`], `/opt/homebrew/bin/${name}`, `/usr/local/bin/${name}`, name].filter((candidate): candidate is string => Boolean(candidate));
}

function runProcess(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += String(chunk); });
    child.once('error', reject);
    child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(stderr.trim() || `${command} terminó con código ${code ?? 'desconocido'}`)));
  });
}

async function transcribeVoice(audio: unknown): Promise<VoiceTranscriptionResult> {

  if (!(audio instanceof ArrayBuffer) || audio.byteLength === 0 || audio.byteLength > 16 * 1024 * 1024) {
    return { status: 'error', message: 'Audio inválido o demasiado grande.' };
  }
  const ffmpeg = executableCandidates('ffmpeg')[0];
  const whisper = executableCandidates('whisper-cli')[0];
  const model = process.env.ORBITA_WHISPER_MODEL || path.join(app.getPath('home'), '.cache', 'orbita-studio', 'models', 'ggml-tiny.bin');
  const directory = await mkdtemp(path.join(app.getPath('temp'), 'orbita-voice-'));
  const input = path.join(directory, 'input.webm');
  const wav = path.join(directory, 'input.wav');
  const outputBase = path.join(directory, 'transcript');
  try {
    await writeFile(input, Buffer.from(audio));
    await runProcess(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav]);
    await runProcess(whisper, ['--model', model, '--file', wav, '--language', 'es', '--no-prints', '--no-timestamps', '--output-txt', '--output-file', outputBase, '--no-gpu']);
    const text = (await readFile(`${outputBase}.txt`, 'utf8')).trim();
    return text ? { status: 'completed', text } : { status: 'error', message: 'Whisper no detectó voz.' };
  } catch (error) {
    return { status: 'error', message: error instanceof Error ? `Whisper local no disponible: ${error.message}` : 'Whisper local no disponible.' };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function exportArtifact(owner: BrowserWindow, format: string, pngDataUrl?: string): Promise<{ status: 'completed'; path: string } | { status: 'cancelled' } | { status: 'error'; message: string }> {
  if (format !== 'png' && format !== 'html') return { status: 'error', message: 'Formato de exportación no permitido.' };
  const view = await loadProjectView();
  const document = activeDocumentName ? view.documents.find((candidate) => candidate.origin === 'session' && candidate.name === activeDocumentName) : undefined;
  const title = document?.name ?? activeDiagram.title;
  let content: Buffer | string;
  let extension: 'png' | 'html';
  if (format === 'png') {
    if (typeof pngDataUrl !== 'string' || !/^data:image\/png;base64,/u.test(pngDataUrl)) return { status: 'error', message: 'La imagen de exportación no es válida.' };
    content = Buffer.from(pngDataUrl.slice('data:image/png;base64,'.length), 'base64');
    if (content.byteLength > 30 * 1024 * 1024) return { status: 'error', message: 'La imagen de exportación supera el límite.' };
    extension = 'png';
  } else {
    content = document?.format === 'html' ? document.text : createExportHtml(view, activeDiagram, document);
    extension = 'html';
  }
  const result = await dialog.showSaveDialog(owner, {
    title: `Exportar ${title}`,
    defaultPath: path.join(app.getPath('documents'), `${safeFilename(title)}.${extension}`),
    filters: [{ name: extension === 'png' ? 'PNG' : 'HTML', extensions: [extension] }],
  });
  if (result.canceled || !result.filePath) return { status: 'cancelled' };
  await writeFile(result.filePath, content);
  return { status: 'completed', path: result.filePath };
}
async function openLoginUrl(frame: RpcFrame): Promise<void> {
  const rawUrl = typeof frame.launchUrl === 'string' ? frame.launchUrl : frame.url;
  if (typeof rawUrl !== 'string') return;
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) {
      throw new Error('URL OAuth no permitida');
    }
    await shell.openExternal(url.toString());
  } catch (error) {
    const message = error instanceof Error ? error.message : 'No se pudo abrir la URL de login';
    console.error(`OMP login URL rechazada: ${message}`);
  }
}

function beginEdit(baseRevision: unknown): Record<string, unknown> {
  if (pendingEdit) throw new Error('Ya hay una edición abierta.');
  const currentRevision = diagramRevision(activeDiagram);
  if (baseRevision !== undefined && baseRevision !== currentRevision) throw new Error('La revisión base del diagrama ya no es vigente.');
  const id = `edit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  pendingEdit = { id, baseRevision: currentRevision, previous: activeDiagram, state: activeDiagram, steps: [] };
  return { editId: id, baseRevision: currentRevision, kind: 'edit_started' };
}

async function previewEdit(args: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!pendingEdit) throw new Error('No hay una edición abierta.');
  if (args.editId !== pendingEdit.id) throw new Error('Edición desconocida.');
  if (typeof args.stepId !== 'string' || typeof args.seq !== 'number' || !Number.isInteger(args.seq)) throw new Error('Paso inválido.');
  const from = resolveDiagramNode(args.from);
  const to = resolveDiagramNode(args.to);
  const payload = JSON.stringify({ operation: args.operation, from, to });
  const previousReceipt = pendingEdit.steps.find((step) => step.stepId === args.stepId);
  if (previousReceipt) {
    if (previousReceipt.payload !== payload) throw new Error('El stepId ya fue usado con otro payload.');
    return previousReceipt.receipt;
  }
  if (args.seq !== pendingEdit.steps.length + 1) throw new Error('Secuencia de edición inválida.');
  if (args.operation !== 'add_queue') throw new Error('Operación no autorizada.');
  const patched = addQueueBetween(pendingEdit.state, from, to);
  pendingEdit.state = patched.state;
  activeDiagram = patched.state;
  activeDocumentName = undefined;
  const receipt: Record<string, unknown> = {
    editId: pendingEdit.id, stepId: args.stepId, seq: args.seq, baseRevision: pendingEdit.baseRevision,
    kind: 'diagram_step', payload: { operation: args.operation, from, to }, changed: patched.changed,
  };
  pendingEdit.steps.push({ stepId: args.stepId, payload, receipt });
  publishProjectView(await loadProjectView());
  return receipt;
}

async function finishEdit(editId: unknown): Promise<Record<string, unknown>> {
  if (!pendingEdit || editId !== pendingEdit.id) throw new Error('Edición desconocida.');
  if (pendingEdit.steps.length === 0) throw new Error('No se puede confirmar una edición sin pasos.');
  const committed = pendingEdit.state;
  recordArtifactVersion('diagram', pendingEdit.previous);
  diagramHistory.push(pendingEdit.previous);
  activeDiagram = committed;
  pendingEdit = null;
  await persistActiveDiagram();
  publishProjectView(await loadProjectView());
  return { kind: 'edit_finished', editId, revision: diagramRevision(committed), message: 'Edición confirmada.' };
}

async function cancelEdit(): Promise<{ status: 'completed' | 'error'; message: string }> {
  if (!pendingEdit) return { status: 'error', message: 'No hay una edición abierta.' };
  activeDiagram = pendingEdit.previous;
  pendingEdit = null;
  publishProjectView(await loadProjectView());
  return { status: 'completed', message: 'Edición cancelada; el diagrama confirmado no cambió.' };
}

async function connectCodex(interactive: boolean): Promise<ConnectionResult | null> {
  const generation = connectionGeneration;
  await mkdir(ompWorkspace(), { recursive: true });
  if (generation !== connectionGeneration) throw new Error('Conexión cancelada');
  const client = new OmpRpcClient({
    cwd: ompWorkspace(),
    profile: ompProfile,
    agentDir: isAutotest ? path.join(app.getPath('userData'), 'omp-agent') : undefined,
    onOpenUrl: (frame) => { void openLoginUrl(frame); },
    onStatus: (message) => console.log(`OMP: ${message}`),
    onHostTool: async (toolName, argumentsValue) => {
      if (!argumentsValue || typeof argumentsValue !== 'object' || Array.isArray(argumentsValue)) {
        throw new Error('Argumentos de herramienta inválidos.');
      }
      const args = argumentsValue as Record<string, unknown>;
      if (toolName === 'begin_edit') return { content: [{ type: 'text', text: JSON.stringify(beginEdit(args.baseRevision)) }] };
      if (toolName === 'preview_step') return { content: [{ type: 'text', text: JSON.stringify(await previewEdit(args)) }] };
      if (toolName === 'finish_edit') return { content: [{ type: 'text', text: JSON.stringify(await finishEdit(args.editId)) }] };
      if (toolName === 'cancel_edit') {
        if (args.editId !== pendingEdit?.id) throw new Error('Edición desconocida.');
        return { content: [{ type: 'text', text: JSON.stringify(await cancelEdit()) }] };
      }
      if (toolName === 'propose_patch') {
        if (pendingEdit) throw new Error('Hay una edición transaccional abierta.');
        if (args.operation !== 'add_queue') throw new Error('Operación no autorizada.');
        const patched = addQueueBetween(activeDiagram, resolveDiagramNode(args.from), resolveDiagramNode(args.to));
        if (!patched.changed) throw new Error(patched.message);
        recordArtifactVersion('diagram', activeDiagram);
        diagramHistory.push(activeDiagram);
        activeDiagram = patched.state;
        activeDocumentName = undefined;
        await persistActiveDiagram();
        const view = await loadProjectView();
        if (view.status !== 'ready') throw new Error(view.message);
        publishProjectView(view);
        return { content: [{ type: 'text', text: JSON.stringify({ kind: 'diagram_patch', message: patched.message, diagram: activeDiagram }) }] };
      }
      if (toolName === 'list_artifacts') {
        const view = await loadProjectView();
        const items = artifactCatalog({ artifactClass: args.artifactClass, query: args.query }, view.documents.filter((document) => document.origin === 'source'));
        return { content: [{ type: 'text', text: JSON.stringify({ kind: 'artifact_catalog', areaId: activeProject.areaId, projectId: activeProject.projectId, artifacts: items }) }] };
      }
      if (toolName === 'classify_artifact') {
        const targetClass = artifactClass(args.artifactClass);
        if (args.type === 'document' && typeof args.name === 'string') {
          const index = sessionDocuments.findIndex((document) => document.name === args.name && artifactArea(document) === activeProject.areaId);
          if (index < 0) throw new Error('Documento temporal no encontrado en el área activa.');
          recordArtifactVersion('document', sessionDocuments[index]);
          sessionDocuments[index] = {
            ...sessionDocuments[index],
            artifactClass: targetClass,
            description: sessionDocuments[index].description || `Documento ${targetClass === 'canonical' ? 'canónico' : 'temporal'}: ${sessionDocuments[index].name}.`,
            tags: sessionDocuments[index].tags?.length ? sessionDocuments[index].tags : [sessionDocuments[index].kind ?? 'documento', targetClass],
            updatedAt: new Date().toISOString(),
          };
          await saveSessionDocuments();
          const view = await loadProjectView();
          publishProjectView(view, sessionDocuments[index].name);
          return { content: [{ type: 'text', text: JSON.stringify({ kind: 'artifact_classified', type: 'document', name: args.name, artifactClass: targetClass, message: `Documento «${args.name}» clasificado como ${targetClass}.` }) }] };
        }
        if (args.type === 'diagram' && typeof args.id === 'string') {
          const index = diagramCatalog.findIndex((diagram) => diagram.id === args.id && artifactArea(diagram) === activeProject.areaId);
          if (index < 0) throw new Error('Diagrama no encontrado en el área activa.');
          recordArtifactVersion('diagram', diagramCatalog[index]);
          const updated = {
            ...diagramCatalog[index],
            artifactClass: targetClass,
            description: diagramCatalog[index].description || `Diagrama ${targetClass === 'canonical' ? 'canónico' : 'temporal'}: ${diagramCatalog[index].title}.`,
            tags: diagramCatalog[index].tags?.length ? diagramCatalog[index].tags : [targetClass, 'arquitectura'],
            updatedAt: new Date().toISOString(),
          };
          diagramCatalog[index] = updated;
          if (activeDiagram.id === updated.id) activeDiagram = updated;
          await saveSessionDiagrams();
          publishProjectView(await loadProjectView(), undefined, updated.id);
          return { content: [{ type: 'text', text: JSON.stringify({ kind: 'artifact_classified', type: 'diagram', id: args.id, artifactClass: targetClass, message: `Diagrama «${updated.title}» clasificado como ${targetClass}.` }) }] };
        }
        throw new Error('Indica type=document e name, o type=diagram e id.');
      }
      if (toolName === 'create_document') {
        const view = await loadProjectView();
        const requestedName = args.name as string;
        const requestedFormat = args.format === 'html' ? 'html' as const : 'text' as const;
        const baseName = requestedName.replace(/\.html$/iu, '');
        const input: SessionDocumentInput = {
          name: requestedFormat === 'html' ? `${baseName}.html` : requestedName,
          kind: args.kind as SessionDocumentInput['kind'],
          content: args.content as string,
          description: typeof args.description === 'string' ? args.description : undefined,
          tags: stringArray(args.tags, 'tags'),
          areaId: activeProject.areaId,
          sourceDocuments: stringArray(args.sourceDocuments, 'sourceDocuments'),
          relatedNodeIds: stringArray(args.relatedNodeIds, 'relatedNodeIds'),
        };
        const effectiveInput = requestedFormat === 'html' ? {
          ...input,
          description: input.description ?? `Artefacto HTML estático de ${baseName}, con diagramas embebidos del área activa.`,
          tags: [...(input.tags ?? []), 'html'].slice(0, 12),
          content: createExportHtml(view, activeDiagram, {
            name: baseName,
            revision: createHash('sha256').update(String(args.content ?? '')).digest('hex'),
            text: String(args.content ?? ''),
            origin: 'session',
            kind: input.kind,
            sourceRevisions: Object.fromEntries((input.sourceDocuments ?? []).map((name) => [name, view.documents.find((document) => document.name === name)?.revision ?? ''])),
            relatedNodeIds: input.relatedNodeIds,
            artifactClass: 'temporary',
            description: input.description,
            tags: input.tags,
            areaId: activeProject.areaId,
            format: 'text',
          }),
        } : input;
        const previousDocument = sessionDocuments.find((document) => document.name === effectiveInput.name && artifactArea(document) === activeProject.areaId);
        if (previousDocument) recordArtifactVersion('document', previousDocument);
        const result = upsertSessionDocument(
          view.documents.filter((document) => document.origin === 'source'),
          sessionDocuments,
          effectiveInput,
          new Set(activeDiagram.nodes.map((node) => node.id)),
        );
        const storedDocument = {
          ...result.document,
          format: requestedFormat,
          ...(requestedFormat === 'html' ? { sourceArtifactName: baseName } : {}),
        };
        sessionDocuments = result.documents.map((document) => document.name === result.document.name ? storedDocument : document);
        activeDocumentName = storedDocument.name;
        await saveSessionDocuments();
        const nextView = await loadProjectView();
        if (nextView.status !== 'ready') throw new Error(nextView.message);
        publishProjectView(nextView, storedDocument.name);
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              kind: 'document',
              format: requestedFormat,
              action: result.action,
              name: storedDocument.name,
              revision: storedDocument.revision,
              message: requestedFormat === 'html'
                ? `Artefacto HTML guardado y abierto: ${storedDocument.name}.`
                : result.action === 'created' ? 'Documento guardado y abierto en el menú.' : 'Documento actualizado y abierto en el menú.',
            }),
          }],
        };
      }
      if (toolName === 'open_diagram') {
        if (typeof args.id !== 'string') throw new Error('ID de diagrama inválido.');
        const result = await selectDiagram(args.id);
        if (result.status === 'error') throw new Error(result.message);
        return { content: [{ type: 'text', text: JSON.stringify({ kind: 'diagram', action: 'opened', id: args.id, message: result.message }) }] };
      }
      if (toolName === 'create_diagram') {
        const input: NewDiagramInput = {
          title: args.title as string,
          description: typeof args.description === 'string' ? args.description : undefined,
          tags: stringArray(args.tags, 'tags'),
          nodes: args.nodes as NewDiagramInput['nodes'],
          relationships: args.relationships as NewDiagramInput['relationships'],
        };
        const existing = typeof input.title === 'string'
          ? diagramCatalog.find((diagram) => diagram.title.trim().toLocaleLowerCase('es') === input.title.trim().toLocaleLowerCase('es') || sameDiagramStructure(diagram, input))
          : undefined;
        if (existing) {
          const result = await selectDiagram(existing.id);
          if (result.status === 'error') throw new Error(result.message);
          return { content: [{ type: 'text', text: JSON.stringify({ kind: 'diagram', action: 'opened', id: existing.id, title: existing.title, message: 'Ya existía; se abrió el diagrama guardado en vez de crear un duplicado.' }) }] };
        }
        const created = { ...createSessionDiagram(input), areaId: activeProject.areaId };
        diagramHistory.push(activeDiagram);
        activeDiagram = created;
        activeDocumentName = undefined;
        if (diagramCatalog.every((diagram) => diagram.id !== created.id)) diagramCatalog.push(created);
        await saveSessionDiagrams();
        const nextView = await loadProjectView();
        if (nextView.status !== 'ready') throw new Error(nextView.message);
        publishProjectView(nextView, undefined, created.id);
        return {
          content: [{ type: 'text', text: JSON.stringify({ kind: 'diagram', action: 'created', id: created.id, title: created.title, message: 'Diagrama pintado en el canvas.' }) }],
        };
      }
      if (toolName === 'open_document') {
        if (typeof args.name !== 'string') throw new Error('Nombre de documento inválido.');
        const result = await selectDocument(args.name);
        if (result.status === 'error') throw new Error(result.message);
        return { content: [{ type: 'text', text: JSON.stringify({ kind: 'document', name: args.name, message: result.message }) }] };
      }
      if (toolName !== 'get_current_view' || Object.keys(args).length > 0) throw new Error('Herramienta no registrada');
      const epoch = connectionGeneration;
      const view = await loadProjectView();
      if (epoch !== connectionGeneration || ompClient !== client) throw new Error('Contexto cerrado');
      if (view.status !== 'ready') throw new Error(view.message);
      publishProjectView(view);
      return { content: [{ type: 'text', text: JSON.stringify(view) }] };
    },
  });
  ompClient = client;

  try {
    await client.start();
    const result = await recoverCodexSession(client, interactive);
    if (!result) {
      await client.close();
      if (ompClient === client) ompClient = null;
      return null;
    }
    if (ompClient !== client || generation !== connectionGeneration) throw new Error('Conexión cancelada');
    textCommands = new TextCommands(client);
    connectionResult = result;
    return result;
  } catch (error) {
    await client.close();
    if (ompClient === client) ompClient = null;
    throw new Error('No se pudo conectar Codex. Reintenta la conexión.');
  }
}

function ensureConnection(interactive: boolean): Promise<ConnectionResult | null> {
  if (connectionResult) return Promise.resolve(connectionResult);
  if (!connectionAttempt) {
    connectionAttempt = connectCodex(interactive).finally(() => { connectionAttempt = null; });
  }
  return connectionAttempt;
}

async function undoDiagram(): Promise<{ status: 'completed' | 'error'; message: string }> {
  const previous = diagramHistory.pop();
  if (!previous) return { status: 'error', message: 'No hay un cambio de diagrama que deshacer.' };
  activeDiagram = previous;
  await persistActiveDiagram();
  publishProjectView(await loadProjectView());
  return { status: 'completed', message: 'Cambio del diagrama deshecho.' };
}

async function selectDiagram(id: string): Promise<{ status: 'completed' | 'error'; message: string }> {
  const selected = diagramCatalog.find((diagram) => diagram.id === id && (diagram.areaId ?? 'architecture') === activeProject.areaId);
  if (!selected) return { status: 'error', message: 'Diagrama no encontrado en el área activa.' };
  activeDiagram = selected;
  activeDocumentName = undefined;
  publishProjectView(await loadProjectView(), undefined, selected.id);
  return { status: 'completed', message: `Diagrama «${selected.title}» abierto.` };
}

async function selectDocument(name: string): Promise<{ status: 'completed' | 'error'; message: string }> {
  const view = await loadProjectView();
  const document = view.documents.find((candidate) => candidate.origin === 'session' && candidate.name === name);
  if (!document) return { status: 'error', message: 'Documento de sesión no encontrado.' };
  activeDocumentName = document.name;
  publishProjectView(view, document.name);
  return { status: 'completed', message: `Documento «${document.name}» abierto.` };
}

async function disconnectCodex(): Promise<void> {
  ++connectionGeneration;
  const client = ompClient;
  ompClient = null;
  textCommands = null;
  connectionResult = null;
  if (client) await client.close();
}

async function createWindow(): Promise<BrowserWindow> {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#f5f7fb',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  const uiUrl = process.env.ORBITA_UI_URL;
  if (uiUrl) await window.loadURL(uiUrl);
  else await window.loadFile(path.join(__dirname, '../../dist-ui/index.html'));
  window.once('ready-to-show', () => window.show());

  if (isAutotest) {
    window.webContents.once('did-finish-load', async () => {
      try {
        await new Promise((resolve) => setTimeout(resolve, 100));
        const shellReady = await window.webContents.executeJavaScript(
          "document.querySelector('[data-testid=app-shell]')?.getAttribute('data-ready')",
        );
        if (shellReady !== 'true') throw new Error('application shell did not report ready');
        console.log('E2E_PASS window-shell-ready');
        app.quit();
      } catch (error) {
        console.error('E2E_FAIL', error);
        app.exit(1);
      }
    });
  }

  return window;
}

app.whenReady().then(() => {
  projectStore = openProjectStore(path.join(app.getPath('userData'), 'orbita.sqlite'), defaultProject.rootPath);
  ipcMain.handle('orbita:get-projects', () => listProjects());
  ipcMain.handle('orbita:select-project', async (event, id: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame || typeof id !== 'string') throw new Error('Proyecto no autorizado.');
    const project = projectStore?.getProject(id);
    return project ? switchProject(project) : { status: 'error', message: 'Proyecto no encontrado.' };
  });
  ipcMain.handle('orbita:select-area', async (event, areaId: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame || typeof areaId !== 'string') throw new Error('Área no autorizada.');
    return selectArea(areaId);
  });
  ipcMain.handle('orbita:toggle-artifact-favorite', async (event, type: unknown, id: unknown, favorite: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame || (type !== 'document' && type !== 'diagram') || typeof id !== 'string' || typeof favorite !== 'boolean') throw new Error('Favorito no autorizado.');
    return toggleArtifactFavorite(type, id, favorite);
  });
  ipcMain.handle('orbita:update-artifact-metadata', async (event, type: unknown, id: unknown, metadata: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame || (type !== 'document' && type !== 'diagram') || typeof id !== 'string' || typeof metadata !== 'object' || metadata === null) throw new Error('Metadatos no autorizados.');
    const input = metadata as { description?: unknown; tags?: unknown; artifactClass?: unknown };
    if (typeof input.description !== 'string' || !Array.isArray(input.tags) || input.tags.some((tag) => typeof tag !== 'string') || (input.artifactClass !== 'canonical' && input.artifactClass !== 'temporary')) throw new Error('Metadatos no válidos.');
    return updateArtifactMetadata(type, id, { description: input.description, tags: input.tags, artifactClass: input.artifactClass });
  });
  ipcMain.handle('orbita:get-artifact-versions', async (event, type: unknown, id: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame || (type !== 'document' && type !== 'diagram') || typeof id !== 'string') throw new Error('Versiones no autorizadas.');
    return getArtifactVersions(type, id);
  });
  ipcMain.handle('orbita:restore-artifact-version', async (event, type: unknown, id: unknown, versionId: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame || (type !== 'document' && type !== 'diagram') || typeof id !== 'string' || typeof versionId !== 'string') throw new Error('Restauración no autorizada.');
    return restoreArtifactVersion(type, id, versionId);
  });
  ipcMain.handle('orbita:update-diagram-annotations', async (event, id: unknown, annotations: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame || typeof id !== 'string' || !Array.isArray(annotations) || annotations.some((annotation) => typeof annotation !== 'object' || annotation === null)) throw new Error('Notas no autorizadas.');
    const input = annotations as Array<{ id?: unknown; text?: unknown; x?: unknown; y?: unknown }>;
    if (input.some((annotation) => typeof annotation.id !== 'string' || typeof annotation.text !== 'string' || typeof annotation.x !== 'number' || typeof annotation.y !== 'number')) throw new Error('Notas no válidas.');
    return updateDiagramAnnotations(id, input as DiagramAnnotation[]);
  });
  ipcMain.handle('orbita:add-diagram-node', async (event, id: unknown, node: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame || typeof id !== 'string' || typeof node !== 'object' || node === null) throw new Error('Caja no autorizada.');
    const input = node as { name?: unknown; technology?: unknown; responsibility?: unknown; external?: unknown };
    if (typeof input.name !== 'string' || typeof input.technology !== 'string' || typeof input.responsibility !== 'string' || typeof input.external !== 'boolean') throw new Error('Caja no válida.');
    return addDiagramNode(id, { name: input.name, technology: input.technology, responsibility: input.responsibility, external: input.external });
  });
  ipcMain.handle('orbita:create-blank-diagram', async (event, title: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame || typeof title !== 'string') throw new Error('Diagrama no autorizado.');
    return createBlankDiagram(title);
  });
  ipcMain.handle('orbita:create-diagram-steps', async (event, id: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame || typeof id !== 'string') throw new Error('Pasos no autorizados.');
    return createDiagramSteps(id);
  });
  ipcMain.handle('orbita:delete-artifact', async (event, type: unknown, id: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame || (type !== 'document' && type !== 'diagram') || typeof id !== 'string') throw new Error('Borrado no autorizado.');
    return deleteArtifact(type, id);
  });
  ipcMain.handle('orbita:add-project', async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame) throw new Error('Origen no autorizado');
    return addProjectFromDialog(owner);
  });
  ipcMain.handle('orbita:get-project-view', (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame) throw new Error('Origen no autorizado');
    return loadProjectView();
  });
  ipcMain.handle('orbita:connect-codex', async () => {
    const result = await ensureConnection(true);
    if (!result) throw new Error('Conecta Codex para autorizar la sesión.');
    return result;
  });
  ipcMain.handle('orbita:restore-session', () => ensureConnection(false));
  ipcMain.handle('orbita:cancel-connect', () => disconnectCodex());
  ipcMain.handle('orbita:send-command', (event, text: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame) {
      return { status: 'error', message: 'Origen no autorizado.' };
    }
    return textCommands?.send(text) ?? { status: 'error', message: 'Conecta Codex antes de enviar una orden.' };
  });
  ipcMain.handle('orbita:cancel-command', (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame) throw new Error('Origen no autorizado');
    return textCommands?.cancel();
  });
  ipcMain.handle('orbita:undo-diagram', (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame) throw new Error('Origen no autorizado');
    return undoDiagram();
  });
  ipcMain.handle('orbita:select-diagram', (event, id: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame) throw new Error('Origen no autorizado');
    if (typeof id !== 'string') throw new Error('ID de diagrama inválido');
    return selectDiagram(id);
  });
  ipcMain.handle('orbita:select-document', (event, name: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame) throw new Error('Origen no autorizado');
    if (typeof name !== 'string') throw new Error('Nombre de documento inválido');
    return selectDocument(name);
  });
  ipcMain.handle('orbita:cancel-edit', (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame) throw new Error('Origen no autorizado');
    return cancelEdit();
  });
  ipcMain.handle('orbita:transcribe-voice', (event, audio: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame) throw new Error('Origen no autorizado');
    return transcribeVoice(audio);
  });
  ipcMain.handle('orbita:export-artifact', (event, format: unknown, pngDataUrl: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame) throw new Error('Origen no autorizado');
    return exportArtifact(owner, typeof format === 'string' ? format : '', typeof pngDataUrl === 'string' ? pngDataUrl : undefined);
  });
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

let quitting = false;
app.on('will-quit', () => {
  projectStore?.close();
  projectStore = null;
});
app.on('before-quit', (event) => {
  if (quitting) return;
  event.preventDefault();
  quitting = true;
  void disconnectCodex().finally(() => app.quit());
});

app.on('window-all-closed', () => {
  void disconnectCodex();
  if (process.platform !== 'darwin') app.quit();
});
