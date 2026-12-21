import { DatabaseSync } from 'node:sqlite';
import type { NotesDiagramState } from '../projects/notes-diagram';
import type { ArtifactType, ArtifactVersion, ProjectArea, ProjectDocument, ProjectSummary } from '../projects/types';

const workspaceId = 'orbita-local';

export interface StoredProject extends ProjectSummary {
  rootPath: string;
}

export interface ProjectStore {
  listProjects(): ProjectSummary[];
  listAreas(projectId: string): ProjectArea[];
  getProject(projectId: string): StoredProject | null;
  addProject(project: StoredProject): void;
  loadDocuments(projectId: string): ProjectDocument[];
  replaceDocuments(projectId: string, documents: ProjectDocument[]): void;
  loadDiagrams(projectId: string): NotesDiagramState[];
  replaceDiagrams(projectId: string, diagrams: NotesDiagramState[]): void;
  recordArtifactVersion(projectId: string, version: ArtifactVersion): void;
  loadArtifactVersions(projectId: string, areaId: string, type: ArtifactType, artifactId: string): ArtifactVersion[];
  deleteArtifactVersions(projectId: string, type: ArtifactType, artifactId: string): void;
  close(): void;
}

function parseJson<T>(value: string, fallback: T): T {
  try { return JSON.parse(value) as T; } catch { return fallback; }
}

