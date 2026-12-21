import { constants } from 'fs';
import { lstat, open, realpath } from 'fs/promises';
import path from 'path';
import { createHash } from 'crypto';
import { Buffer } from 'buffer';
import type { ProjectDocument, ProjectView } from './types';

// Explicit user-selected source; neither the model nor renderer supplies paths.
const documents = ['README.md', 'ROADMAP.md', 'pyproject.toml'] as const;
const maxDocumentBytes = 16 * 1024;

export async function readNotesProject(
  root: string,
  privateRoot: string,
  metadata: Pick<ProjectView, 'projectId' | 'name' | 'areaId'> = { projectId: 'notes-test', name: 'Notes', areaId: 'architecture' },
): Promise<ProjectView> {
  const view: ProjectView = {
    workspaceId: 'orbita-local', ...metadata,
    access: 'read-only', status: 'unavailable',
    message: `Fuente no disponible. Comprueba la carpeta autorizada del proyecto ${metadata.name} y sus documentos.`,
    documents: [],
  };
  try {
    const rootStat = await lstat(root);
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) return view;
    const [source, storage] = await Promise.all([realpath(root), realpath(privateRoot)]);
    if (source === storage || source.startsWith(`${storage}${path.sep}`) || storage.startsWith(`${source}${path.sep}`)) return view;
    const loaded: ProjectDocument[] = [];
    for (const name of documents) {
      let handle;
      try {
        handle = await open(path.join(source, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      } catch {
        continue;
      }
      try {
        const before = await handle.stat();
        if (!before.isFile() || before.size > maxDocumentBytes) return view;
        const buffer = Buffer.alloc(before.size + 1);
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
        const after = await handle.stat();
        if (bytesRead !== before.size || before.mtimeMs !== after.mtimeMs || before.size !== after.size) return view;
        const text = buffer.subarray(0, bytesRead).toString('utf8').replaceAll(source, '<proyecto>');
        loaded.push({
          name, text, revision: createHash('sha256').update(text).digest('hex'), origin: 'source', status: 'current',
          artifactClass: 'canonical', description: `Fuente autorizada del proyecto: ${name}.`, tags: ['fuente', name.toLocaleLowerCase('es')],
          areaId: 'architecture',
        });
      } finally {
        await handle.close();
      }
    }
    if (loaded.length === 0) return view;
    // Never return a partial set or keep cached extracts after a source disappears.
    if (await realpath(root) !== source) return view;
    return { ...view, status: 'ready', message: 'Documentos autorizados · solo lectura', documents: loaded };
  } catch {
    return view;
  }
}
