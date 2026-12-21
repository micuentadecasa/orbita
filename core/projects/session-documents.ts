import { createHash } from 'node:crypto';
import type { ProjectDocument } from './types';

export type SessionDocumentKind = 'code' | 'app' | 'strategy';

export interface SessionDocumentInput {
  name: string;
  kind: SessionDocumentKind;
  content: string;
  description?: string;
  tags?: string[];
  areaId?: string;
  sourceDocuments?: string[];
  relatedNodeIds?: string[];
}

const maxNameLength = 100;
const maxContentLength = 64 * 1024;

function cleanName(value: string): string {
  const name = value.trim();
  if (!name || name.length > maxNameLength || /[\u0000-\u001f\\/]/u.test(name)) throw new Error('El nombre del documento no es válido.');
  return name;
}

export function mergeSessionDocuments(sourceDocuments: ProjectDocument[], sessionDocuments: ProjectDocument[]): ProjectDocument[] {
  const sourceRevisions = new Map(sourceDocuments.map((document) => [document.name, document.revision]));
  return sessionDocuments.map((document) => {
    const references = document.sourceRevisions ?? {};
    const current = Object.entries(references).every(([name, revision]) => sourceRevisions.get(name) === revision);
    return { ...document, status: current ? 'current' : 'stale' };
  });
}

export function upsertSessionDocument(
  sourceDocuments: ProjectDocument[],
  existing: ProjectDocument[],
  input: SessionDocumentInput,
  knownNodeIds: Set<string>,
): { documents: ProjectDocument[]; document: ProjectDocument; action: 'created' | 'updated' } {
  const name = cleanName(input.name);
  if (!['code', 'app', 'strategy'].includes(input.kind)) throw new Error('La categoría del documento no es válida.');
  if (typeof input.content !== 'string' || !input.content.trim() || input.content.length > maxContentLength) {
    throw new Error('El contenido del documento está vacío o supera el límite.');
  }
  const sourceNames = input.sourceDocuments ?? [];
  if (!Array.isArray(sourceNames) || sourceNames.some((sourceName) => !sourceDocuments.some((document) => document.name === sourceName))) {
    throw new Error('El documento referencia una fuente no autorizada.');
  }
  const relatedNodeIds = input.relatedNodeIds ?? [];
  if (!Array.isArray(relatedNodeIds) || relatedNodeIds.some((nodeId) => !knownNodeIds.has(nodeId))) {
    throw new Error('El documento referencia un nodo inexistente.');
  }
  if (sourceDocuments.some((document) => document.name === name)) throw new Error('No se puede reemplazar un documento original.');
  const sourceRevisions = Object.fromEntries(sourceNames.map((sourceName) => [sourceName, sourceDocuments.find((document) => document.name === sourceName)!.revision]));
  const now = new Date().toISOString();
  const document: ProjectDocument = {
    name, origin: 'session', kind: input.kind, text: input.content, revision: createHash('sha256').update(input.content).digest('hex'),
    sourceRevisions, relatedNodeIds, status: 'current', artifactClass: 'temporary',
    description: input.description?.trim() || `Documento temporal de ${input.kind}: ${name}.`,
    tags: Array.isArray(input.tags) ? input.tags.filter((tag): tag is string => typeof tag === 'string').map((tag) => tag.trim()).filter(Boolean).slice(0, 12) : [input.kind, 'temporal'],
    areaId: input.areaId ?? 'architecture', createdAt: now, updatedAt: now,
  };
  const index = existing.findIndex((candidate) => candidate.name === name);
  if (index < 0) return { documents: [...existing, document], document, action: 'created' };
  const documents = [...existing];
  documents[index] = document;
  return { documents, document, action: 'updated' };
}
