import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

import type { ExportFormat, OrbitaBridge } from '../../core/bridge';
import type { ArtifactType, ArtifactVersion, ProjectSummary, ProjectView } from '../../core/projects/types';
import { NotesDiagram } from './NotesDiagram';
import { TldrawDiagramCanvas } from './TldrawDiagramCanvas';
import { createLocalVoiceCapture, type LocalVoiceCapture } from './voice';
import { createWebBridge } from './webBridge';

if (!window.orbita) window.orbita = createWebBridge();

declare global {
  interface Window {
    orbita: OrbitaBridge;
  }
}

type ConnectionState = 'disconnected' | 'connecting' | 'ready' | 'error';

function App() {
  const [project, setProject] = useState<ProjectView | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectError, setProjectError] = useState('');
  const [activeView, setActiveView] = useState('diagram');
  const [canvasMode, setCanvasMode] = useState<'semantic' | 'tldraw'>('semantic');
  const [presentationMode, setPresentationMode] = useState(false);
  const [stepIndex, setStepIndex] = useState(-1);
  const [libraryQuery, setLibraryQuery] = useState('');
  const [libraryFilter, setLibraryFilter] = useState<'all' | 'canonical' | 'temporary'>('all');
  const [metadataDescription, setMetadataDescription] = useState('');
  const [metadataTags, setMetadataTags] = useState('');
  const [metadataClass, setMetadataClass] = useState<'canonical' | 'temporary'>('temporary');
  const [artifactVersions, setArtifactVersions] = useState<ArtifactVersion[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState('');
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [connectionMessage, setConnectionMessage] = useState('Recuperando sesión de OMP…');
  const [command, setCommand] = useState('');
  const [reply, setReply] = useState('Notes · diagrama documental de prueba. Puedes consultar sus fuentes, sin modificar el proyecto.');
  const [providerModel, setProviderModel] = useState('openai-codex · gpt-5.6-luna');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [voiceState, setVoiceState] = useState<'idle' | 'listening' | 'preview' | 'error'>('idle');
  const [voiceMessage, setVoiceMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef<object | null>(null);
  const generation = useRef(0);
  const commandInput = useRef<HTMLInputElement>(null);
  const voiceCapture = useRef<LocalVoiceCapture | null>(null);
  const voiceStream = useRef<MediaStream | null>(null);
  const voicePreviewTimer = useRef<number | null>(null);
  const activeDocument = project?.documents.find((document) => document.name === activeView);
  const activeArtifactType: ArtifactType | null = activeView === 'diagram' ? 'diagram' : activeDocument ? 'document' : null;
  const activeArtifactId = activeView === 'diagram' ? project?.diagram?.id : activeDocument?.name;
  const activeArtifact = activeView === 'diagram' ? project?.diagram : activeDocument;
  const canEditMetadata = Boolean(activeArtifact && activeArtifactType && activeArtifactId && (activeArtifactType === 'document' ? activeDocument?.origin === 'session' : activeArtifactId !== 'notes-components-preview'));

  useEffect(() => {
    if (connectionState === 'ready' && !busy) commandInput.current?.focus();
  }, [connectionState, busy]);

  useEffect(() => {
    let disposed = false;
    const unsubscribe = window.orbita.onProjectView((view) => {
      setProject(view);
      if (view.focusDocument || view.activeDocument) setActiveView(view.focusDocument ?? view.activeDocument!);
      if (view.focusDiagram) setActiveView('diagram');
    });
    void window.orbita.getProjectView().then((view) => {
      if (!disposed) {
        setProject(view);
        if (view.activeDocument) setActiveView(view.activeDocument);
      }
    }).catch(() => {
      if (!disposed) setProjectError('No se pudo abrir la fuente autorizada del proyecto.');
    });
    void window.orbita.getProjects().then(setProjects).catch(() => undefined);
    return () => { disposed = true; unsubscribe(); };
  }, []);

  useEffect(() => {
    setStepIndex(-1);
  }, [project?.diagram?.id]);

  useEffect(() => {
    let disposed = false;
    if (!activeArtifactType || !activeArtifactId || !activeArtifact) {
      setArtifactVersions([]);
      setSelectedVersionId('');
      setMetadataDescription('');
      setMetadataTags('');
      setMetadataClass('temporary');
      return () => { disposed = true; };
    }
    setMetadataDescription(activeArtifact.description ?? '');
    setMetadataTags((activeArtifact.tags ?? []).join(', '));
    setMetadataClass(activeArtifact.artifactClass ?? 'temporary');
    void window.orbita.getArtifactVersions(activeArtifactType, activeArtifactId).then((versions) => {
      if (!disposed) {
        setArtifactVersions(versions);
        setSelectedVersionId(versions[0]?.versionId ?? '');
      }
    }).catch(() => {
      if (!disposed) setArtifactVersions([]);
    });
    return () => { disposed = true; };
  }, [activeArtifactType, activeArtifactId, activeArtifact?.updatedAt]);

  useEffect(() => {
    let disposed = false;
    const epoch = generation.current;
    void window.orbita.restoreSession().then((result) => {
      if (disposed || epoch !== generation.current) return;
      if (!result) {
        setConnectionState('disconnected');
        setConnectionMessage('Conecta Codex una vez para guardar la autorización');
        return;
      }
      setReply(result.response);
      setProviderModel(`${result.provider} · ${result.model}`);
      setConnectionState('ready');
      setConnectionMessage(`${result.provider} · ${result.model}`);
    }).catch(() => {
      if (disposed || epoch !== generation.current) return;
      setConnectionState('error');
      setConnectionMessage('No se pudo recuperar la sesión. Pulsa Conectar Codex.');
    });
    return () => { disposed = true; };
  }, []);

  const selectProject = async (id: string) => {
    const result = await window.orbita.selectProject(id);
    setReply(result.message);
  };

  const selectArea = async (areaId: string) => {
    const result = await window.orbita.selectArea(areaId);
    setReply(result.message);
  };

  const addProject = async () => {
    const result = await window.orbita.addProject();
    if (result.project) setProjects((current) => current.some((project) => project.projectId === result.project!.projectId) ? current : [...current, result.project!]);
    setReply(result.message);
  };

  const connect = async () => {
    const epoch = ++generation.current;
    setConnectionState('connecting');
    setConnectionMessage('Abriendo el login de Codex…');
    try {
      const result = await window.orbita.connectCodex();
      if (epoch !== generation.current) return;
      setReply(result.response);
      setProviderModel(`${result.provider} · ${result.model}`);
      setConnectionState('ready');
      setConnectionMessage(`${result.provider} · ${result.model}`);
    } catch (error) {
      if (epoch !== generation.current) return;
      setConnectionState('error');
      setConnectionMessage(error instanceof Error ? error.message : 'No se pudo conectar OMP');
    }
  };

  const cancel = async () => {
    ++generation.current;
    await window.orbita.cancelConnection();
    setConnectionState('disconnected');
    setConnectionMessage('Conexión cancelada');
  };

  const cancelCommand = async () => {
    if (!inFlight.current) return;
    ++generation.current;
    setReply('Orden cancelada.');
    try {
      const edit = await window.orbita.cancelEdit();
      await window.orbita.cancelCommand();
      if (edit.status === 'completed') setReply(edit.message);
    } catch {
      setReply('No se pudo detener OMP; el texto se conserva.');
    }
  };

  const cancelDiagramEdit = async () => {
    const result = await window.orbita.cancelEdit();
    if (result.status === 'completed') setReply(result.message);
  };

  const undoDiagram = async () => {
    const result = await window.orbita.undoDiagram();
    setReply(result.message);
  };

  const openDiagram = async (id: string) => {
    setActiveView('diagram');
    const result = await window.orbita.selectDiagram(id);
    if (result.status === 'error') setReply(result.message);
  };

  const openDocument = async (name: string) => {
    setActiveView(name);
    const result = await window.orbita.selectDocument(name);
    if (result.status === 'error') setReply(result.message);
  };
  const toggleFavorite = async (type: 'document' | 'diagram', id: string, favorite: boolean) => {
    const result = await window.orbita.toggleArtifactFavorite(type, id, favorite);
    setReply(result.message);
  };
  const addDiagramNode = async (name: string) => {
    if (!project?.diagram) return;
    const result = await window.orbita.addDiagramNode(project.diagram.id, { name, technology: 'Por definir', responsibility: 'Caja creada desde el canvas.', external: false });
    setReply(result.message);
  };
  const createBlankDiagram = async (title: string) => {
    const result = await window.orbita.createBlankDiagram(title);
    setReply(result.message);
  };
  const createDiagramSteps = async () => {
    if (!project?.diagram) return;
    const result = await window.orbita.createDiagramSteps(project.diagram.id);
    setReply(result.message);
    if (result.status === 'completed' && result.steps?.length) setStepIndex(0);
  };
  const deleteArtifact = async (type: ArtifactType, id: string, title: string) => {
    if (!window.confirm(`¿Eliminar «${title}»? Esta acción no se puede deshacer.`)) return;
    const result = await window.orbita.deleteArtifact(type, id);
    setReply(result.message);
  };
  const saveMetadata = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeArtifactType || !activeArtifactId || !canEditMetadata) return;
    const tags = metadataTags.split(',').map((tag) => tag.trim()).filter(Boolean);
    const result = await window.orbita.updateArtifactMetadata(activeArtifactType, activeArtifactId, {
      description: metadataDescription,
      tags,
      artifactClass: metadataClass,
    });
    setReply(result.message);
  };

  const restoreVersion = async () => {
    if (!activeArtifactType || !activeArtifactId || !selectedVersionId) return;
    const result = await window.orbita.restoreArtifactVersion(activeArtifactType, activeArtifactId, selectedVersionId);
    setReply(result.message);
  };

  const exportCurrent = async (format: ExportFormat) => {
    let pngDataUrl: string | undefined;
    if (format === 'png') {
      if (activeView === 'diagram') {
        const svg = document.querySelector('.notes-diagram svg');
        if (!(svg instanceof SVGSVGElement)) {
          setReply('No hay un diagrama visible para exportar.');
          return;
        }
        const serialized = new XMLSerializer().serializeToString(svg).replace('</svg>', '<style>svg{font-family:system-ui,sans-serif;background:#fff}.diagram-edge path{stroke:#6a7e9f;stroke-width:1.8;fill:none}.diagram-edge text{fill:#506481;font-size:11px}.diagram-node rect{fill:#edf4ff;stroke:#7fa8e5;stroke-width:1.5}.diagram-node.external rect{fill:#fff;stroke:#bdc8d8}.diagram-node text{fill:#516683;font-size:14px}.diagram-node .diagram-node-title{fill:#18395e;font-size:16px;font-weight:650}</style></svg>');
        const image = new Image();
        const loaded = new Promise<void>((resolve, reject) => {
          image.onload = () => resolve();
          image.onerror = () => reject(new Error('No se pudo preparar el PNG.'));
        });
        image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`;
        await loaded;
        const canvas = document.createElement('canvas');
        canvas.width = Number(svg.getAttribute('width')) || svg.clientWidth;
        canvas.height = Number(svg.getAttribute('height')) || svg.clientHeight;
        canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
        pngDataUrl = canvas.toDataURL('image/png');
      } else {
        const text = activeDocument?.text ?? '';
        const lines = text.split('\n').flatMap((line) => {
          const chunks = line.match(/.{1,110}/gu);
          return chunks?.length ? chunks : [''];
        });
        const canvas = document.createElement('canvas');
        canvas.width = 1600;
        canvas.height = Math.max(220, 100 + lines.length * 25);
        const context = canvas.getContext('2d');
        if (!context) {
          setReply('No se pudo preparar el PNG.');
          return;
        }
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = '#172033';
        context.font = '22px ui-monospace, monospace';
        lines.forEach((line, index) => context.fillText(line, 40, 70 + index * 25));
        pngDataUrl = canvas.toDataURL('image/png');
      }
    }
    const result = await window.orbita.exportArtifact(format, pngDataUrl);
    if (result.status === 'completed') setReply(`Exportado: ${result.path}`);
    else if (result.status === 'error') setReply(result.message);
  };

  const releaseVoiceStream = () => {
    voiceStream.current?.getTracks().forEach((track) => track.stop());
    voiceStream.current = null;
  };

  const cancelVoice = () => {
    if (voicePreviewTimer.current !== null) window.clearTimeout(voicePreviewTimer.current);
    voicePreviewTimer.current = null;
    voiceCapture.current?.cancel();
    voiceCapture.current = null;
    releaseVoiceStream();
    setVoiceState('idle');
    setVoiceMessage('');
    setReply('Dictado cancelado.');
  };

  const startVoice = async () => {
    if (connectionState !== 'ready' || project?.status !== 'ready' || busy || voiceCapture.current) return;
    setVoiceState('listening');
    setVoiceMessage('Permiso activo solo durante este dictado.');
    setReply('Escuchando…');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceStream.current = stream;
      const capture = createLocalVoiceCapture(stream);
      if (!capture) throw new Error('Este entorno no soporta captura de audio local.');
      voiceCapture.current = capture;
      capture.start();
    } catch (error) {
      voiceCapture.current = null;
      releaseVoiceStream();
      setVoiceState('error');
      setVoiceMessage(error instanceof DOMException && error.name === 'NotAllowedError' ? 'Permite Micrófono para Órbita Studio en Ajustes del Sistema.' : error instanceof Error ? error.message : 'No se pudo iniciar el micrófono.');
    }
  };

  const finishVoice = async () => {
    const capture = voiceCapture.current;
    if (!capture) return;
    voiceCapture.current = null;
    setVoiceState('idle');
    setReply('Transcribiendo localmente…');
    try {
      const audio = await capture.stop();
      releaseVoiceStream();
      const result = await window.orbita.transcribeVoice(audio);
      if (result.status === 'completed') {
        setVoiceMessage('');
        setCommand(result.text);
        setReply(`Dictado reconocido: ${result.text}\nPuedes editarlo; se enviará en 2 segundos.`);
        setVoiceState('preview');
        voicePreviewTimer.current = window.setTimeout(() => {
          voicePreviewTimer.current = null;
          setVoiceState('idle');
          const correctedText = commandInput.current?.value.trim() || result.text;
          void sendCommand(correctedText, `Dictado reconocido: ${correctedText}`);
        }, 2000);
      } else {
        setVoiceState('error');
        setVoiceMessage(result.message);
      }
    } catch (error) {
      releaseVoiceStream();
      setVoiceState('error');
      setVoiceMessage(error instanceof Error ? error.message : 'No se pudo transcribir el audio.');
    }
  };

  const dispatchVoicePreview = () => {
    if (voicePreviewTimer.current !== null) window.clearTimeout(voicePreviewTimer.current);
    voicePreviewTimer.current = null;
    setVoiceState('idle');
    const text = commandInput.current?.value.trim() || command;
    void sendCommand(text, `Dictado reconocido: ${text}`);
  };

  const sendCommand = async (explicitText?: string, sourceLabel?: string) => {
    const text = (explicitText ?? command).trim();
    if (connectionState !== 'ready' || inFlight.current || !text) return;
    const normalized = text.toLocaleLowerCase('es').replace(/[.!?¿¡]/g, '');
    if (['cancela', 'cancelar edición', 'cancela la edición'].includes(normalized)) {
      await cancelDiagramEdit();
      setCommand('');
      return;
    }
    if (['deshaz', 'deshaz el cambio', 'deshacer', 'undo'].includes(normalized)) {
      await undoDiagram();
      setCommand('');
      return;
    }
    if (['muestra el diagrama', 'muéstrame el diagrama', 'abre el diagrama', 'abre arquitectura'].includes(normalized)) {
      await openDiagram(project?.diagram?.id ?? 'notes-components-preview');
      setReply('Diagrama existente de Notes abierto · puedes pedir información o ampliarlo.');
      setCommand('');
      return;
    }
    const epoch = ++generation.current;
    const operation = {};
    inFlight.current = operation;
    setBusy(true);
    setReply(sourceLabel ? `${sourceLabel}\nProcesando…` : 'Procesando…');
    try {
      const result = await window.orbita.sendCommand(text);
      if (epoch !== generation.current) return;
      if (result.status === 'completed') {
        setReply(result.text);
        setCommand('');
      } else {
        setReply(result.status === 'cancelled' ? 'Orden cancelada.' : result.message);
      }
    } catch {
      if (epoch === generation.current) setReply('No se pudo enviar la orden. El texto se conserva.');
    } finally {
      if (inFlight.current === operation) {
        inFlight.current = null;
        setBusy(false);
      }
    }
  };

  const sessionDocuments = project?.documents.filter((document) => document.origin === 'session') ?? [];
  const canonicalDocuments = sessionDocuments.filter((document) => (document.artifactClass ?? 'temporary') === 'canonical');
  const temporaryDocuments = sessionDocuments.filter((document) => (document.artifactClass ?? 'temporary') === 'temporary');
  const diagrams = project?.diagrams ?? (project?.diagram ? [project.diagram] : []);
  const canonicalDiagrams = diagrams.filter((diagram) => (diagram.artifactClass ?? 'temporary') === 'canonical');
  const temporaryDiagrams = diagrams.filter((diagram) => (diagram.artifactClass ?? 'temporary') === 'temporary');
  const query = libraryQuery.trim().toLocaleLowerCase('es');
  const matchesLibrary = (title: string, description = '', tags: string[] = [], artifactClass = 'temporary') => (
    (libraryFilter === 'all' || libraryFilter === artifactClass)
    && (!query || `${title} ${description} ${tags.join(' ')}`.toLocaleLowerCase('es').includes(query))
  );
  const visibleCanonicalDiagrams = canonicalDiagrams.filter((diagram) => matchesLibrary(diagram.title, diagram.description, diagram.tags, 'canonical'));
  const visibleTemporaryDiagrams = temporaryDiagrams.filter((diagram) => matchesLibrary(diagram.title, diagram.description, diagram.tags, 'temporary'));
  const visibleCanonicalDocuments = canonicalDocuments.filter((document) => matchesLibrary(document.name, document.description, document.tags, 'canonical'));
  const visibleTemporaryDocuments = temporaryDocuments.filter((document) => matchesLibrary(document.name, document.description, document.tags, 'temporary'));

  return (
    <main className={`app-shell${presentationMode ? ' presentation-mode' : ''}`} data-testid="app-shell" data-ready={Boolean(project)} data-presentation={presentationMode}>
      <header className="topbar">
        <div>
          <span className="eyebrow">ÓRBITA · {project?.name ?? 'PROYECTO'} · {project?.areaId ?? 'ARQUITECTURA'}</span>
          <h1>Órbita Studio</h1>
          {!presentationMode && <div className="project-switcher">
            <label htmlFor="project-select">Proyecto</label>
            <select id="project-select" aria-label="Proyecto" value={project?.projectId ?? ''} onChange={(event) => void selectProject(event.target.value)} disabled={connectionState === 'connecting'}>
              {projects.map((candidate) => <option key={candidate.projectId} value={candidate.projectId}>{candidate.name} · {candidate.alias}</option>)}
            </select>
            <button type="button" onClick={() => void addProject()}>Añadir proyecto</button>
            <label htmlFor="area-select">Área</label>
            <select id="area-select" aria-label="Área" value={project?.areaId ?? ''} onChange={(event) => void selectArea(event.target.value)} disabled={connectionState === 'connecting'}>
              {(project?.areas ?? []).map((area) => <option key={area.areaId} value={area.areaId}>{area.title}</option>)}
            </select>
          </div>}
        </div>
        <div className="topbar-actions">
          {!presentationMode && (connectionState === 'ready' ? (
            <p className="header-response" role="status" aria-live="polite">{reply}</p>
          ) : (
            <div className="connection-state" aria-label="Estado de OMP">
              <span className={`status-dot ${connectionState}`} />
              {connectionMessage}
            </div>
          ))}
          {connectionState === 'connecting' && <button type="button" className="secondary-button" onClick={() => void cancel()}>Cancelar</button>}
          {connectionState === 'ready' && <button type="button" className="secondary-button" onClick={() => { setSettingsOpen(false); setPresentationMode((open) => !open); }}>{presentationMode ? 'Salir presentación' : 'Presentar'}</button>}
          {connectionState === 'ready' && project?.diagram?.status === 'session-draft' && !presentationMode && <button type="button" className="secondary-button" onClick={() => void undoDiagram()}>Deshacer</button>}
          {!presentationMode && connectionState === 'ready' && <button type="button" className="settings-button" aria-label="Abrir opciones" aria-expanded={settingsOpen} onClick={() => setSettingsOpen((open) => !open)}>&#9881;</button>}
          {connectionState !== 'connecting' && connectionState !== 'ready' && <button type="button" className="primary-button" onClick={() => void connect()}>Conectar Codex</button>}
          {settingsOpen && connectionState === 'ready' && (
            <aside className="settings-panel" role="dialog" aria-label="Opciones de Órbita">
              <p className="eyebrow">OPCIONES</p>
              <h2>Sesión de Codex</h2>
              <dl className="settings-list">
                <div><dt>Proveedor y modelo</dt><dd>{providerModel}</dd></div>
                <div><dt>Perfil</dt><dd>orbita-studio</dd></div>
                <div><dt>Sesión</dt><dd>Se recupera automáticamente al abrir</dd></div>
              </dl>
              <p className="muted">El modelo mostrado es el que OMP confirmó para esta sesión. No se desconecta la cuenta desde la ventana.</p>
              <button type="button" className="secondary-button" onClick={() => setSettingsOpen(false)}>Cerrar</button>
            </aside>
          )}
        </div>
      </header>

      <section className="workspace" aria-label="Área de trabajo">
        <aside className="sidebar">
          <p className="eyebrow">PROYECTO</p>
          <strong>{project?.name ?? 'Proyecto'}</strong>
          <p className="muted">Proyecto activo · solo lectura. Las fuentes originales permanecen fuera del almacén privado.</p>
          <>
            <div className="sidebar-rule" />
            <div className="library-toolbar">
              <input aria-label="Buscar en biblioteca" value={libraryQuery} onChange={(event) => setLibraryQuery(event.target.value)} placeholder="Buscar en biblioteca…" />
              <select aria-label="Filtrar biblioteca" value={libraryFilter} onChange={(event) => setLibraryFilter(event.target.value as 'all' | 'canonical' | 'temporary')}>
                <option value="all">Todos</option>
                <option value="canonical">Canónicos</option>
                <option value="temporary">Temporales</option>
              </select>
            </div>
            <p className="eyebrow">DIAGRAMAS · CANÓNICOS</p>
            {visibleCanonicalDiagrams.length > 0 ? visibleCanonicalDiagrams.map((diagram) => (
              <div className="library-item" key={diagram.id}>
                <button type="button" className="nav-item" aria-pressed={activeView === 'diagram' && project?.diagram?.id === diagram.id} onClick={() => void openDiagram(diagram.id)}>{diagram.title}</button>
                <button type="button" className="favorite-button" aria-label={`${diagram.favorite ? 'Quitar' : 'Añadir'} ${diagram.title} ${diagram.favorite ? 'de' : 'a'} favoritos`} aria-pressed={Boolean(diagram.favorite)} disabled={diagram.id === 'notes-components-preview'} onClick={() => void toggleFavorite('diagram', diagram.id, !diagram.favorite)}>{diagram.favorite ? '★' : '☆'}</button>
                <button type="button" className="delete-button" aria-label={`Eliminar ${diagram.title}`} disabled={diagram.id === 'notes-components-preview'} onClick={(event) => { event.stopPropagation(); void deleteArtifact('diagram', diagram.id, diagram.title); }}>×</button>
              </div>
            )) : <p className="muted">No hay diagramas canónicos que coincidan.</p>}
            <p className="eyebrow">DIAGRAMAS · TEMPORALES</p>
            {visibleTemporaryDiagrams.length > 0 ? visibleTemporaryDiagrams.map((diagram) => (
              <div className="library-item" key={diagram.id}>
                <button type="button" className="nav-item" aria-pressed={activeView === 'diagram' && project?.diagram?.id === diagram.id} onClick={() => void openDiagram(diagram.id)}>{diagram.title} · borrador</button>
                <button type="button" className="favorite-button" aria-label={`${diagram.favorite ? 'Quitar' : 'Añadir'} ${diagram.title} ${diagram.favorite ? 'de' : 'a'} favoritos`} aria-pressed={Boolean(diagram.favorite)} onClick={() => void toggleFavorite('diagram', diagram.id, !diagram.favorite)}>{diagram.favorite ? '★' : '☆'}</button>
                <button type="button" className="delete-button" aria-label={`Eliminar ${diagram.title}`} onClick={(event) => { event.stopPropagation(); void deleteArtifact('diagram', diagram.id, diagram.title); }}>×</button>
              </div>
            )) : <p className="muted">No hay diagramas temporales que coincidan.</p>}
            <div className="sidebar-rule" />
            <p className="eyebrow">DOCUMENTOS · CANÓNICOS</p>
            {visibleCanonicalDocuments.length > 0 ? visibleCanonicalDocuments.map((document) => (
              <div className="library-item" key={document.name}>
                <button type="button" className="nav-item" aria-pressed={activeView === document.name} onClick={() => void openDocument(document.name)}>{document.name}{document.status === 'stale' ? ' · desactualizado' : ''}</button>
                <button type="button" className="favorite-button" aria-label={`${document.favorite ? 'Quitar' : 'Añadir'} ${document.name} ${document.favorite ? 'de' : 'a'} favoritos`} aria-pressed={Boolean(document.favorite)} onClick={() => void toggleFavorite('document', document.name, !document.favorite)}>{document.favorite ? '★' : '☆'}</button>
                <button type="button" className="delete-button" aria-label={`Eliminar ${document.name}`} onClick={(event) => { event.stopPropagation(); void deleteArtifact('document', document.name, document.name); }}>×</button>
              </div>
            )) : <p className="muted">No hay documentos canónicos que coincidan.</p>}
            <p className="eyebrow">DOCUMENTOS · TEMPORALES</p>
            {visibleTemporaryDocuments.length > 0 ? visibleTemporaryDocuments.map((document) => (
              <div className="library-item" key={document.name}>
                <button type="button" className="nav-item" aria-pressed={activeView === document.name} onClick={() => void openDocument(document.name)}>{document.name}{document.status === 'stale' ? ' · desactualizado' : ''}</button>
                <button type="button" className="favorite-button" aria-label={`${document.favorite ? 'Quitar' : 'Añadir'} ${document.name} ${document.favorite ? 'de' : 'a'} favoritos`} aria-pressed={Boolean(document.favorite)} onClick={() => void toggleFavorite('document', document.name, !document.favorite)}>{document.favorite ? '★' : '☆'}</button>
                <button type="button" className="delete-button" aria-label={`Eliminar ${document.name}`} onClick={(event) => { event.stopPropagation(); void deleteArtifact('document', document.name, document.name); }}>×</button>
              </div>
            )) : <p className="muted">No hay documentos temporales que coincidan.</p>}
            <p className="muted">La biblioteca pertenece al área activa y no mezcla artefactos de Arquitectura, Estrategia o Presentaciones.</p>
          </>
        </aside>

        <section className="content-card project-card" aria-labelledby="project-title">
          <p className="eyebrow">{project?.areaId !== 'architecture' ? `ÁREA · ${project?.areas?.find((area) => area.areaId === project?.areaId)?.title ?? project?.areaId}` : activeView === 'diagram' && project?.diagram?.status === 'session-draft' ? 'BORRADOR DE SESIÓN · REVERSIBLE' : activeView === 'diagram' ? 'DIAGRAMA EXISTENTE · SOLO LECTURA' : activeDocument?.format === 'html' ? 'ARTEFACTO HTML · SESIÓN' : activeDocument?.origin === 'session' ? `DOCUMENTO DE SESIÓN · ${activeDocument.kind?.toUpperCase() ?? 'GENERAL'}` : 'DOCUMENTO LOCAL · SOLO LECTURA'}</p>
          <div className="card-heading">
            <h2 id="project-title">{project?.areaId !== 'architecture' ? project?.areas?.find((area) => area.areaId === project?.areaId)?.title ?? project?.areaId : activeView === 'diagram' ? project?.diagram?.title ?? 'Diagrama' : activeDocument?.name ?? activeView}</h2>
            {project?.areaId === 'architecture' && <div className="export-actions" aria-label="Exportar">
              <button type="button" onClick={() => void exportCurrent('png')}>Guardar PNG</button>
              <button type="button" onClick={() => void exportCurrent('html')}>Guardar HTML</button>
              {activeView === 'diagram' && project.diagram && project.diagram.id !== 'notes-components-preview' && <button type="button" className="delete-button" aria-label={`Eliminar ${project.diagram.title}`} onClick={() => void deleteArtifact('diagram', project.diagram!.id, project.diagram!.title)}>×</button>}
              {activeView !== 'diagram' && activeDocument?.origin === 'session' && <button type="button" className="delete-button" aria-label={`Eliminar ${activeDocument.name}`} onClick={() => void deleteArtifact('document', activeDocument!.name, activeDocument!.name)}>×</button>}
***:end
            </div>}
          </div>
          {project?.status === 'ready' ? (
            <>
              {project.areaId !== 'architecture' && (
                <div className="area-empty">
                  <p className="eyebrow">{project.areas?.find((area) => area.areaId === project.areaId)?.title ?? project.areaId}</p>
                  <h3>Área activa: {project.name}</h3>
                  <p>El contexto cambió correctamente. Esta área todavía no contiene artefactos propios y no muestra datos de Arquitectura.</p>
                </div>
              )}
              {project.areaId === 'architecture' && activeView === 'diagram' && project.diagram && (
                <>
                  <div className="canvas-mode-toggle" role="group" aria-label="Capa visual del diagrama">
                    <button type="button" aria-pressed={canvasMode === 'semantic'} onClick={() => setCanvasMode('semantic')}>Vista semántica</button>
                    <button type="button" aria-pressed={canvasMode === 'tldraw'} onClick={() => setCanvasMode('tldraw')}>Probar tldraw</button>
                  </div>
                  {project.diagram.steps && project.diagram.steps.length > 0 && (
                    <div className="step-controls" aria-label="Pasos de la mini demo">
                      <button type="button" onClick={() => setStepIndex((current) => Math.max(0, current - 1))} disabled={stepIndex <= 0}>Anterior</button>
                      <span>{stepIndex < 0 ? 'Vista completa' : `${stepIndex + 1}/${project.diagram.steps.length} · ${project.diagram.steps[stepIndex]?.title}`}</span>
                      <button type="button" onClick={() => setStepIndex((current) => Math.min(project.diagram!.steps!.length - 1, current + 1))} disabled={stepIndex >= project.diagram.steps.length - 1}>Siguiente</button>
                      <button type="button" onClick={() => setStepIndex(-1)}>Completo</button>
                    </div>
                  )}
                  <p className="muted artifact-meta">{project.diagram.description ?? 'Diagrama del proyecto.'} · {(project.diagram.artifactClass ?? 'temporary') === 'canonical' ? 'canónico' : 'temporal'} · modelo semántico intacto · notas editables</p>
                  {canvasMode === 'tldraw' ? <TldrawDiagramCanvas diagram={project.diagram} step={stepIndex >= 0 ? project.diagram.steps?.[stepIndex] : undefined} onCreateDiagram={(title) => { void createBlankDiagram(title); }} onAddNode={(name) => { void addDiagramNode(name); }} onCreateSteps={() => { void createDiagramSteps(); }} onAnnotationsChange={(annotations) => { void window.orbita.updateDiagramAnnotations(project.diagram!.id, annotations); }} /> : <NotesDiagram diagram={project.diagram} projectName={project.name} />}
                </>
              )}
              {project.areaId === 'architecture' && activeView !== 'diagram' && activeDocument && (
                <>
                  <p className="muted">
                    {activeDocument.origin === 'session' ? `Documento guardado en la sesión · revisión ${activeDocument.revision.slice(0, 12)}${activeDocument.status === 'stale' ? ' · fuentes modificadas; pide actualizarlo' : ''}` : `Revisión consultada: ${activeDocument.revision.slice(0, 12)}`}
                    {activeDocument.description ? ` · ${activeDocument.description}` : ''}
                    {activeDocument.artifactClass ? ` · ${activeDocument.artifactClass === 'canonical' ? 'canónico' : 'temporal'}` : ''}
                  </p>
                  {activeDocument.format === 'html' && <p className="muted artifact-meta">Vista previa segura: el HTML se renderiza aislado, sin scripts ni acceso a Órbita.</p>}
                  {activeDocument.format === 'html' ? (
                    <iframe className="html-preview" title={activeDocument.name} srcDoc={activeDocument.text} sandbox="" />
                  ) : (
                    <pre className="project-document">{activeDocument.text}</pre>
                  )}
                </>
              )}
              {!presentationMode && canEditMetadata && activeArtifactType && activeArtifactId && (
                <details className="artifact-editor">
                  <summary>Editar ficha y versiones</summary>
                  <form onSubmit={(event) => void saveMetadata(event)}>
                    <label>Descripción
                      <textarea aria-label="Descripción del artefacto" value={metadataDescription} maxLength={500} onChange={(event) => setMetadataDescription(event.target.value)} />
                    </label>
                    <label>Etiquetas
                      <input aria-label="Etiquetas del artefacto" value={metadataTags} placeholder="arquitectura, temporal" onChange={(event) => setMetadataTags(event.target.value)} />
                    </label>
                    <label>Clasificación
                      <select aria-label="Clasificación del artefacto" value={metadataClass} onChange={(event) => setMetadataClass(event.target.value as 'canonical' | 'temporary')}>
                        <option value="canonical">Canónico</option>
                        <option value="temporary">Temporal</option>
                      </select>
                    </label>
                    <div className="artifact-editor-actions">
                      <button type="submit">Guardar ficha</button>
                      <select aria-label="Versión del artefacto" value={selectedVersionId} onChange={(event) => setSelectedVersionId(event.target.value)} disabled={artifactVersions.length === 0}>
                        {artifactVersions.length === 0 ? <option value="">Sin versiones anteriores</option> : artifactVersions.map((version) => <option key={version.versionId} value={version.versionId}>{new Date(version.createdAt).toLocaleString('es-ES')} · {version.revision.slice(0, 8)}</option>)}
                      </select>
                      <button type="button" onClick={() => void restoreVersion()} disabled={!selectedVersionId}>Restaurar como borrador</button>
                    </div>
                  </form>
                </details>
              )}
            </>
          ) : <p className="lead" role="status">{projectError || project?.message || 'Cargando documentos autorizados…'}</p>}
        </section>
      </section>

      <footer className="command-bar" onKeyDown={(event) => {
        if (event.key === 'Escape' && (busy || voiceState === 'listening' || voiceState === 'preview')) {
          event.preventDefault();
          if (voiceState === 'listening' || voiceState === 'preview') cancelVoice();
          else void cancelCommand();
        }
      }}>
        <form className="command-controls" onSubmit={(event) => {
          event.preventDefault();
          void sendCommand();
        }}>
          <input ref={commandInput} aria-label="Entrada de orden" value={command}
            onChange={(event) => setCommand(event.target.value)} maxLength={8000}
            placeholder="Pregunta por Notes o escribe «muestra el diagrama»…"
            disabled={connectionState !== 'ready' || project?.status !== 'ready'} readOnly={busy} />
          <button type="submit" disabled={connectionState !== 'ready' || project?.status !== 'ready' || busy || !command.trim()}>Enviar</button>
          {busy && <button type="button" onClick={() => void cancelCommand()}>Cancelar orden</button>}
          <button type="button" aria-label="Micrófono" disabled={connectionState !== 'ready' || project?.status !== 'ready' || busy} onClick={() => voiceState === 'listening' ? void finishVoice() : voiceState === 'preview' ? dispatchVoicePreview() : void startVoice()}>{voiceState === 'listening' ? 'Transcribir' : voiceState === 'preview' ? 'Enviar ahora' : 'Micrófono'}</button>
          {voiceState === 'listening' && <span className="voice-hint" role="status">Escuchando localmente · pulsa Transcribir</span>}
          {voiceState === 'preview' && <span className="voice-hint" role="status">Puedes corregir la orden o pulsar Enviar ahora.</span>}
          {voiceState === 'error' && <span className="voice-hint" role="status">{voiceMessage}</span>}
        </form>
      </footer>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