export function openProjectStore(file: string, notesRoot = 'projects/notes'): ProjectStore {
  const database = new DatabaseSync(file);
  database.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS projects (
      workspace_id TEXT NOT NULL, project_id TEXT NOT NULL, name TEXT NOT NULL, alias TEXT NOT NULL,
      source_root TEXT NOT NULL, access TEXT NOT NULL CHECK (access = 'read-only'),
      PRIMARY KEY (workspace_id, project_id), UNIQUE (workspace_id, alias)
    );
    CREATE TABLE IF NOT EXISTS areas (
      workspace_id TEXT NOT NULL, project_id TEXT NOT NULL, area_id TEXT NOT NULL, title TEXT NOT NULL,
      PRIMARY KEY (workspace_id, project_id, area_id),
      FOREIGN KEY (workspace_id, project_id) REFERENCES projects(workspace_id, project_id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS session_documents (
      workspace_id TEXT NOT NULL, project_id TEXT NOT NULL, name TEXT NOT NULL, revision TEXT NOT NULL,
      text TEXT NOT NULL, origin TEXT NOT NULL CHECK (origin = 'session'), kind TEXT, status TEXT,
      source_revisions_json TEXT NOT NULL, related_node_ids_json TEXT NOT NULL,
      PRIMARY KEY (workspace_id, project_id, name),
      FOREIGN KEY (workspace_id, project_id) REFERENCES projects(workspace_id, project_id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS session_diagrams (
      workspace_id TEXT NOT NULL, project_id TEXT NOT NULL, diagram_id TEXT NOT NULL, title TEXT NOT NULL,
      status TEXT NOT NULL, sources_json TEXT NOT NULL, nodes_json TEXT NOT NULL,
      relationships_json TEXT NOT NULL, layout_json TEXT NOT NULL,
      PRIMARY KEY (workspace_id, project_id, diagram_id),
      FOREIGN KEY (workspace_id, project_id) REFERENCES projects(workspace_id, project_id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS artifact_versions (
      workspace_id TEXT NOT NULL, project_id TEXT NOT NULL, version_id TEXT NOT NULL,
      artifact_type TEXT NOT NULL CHECK (artifact_type IN ('document', 'diagram')), artifact_id TEXT NOT NULL,
      area_id TEXT NOT NULL, revision TEXT NOT NULL, created_at TEXT NOT NULL, snapshot_json TEXT NOT NULL,
      PRIMARY KEY (workspace_id, project_id, version_id),
      FOREIGN KEY (workspace_id, project_id) REFERENCES projects(workspace_id, project_id) ON DELETE CASCADE
    );
  `);
  const addColumn = (table: string, definition: string) => {
    try { database.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`); } catch { /* already migrated */ }
  };
  addColumn('session_documents', "artifact_class TEXT NOT NULL DEFAULT 'temporary'");
  addColumn('session_documents', "description TEXT NOT NULL DEFAULT ''");
  addColumn('session_documents', "tags_json TEXT NOT NULL DEFAULT '[]'");
  addColumn('session_documents', "area_id TEXT NOT NULL DEFAULT 'architecture'");
  addColumn('session_documents', "created_at TEXT NOT NULL DEFAULT ''");
  addColumn('session_documents', "updated_at TEXT NOT NULL DEFAULT ''");
  addColumn('session_documents', "format TEXT NOT NULL DEFAULT 'text'");
  addColumn('session_documents', "source_artifact_name TEXT");
  addColumn('session_documents', "favorite INTEGER NOT NULL DEFAULT 0");
  addColumn('session_diagrams', "artifact_class TEXT NOT NULL DEFAULT 'temporary'");
  addColumn('session_diagrams', "description TEXT NOT NULL DEFAULT ''");
  addColumn('session_diagrams', "tags_json TEXT NOT NULL DEFAULT '[]'");
  addColumn('session_diagrams', "area_id TEXT NOT NULL DEFAULT 'architecture'");
  addColumn('session_diagrams', "created_at TEXT NOT NULL DEFAULT ''");
  addColumn('session_diagrams', "updated_at TEXT NOT NULL DEFAULT ''");
  addColumn('session_diagrams', "favorite INTEGER NOT NULL DEFAULT 0");
  addColumn('session_diagrams', "annotations_json TEXT NOT NULL DEFAULT '[]'");
  database.prepare(`INSERT INTO projects (workspace_id, project_id, name, alias, source_root, access)
    VALUES (?, ?, ?, ?, ?, 'read-only') ON CONFLICT (workspace_id, project_id) DO UPDATE SET
    name = excluded.name, alias = excluded.alias, source_root = excluded.source_root`)
    .run(workspaceId, 'notes-test', 'Notes', '@notes', notesRoot);
  const seedAreas = (projectId: string) => {
    const insertArea = database.prepare(`INSERT INTO areas (workspace_id, project_id, area_id, title)
      VALUES (?, ?, ?, ?) ON CONFLICT (workspace_id, project_id, area_id) DO NOTHING`);
    for (const area of [['architecture', 'Arquitectura'], ['strategy', 'Estrategia'], ['presentations', 'Presentaciones']]) {
      insertArea.run(workspaceId, projectId, area[0], area[1]);
    }
  };
  seedAreas('notes-test');
  database.prepare(`INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)
    ON CONFLICT (version) DO NOTHING`).run(1, new Date().toISOString());

  const ensureProject = (project: StoredProject) => {
    database.prepare(`INSERT INTO projects (workspace_id, project_id, name, alias, source_root, access)
      VALUES (?, ?, ?, ?, ?, 'read-only') ON CONFLICT (workspace_id, project_id) DO UPDATE SET
      name = excluded.name, alias = excluded.alias, source_root = excluded.source_root`).run(
      project.workspaceId, project.projectId, project.name, project.alias, project.rootPath,
    );
    seedAreas(project.projectId);
  };

  return {
    listProjects: () => database.prepare(`SELECT workspace_id, project_id, name, alias,
      (SELECT area_id FROM areas a WHERE a.workspace_id = p.workspace_id AND a.project_id = p.project_id ORDER BY area_id LIMIT 1) AS area_id
      FROM projects p WHERE workspace_id = ? ORDER BY name`).all(workspaceId).map((row) => ({
      workspaceId: String(row.workspace_id), projectId: String(row.project_id), name: String(row.name), alias: String(row.alias), areaId: String(row.area_id ?? 'architecture'),
    })),
    listAreas: (projectId) => database.prepare(`SELECT area_id, title FROM areas
      WHERE workspace_id = ? AND project_id = ? ORDER BY CASE area_id WHEN 'architecture' THEN 0 WHEN 'strategy' THEN 1 WHEN 'presentations' THEN 2 ELSE 3 END, title`).all(workspaceId, projectId).map((row) => ({
      areaId: String(row.area_id), title: String(row.title), status: String(row.area_id) === 'architecture' ? 'available' as const : 'empty' as const,
    })),
    getProject: (id) => {
      const row = database.prepare(`SELECT p.workspace_id, p.project_id, p.name, p.alias, p.source_root,
        (SELECT area_id FROM areas a WHERE a.workspace_id = p.workspace_id AND a.project_id = p.project_id ORDER BY area_id LIMIT 1) AS area_id
        FROM projects p WHERE p.workspace_id = ? AND p.project_id = ?`).get(workspaceId, id);
      return row ? { workspaceId: String(row.workspace_id), projectId: String(row.project_id), name: String(row.name), alias: String(row.alias), rootPath: String(row.source_root), areaId: String(row.area_id ?? 'architecture') } : null;
    },
    addProject: (project) => ensureProject(project),
    loadDocuments: (projectId) => database.prepare(`SELECT name, revision, text, origin, kind, status, source_revisions_json, related_node_ids_json,
      artifact_class, description, tags_json, area_id, created_at, updated_at, format, source_artifact_name, favorite
      FROM session_documents WHERE workspace_id = ? AND project_id = ? ORDER BY name`).all(workspaceId, projectId).map((row) => ({
      name: String(row.name), revision: String(row.revision), text: String(row.text), origin: 'session' as const,
      ...(typeof row.kind === 'string' ? { kind: row.kind as ProjectDocument['kind'] } : {}),
      ...(typeof row.status === 'string' ? { status: row.status as ProjectDocument['status'] } : {}),
      sourceRevisions: parseJson<Record<string, string>>(String(row.source_revisions_json), {}),
      relatedNodeIds: parseJson<string[]>(String(row.related_node_ids_json), []),
      artifactClass: String(row.artifact_class) === 'canonical' ? 'canonical' : 'temporary',
      description: String(row.description ?? ''),
      tags: parseJson<string[]>(String(row.tags_json ?? '[]'), []),
      areaId: String(row.area_id ?? 'architecture'),
      createdAt: String(row.created_at ?? ''),
      updatedAt: String(row.updated_at ?? ''),
      format: String(row.format) === 'html' ? 'html' : 'text',
      favorite: Number(row.favorite) === 1,
      ...(typeof row.source_artifact_name === 'string' && row.source_artifact_name ? { sourceArtifactName: row.source_artifact_name } : {}),
    })),
    replaceDocuments: (projectId, documents) => {
      database.exec('BEGIN IMMEDIATE');
      try {
        database.prepare('DELETE FROM session_documents WHERE workspace_id = ? AND project_id = ?').run(workspaceId, projectId);
        const insert = database.prepare(`INSERT INTO session_documents
          (workspace_id, project_id, name, revision, text, origin, kind, status, source_revisions_json, related_node_ids_json,
           artifact_class, description, tags_json, area_id, created_at, updated_at, format, source_artifact_name, favorite)
          VALUES (?, ?, ?, ?, ?, 'session', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        for (const document of documents) insert.run(workspaceId, projectId, document.name, document.revision, document.text,
          document.kind ?? null, document.status ?? null, JSON.stringify(document.sourceRevisions ?? {}), JSON.stringify(document.relatedNodeIds ?? []),
          document.artifactClass ?? 'temporary', document.description ?? '', JSON.stringify(document.tags ?? []), document.areaId ?? 'architecture',
          document.createdAt ?? '', document.updatedAt ?? '', document.format ?? 'text', document.sourceArtifactName ?? null, document.favorite ? 1 : 0);
        database.exec('COMMIT');
      } catch (error) { database.exec('ROLLBACK'); throw error; }
    },
    loadDiagrams: (projectId) => database.prepare(`SELECT diagram_id, title, status, sources_json, nodes_json, relationships_json, layout_json,
      artifact_class, description, tags_json, area_id, created_at, updated_at, favorite, annotations_json
      FROM session_diagrams WHERE workspace_id = ? AND project_id = ? ORDER BY title`).all(workspaceId, projectId).map((row) => ({
      id: String(row.diagram_id), title: String(row.title), status: String(row.status) as NotesDiagramState['status'],
      sources: parseJson<string[]>(String(row.sources_json), []), nodes: parseJson<NotesDiagramState['nodes']>(String(row.nodes_json), []),
      relationships: parseJson<NotesDiagramState['relationships']>(String(row.relationships_json), []), layout: parseJson<NotesDiagramState['layout']>(String(row.layout_json), { nodes: {}, relationships: {} }),
      artifactClass: String(row.artifact_class) === 'canonical' ? 'canonical' : 'temporary',
      description: String(row.description ?? ''), tags: parseJson<string[]>(String(row.tags_json ?? '[]'), []),
      areaId: String(row.area_id ?? 'architecture'), createdAt: String(row.created_at ?? ''), updatedAt: String(row.updated_at ?? ''),
      favorite: Number(row.favorite) === 1,
      annotations: parseJson<NotesDiagramState['annotations']>(String(row.annotations_json ?? '[]'), []),
    })),
    replaceDiagrams: (projectId, diagrams) => {
      database.exec('BEGIN IMMEDIATE');
      try {
        database.prepare('DELETE FROM session_diagrams WHERE workspace_id = ? AND project_id = ?').run(workspaceId, projectId);
        const insert = database.prepare(`INSERT INTO session_diagrams
          (workspace_id, project_id, diagram_id, title, status, sources_json, nodes_json, relationships_json, layout_json,
           artifact_class, description, tags_json, area_id, created_at, updated_at, favorite, annotations_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        for (const diagram of diagrams) insert.run(workspaceId, projectId, diagram.id, diagram.title, diagram.status,
          JSON.stringify(diagram.sources), JSON.stringify(diagram.nodes), JSON.stringify(diagram.relationships), JSON.stringify(diagram.layout),
          diagram.artifactClass ?? 'temporary', diagram.description ?? '', JSON.stringify(diagram.tags ?? []), diagram.areaId ?? 'architecture',
          diagram.createdAt ?? '', diagram.updatedAt ?? '', diagram.favorite ? 1 : 0, JSON.stringify(diagram.annotations ?? []));
        database.exec('COMMIT');
      } catch (error) { database.exec('ROLLBACK'); throw error; }
    },
    recordArtifactVersion: (projectId, version) => {
      database.prepare(`INSERT OR IGNORE INTO artifact_versions
        (workspace_id, project_id, version_id, artifact_type, artifact_id, area_id, revision, created_at, snapshot_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
        workspaceId, projectId, version.versionId, version.artifactType, version.artifactId, version.areaId,
        version.revision, version.createdAt, JSON.stringify(version.snapshot),
      );
      database.prepare(`DELETE FROM artifact_versions
        WHERE workspace_id = ? AND project_id = ? AND artifact_type = ? AND artifact_id = ?
        AND version_id NOT IN (
          SELECT version_id FROM artifact_versions
          WHERE workspace_id = ? AND project_id = ? AND artifact_type = ? AND artifact_id = ?
          ORDER BY created_at DESC LIMIT 20
        )`).run(workspaceId, projectId, version.artifactType, version.artifactId,
          workspaceId, projectId, version.artifactType, version.artifactId);
    },
    loadArtifactVersions: (projectId, areaId, type, artifactId) => database.prepare(`SELECT version_id, artifact_type, artifact_id, area_id, revision, created_at, snapshot_json
      FROM artifact_versions WHERE workspace_id = ? AND project_id = ? AND area_id = ? AND artifact_type = ? AND artifact_id = ?
      ORDER BY created_at DESC`).all(workspaceId, projectId, areaId, type, artifactId).map((row) => ({
      versionId: String(row.version_id), artifactType: String(row.artifact_type) as ArtifactType, artifactId: String(row.artifact_id),
      areaId: String(row.area_id), revision: String(row.revision), createdAt: String(row.created_at),
      snapshot: parseJson<ProjectDocument | NotesDiagramState>(String(row.snapshot_json), {} as ProjectDocument),
    })),
    deleteArtifactVersions: (projectId, type, artifactId) => {
      database.prepare('DELETE FROM artifact_versions WHERE workspace_id = ? AND project_id = ? AND artifact_type = ? AND artifact_id = ?')
        .run(workspaceId, projectId, type, artifactId);
    },
    close: () => database.close(),
  };
}
