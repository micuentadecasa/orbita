# Progreso de Órbita Studio

## Estado actual

- **T00 · Preparar el entorno:** Verificada.
- **Primera tarea incompleta:** T01.
- **Puerta A:** Pendiente. A01, A02, A03 y A04 requieren comprobaciones reales de OMP, micrófono y edición.

## Evidencia registrada

| ID | Estado | Archivos | Comandos/resultados | Evidencia | Siguiente tarea |
|---|---|---|---|---|---|
| T00 | Verificada | `package.json`, `package-lock.json`, `electron/`, `src/ui/`, `core/`, `tests/`, `docs/validation/environment.md` | `npm install` correcto; `npm run typecheck` correcto; `npm test` correcto (3 unitarias); `npm run test:e2e` correcto (`E2E_PASS window-shell-ready`); `npm run smoke:omp` correcto (`omp/19.6.1`, instalado sin petición) | Electron creó una `BrowserWindow` real y cargó el shell; el primer E2E falló por rutas absolutas de Vite y quedó corregido con `base: './'` | T01: revisar SDK/docs de OMP y preparar autenticación real de Codex |

## Decisiones y límites

- Se mantiene una sola `BrowserWindow` de producto.
- El renderer no tiene Node; el acceso inicial pasa por un preload IPC mínimo.
- El smoke de OMP solo comprueba que el binario está instalado en T00. No simula login ni petición real.
- La ruta de datos de prueba queda fuera del repositorio.
- El directorio entregado no es un repositorio Git; no se inicializó ni se modificó Git automáticamente.

## Próxima tarea

T01 continúa pendiente de cierre: verificar expiración, falta de cuota y cierre de sesión del proveedor antes de completar A01. No avanzar a hito B.

## Correcciones de entrada y sesión · 21 diciembre 2026

- El usuario completó el login real de Codex. Se corrigió la entrada deshabilitada: texto → IPC → OMP, Enter/Enviar, respuesta sobre el campo, cancelación por Escape/botón y rechazo de comandos internos `/…`.
- La autorización permanece gestionada por OMP en el perfil `orbita-studio`. Al abrir, se recupera automáticamente la última conversación del directorio de la app mediante `--continue`, sin OAuth ni petición de prueba adicionales.
- Se comprobó reinicio real: el código sintético `AMBAR-742` continuaba en la conversación y fue recordado por Codex sin volver a conectar manualmente.
- Archivos: `core/bridge.ts`, `runtime/omp/{client,commands,session}.ts`, `electron/{main,preload}.ts`, `src/ui/{main.tsx,styles.css}`, `tsconfig.json`, pruebas unitarias de órdenes/sesión, integración sin autorización y E2E aislado.
- Verificación tras el último cambio: `npm run build` con typecheck correcto; `node --test tests/unit/contracts.test.cjs tests/unit/commands.test.cjs tests/unit/session.test.cjs tests/integration/omp-session.test.cjs` → 16/16; `node tests/e2e/window.test.cjs` → `E2E_PASS window-shell-ready`.
- Ventana Electron real: envío por Enter y botón, respuesta de Codex, validación de `/login`, Escape, botón Cancelar y nueva consulta tras cancelar; recuperación automática en reinicios consecutivos. Evidencia detallada en `docs/validation/omp-integration.md`.
- Limitaciones: solo ficha sintética de lectura; micrófono, selector de proyectos y edición visual siguen pendientes. Las pruebas con dobles se distinguen de la integración real. A01 y puerta A no se declaran aprobadas.
- La aplicación actualizada queda abierta y conectada. El smoke histórico solo verifica la instalación de OMP y no acredita A01.

## Proyecto de prueba Notes · 21 diciembre 2026

- Se autorizó `~/projects/notes` como fuente de prueba `notes-test`, área Arquitectura, con acceso solo lectura.
- Se muestran `README.md`, `ROADMAP.md` y `pyproject.toml`; se limita cada lectura a 16 KiB, se rechazan enlaces simbólicos en la raíz y se evita solapar la ruta con el almacén privado.
- Se añadió el diagrama `DrumCoach · importación y práctica` como propuesta separada del modelo semántico y del layout. No es una revisión aprobada ni una edición en vivo.
- Verificación real en la ventana: el diagrama fue visible en 1440 × 842; la consulta a Codex distinguió documentos actuales de roadmap histórico.
- Limitación: la fuente se lee al abrir y no observa cambios; no se ejecutan operaciones Git, shell ni código del proyecto. El diagrama es una primera prueba documental, no A03/A04.

## T03 local · canvas dinámico · 21 diciembre 2026

- El agente recibe el diagrama existente por `get_current_view`; puede usar nodos, relaciones y documentos para responder.
- `propose_patch` admite `add_queue` validado por el anfitrión. El canvas reemplaza la arista directa con dos relaciones, conserva el layout ajeno y etiqueta el resultado como borrador de sesión.
- Prueba real: `Worker local → Cola de trabajos → Procesamiento de audio`; la vista cambió sin recargar y **Deshacer** restauró el diagrama original.
- La última respuesta se movió a la cabecera; el pie queda para la entrada y el canvas gana altura.
- Verificación: `npm run build`; 19 unitarias + integración real OMP sin autorización; E2E Electron correcto; interacción real de ventana correcta.
- Limitación: todavía no persiste una revisión ni implementa `finish_edit`/cancelación atómica de A04. No se declara la puerta A.

## Cabecera y opciones de sesión · 21 diciembre 2026

- Se eliminó el botón `Desconectar` de la ventana: la autorización y la conversación pertenecen a OMP y se recuperan al abrir.
- Se añadió el engranaje de opciones con proveedor/modelo confirmado, perfil `orbita-studio` y recuperación automática.
- La última respuesta ocupa el espacio entre el título y los controles, admite varias líneas y desplazamiento interno.
- Verificación: build/typecheck, 19 pruebas unitarias/integración, E2E aislado y comprobación visual en Electron real; el panel de opciones se abre y muestra `openai-codex · gpt-5.6-luna`.
- El catálogo instalado solo ha confirmado ese modelo; no se muestran alternativas no verificadas.

## Documentación y diagramas persistentes · 21 diciembre 2026

- Se eliminó el listado de `README.md`, `ROADMAP.md` y `pyproject.toml` del menú izquierdo; siguen siendo fuentes autorizadas del agente, no documentación de trabajo.
- `create_document` crea o actualiza documentos privados clasificados como `code`, `app` o `strategy`, con revisiones de las fuentes y nodos relacionados. Se guardan en `userData`, nunca en `projects/notes`.
- Si una fuente cambia, el documento relacionado aparece como `desactualizado`; una nueva petición de ampliación debe actualizar el mismo título y abrirlo en la tarjeta derecha.
- `create_diagram` obliga al agente a enviar nodos y relaciones estructurados. El anfitrión pinta el canvas, lo añade al menú de diagramas y guarda el catálogo privado para el siguiente arranque. Mermaid/SVG textual ya no es una salida válida para crear el canvas.
- Verificación real: documento `worker-local` creado y abierto desde el menú; diagrama `Flujo de despliegue` creado, pintado y visible en el menú después de reiniciar la app.
- Limitación: los diagramas generados siguen siendo borradores de sesión; no hay commit de revisión aprobada ni sincronización automática hasta que una orden solicite revisar el documento.

## Contexto del documento activo · 21 diciembre 2026

- `get_current_view` incluye `activeDocument`, que se actualiza al abrir un documento desde el menú o al crear/actualizar uno.
- El prompt obliga al agente a interpretar la pregunta dentro de ese documento salvo cambio explícito de tema; si no aplica, debe buscar otro documento, usar `open_document` o crear uno nuevo.
- Las fuentes modificadas se reflejan como `stale`; el agente debe actualizar el mismo documento antes de responder.
- Verificación real: se abrió `worker-local` y la pregunta «¿Cuál es la responsabilidad principal de este documento?» devolvió una respuesta centrada en ese documento y sus fuentes.
- Verificación técnica tras el cambio: build/typecheck, 25 pruebas unitarias/integración, E2E Electron y ventana real correctos.
- Limitación: los diagramas generados siguen siendo borradores; no hay commit de revisión aprobada.

## A04 · Transacción reversible de edición · 21 diciembre 2026

- Se añadieron `begin_edit`, `preview_step`, `finish_edit` y `cancel_edit` como contrato del anfitrión, con `editId`, `stepId`, `seq`, `baseRevision` y recibos idempotentes.
- El preview actualiza el canvas sin persistir; `finish_edit` crea una entrada única de deshacer y persiste el diagrama; cancelar restaura el estado anterior.
- Verificación real: `add_queue` mostró la cola antes del commit; el commit confirmó una revisión; Deshacer restauró el diagrama; cancelar retiró el preview y dejó el canvas original.
- Verificación técnica tras el cambio: build/typecheck, 25 pruebas unitarias/integración, E2E Electron y ventana real correctos.
- Próxima tarea: T02 de voz sigue pendiente; no se declara la puerta A porque falta A02 y la prueba humana de voz.
- La automatización autónoma de proyectos queda anotada como extensión posterior a T09 en `OMP-PLAN.md`: opt-in, solo lectura por defecto, documentación continua, revisión de estados observables y detección de bugs sin escritura automática.

## T02 · Adaptador de voz · 21 diciembre 2026

- Se añadió `src/ui/voice.ts` con reconocimiento `es-ES`, parciales no ejecutables y un único resultado final por orden.
- El botón solicita ahora `getUserMedia({ audio: true })` al pulsar, libera la pista al finalizar/cancelar y no persiste audio. Se fijó el nombre de la app como `Órbita Studio`; en desarrollo macOS puede mostrar `Electron` en la lista de permisos.
- Verificación técnica: build/typecheck, 25 pruebas unitarias/integración y E2E aislado correctos. La ventana real mostró el control y cancelación.
- Pendiente humano A02: permitir Micrófono en macOS y decir «ce cuatro nivel dos». No se declara T02 ni la puerta A hasta observar la transcripción final y la acción única.
- La automatización autónoma de proyectos queda anotada como extensión posterior a T09 en `OMP-PLAN.md`: opt-in, solo lectura por defecto, documentación continua, revisión de estados observables y detección de bugs sin escritura automática.

## T02 · Whisper local y control de dictado · 21 diciembre 2026

- Se sustituyó `webkitSpeechRecognition` por captura `MediaRecorder` + `ffmpeg` + `whisper-cli`; el audio vive en memoria y los temporales se eliminan.
- Se instaló `whisper.cpp` con Homebrew y el modelo local `ggml-tiny.bin` en `~/.cache/orbita-studio/models/`.
- La transcripción se muestra como `Dictado reconocido: ...`; hay una ventana de 2 segundos para corregir el campo o pulsar `Enviar ahora` antes de enviar la orden.
- Se conserva el catálogo de diagramas y se añadió `open_diagram`; repetir un título existente abre el diagrama guardado en vez de duplicarlo.
- El canvas fuerza un área desplazable cuando el SVG supera el espacio disponible.
- Verificación: build/typecheck, 25 pruebas unitarias/integración, E2E aislado y smoke de Whisper sobre audio sintético correctos. A02 sigue pendiente de una frase humana.

## T04 · Persistencia y exportación · 21 diciembre 2026

- Se añadió `core/storage/sqlite.ts` con esquema para proyectos, áreas, documentos de sesión y diagramas; la base vive en `userData/orbita.sqlite` y queda separada de `projects/notes`.
- Los JSON existentes de documentos/diagramas se migran una vez al abrir; los reinicios posteriores leen SQLite. El catálogo queda limitado a `orbita-local / notes-test`.
- Se añadieron exportaciones PNG y HTML desde la tarjeta activa. PNG se genera localmente; HTML autocontenido incluye el SVG/texto y un bloque JSON embebido con workspace, proyecto, área y artefacto.
- Verificación: build/typecheck, 27 pruebas unitarias/integración, E2E Electron, reinicio real conservando el catálogo y comprobación de tablas SQLite. Los controles PNG/HTML aparecen en la ventana.
- Se añadió selector de proyecto en la cabecera con **Añadir proyecto**. El anfitrión abre un selector nativo, canonicaliza la ruta, rechaza el almacén privado y valida documentos autorizados antes de cambiar de contexto.
- El registro SQLite conserva `workspaceId`, `projectId`, alias, raíz y área. Cambiar de proyecto limpia documento activo, edición pendiente, historial de deshacer y catálogo visual antes de cargar el nuevo contexto.
- La fuente acepta proyectos con cualquier subconjunto de README.md, ROADMAP.md y pyproject.toml, siempre que exista al menos un documento autorizado.
- Verificación: build/typecheck, 29 pruebas unitarias/integración, E2E Electron y ventana real con `Notes · @notes` y **Añadir proyecto** visibles.
- Se corrigió la fuga de contexto al cambiar de proyecto: la ruta de Notes se actualiza en la migración SQLite, se vacían documentos/diagramas/historial antes de cargar el destino y el canvas/menú usan el nombre del proyecto activo.
- Verificación real: `agents_audit` mostró solo su diagrama de visión general; al volver a `Notes` reaparecieron únicamente sus diagramas persistidos y la respuesta fue `Proyecto «Notes» abierto.`.
- Se anotó en `OMP-PLAN.md` la evaluación futura de tldraw: solo como capa de canvas, cámara y selección; el modelo semántico y las transacciones seguirán siendo propios.
- Se anotó la mejora de catálogo: separar artefactos canónicos de temporales, guardar descripción/etiquetas/revisión por artefacto y responder consultas de temporales mostrando el existente en canvas grande, sin crear duplicados.
- Se añadió navegación de áreas por proyecto (`Arquitectura`, `Estrategia`, `Presentaciones`). Las áreas no arquitectónicas ya no muestran por error diagramas ni documentos de Arquitectura; el siguiente trabajo será poblar sus catálogos propios.
- Verificación real: cambiar `Notes → Estrategia → Arquitectura` actualizó el encabezado, vació el lateral en Estrategia y recuperó el canvas arquitectónico al volver.
- Se implementó el catálogo por proyecto y área: documentos y diagramas guardan clase `canonical`/`temporary`, descripción, etiquetas, revisión temporal, fechas y área; SQLite migra las columnas sin perder los artefactos existentes.
- El agente dispone de `list_artifacts` para consultar temporales sin duplicar y `classify_artifact` para corregir explícitamente un temporal a canónico o al revés. El lateral separa ambos grupos y la tarjeta muestra la descripción y la clase.
- La exportación HTML de documentos largos incluye todos los diagramas del área como SVG estático embebido y escapa el texto; no ejecuta HTML generado.
- Verificación real: Notes muestra el diagrama canónico separado de seis borradores temporales. La prueba de exportación genera 240 secciones y dos diagramas SVG embebidos; build/typecheck, 29 pruebas unitarias/integración y E2E pasan.
- Verificación real adicional: desde la app se creó y abrió `Flux · arquitectura y operación` en `agents_audit` como documento temporal con 12 secciones y descripción semántica; tras reiniciar la app siguió visible en `DOCUMENTOS · TEMPORALES`.
- Verificación real adicional: se corrigió desde la app `agents_audit · C4 nivel 2 · contenedores` a canónico de Arquitectura; tras reiniciar permanece en `DIAGRAMAS · CANÓNICOS` y muestra su descripción.
- Se convirtió desde la app `Flux · arquitectura y operación` en `Flux · arquitectura y operación.html`, un artefacto persistente con vista previa segura y 2 SVG embebidos del área Arquitectura; no se ejecuta HTML generado dentro de Órbita.
- Verificación real: el artefacto tiene extensión `.html`, contiene `<!doctype html>`, dos etiquetas `<svg>` y conserva el documento origen en `sourceArtifactName`; permanece separado del documento de sesión textual.
- El commit `f8d50466a5` se publicó en `git@github.com:micuentadecasa/orbita.git` en `main` mediante `--force-with-lease`, sustituyendo el commit inicial remoto porque el usuario lo autorizó.
- Se corrigió la vista del HTML: los artefactos `.html` ya no muestran código fuente; se renderizan en un `iframe sandbox` sin scripts ni acceso IPC. El HTML generado añade CSP estricta y conserva los SVG inline.
- Verificación real: `Flux · arquitectura y operación.html` mostró su título, contenido y 2 SVG dentro del iframe; `sandbox` no tiene permisos adicionales. Build/typecheck, 29 pruebas y E2E pasan.
- Se aclararon los controles a `Guardar PNG` y `Guardar HTML`; el HTML activo conserva su contenido y sus SVG al pasar por el diálogo de guardado nativo.
- Verificación real: el artefacto `Flux · arquitectura y operación.html` muestra dos SVG y el texto de propósito dentro del iframe aislado; los controles de guardado son visibles.
- Se inició la biblioteca editable por proyecto y área: búsqueda semántica sobre título, descripción y etiquetas; filtro Canónicos/Temporales; favoritos persistidos en SQLite y control de apertura independiente del canvas.
- La biblioteca se muestra también en Estrategia y Presentaciones, pero solo con artefactos del área activa; al cambiar de proyecto o área no arrastra entradas del contexto anterior.
- Verificación real: búsqueda de `flujo`, favorito persistido para un diagrama temporal, cambio a `Estrategia` sin artefactos de Arquitectura y cambio a `agents_audit` sin entradas de Notes.
- Se añadió edición controlada de la ficha: descripción, etiquetas y clasificación canónico/temporal, con validación y alcance por proyecto/área.
- SQLite guarda hasta 20 versiones anteriores por artefacto con snapshot completo, revisión y fecha; editar o confirmar cambios de diagrama registra la versión previa.
- La ficha muestra el historial y permite restaurar una versión como nuevo borrador reversible; nunca sobrescribe el artefacto original.
- Verificación real: se editó la ficha de un C4 temporal, apareció su versión anterior y se restauró como `· restaurado`; la versión queda separada del área activa.
- Se reordenó la ficha: `Editar ficha y versiones` queda debajo del diagrama o documento; el artefacto sigue siendo el elemento dominante y la ficha queda plegable.
- Se instaló `tldraw@5.7.0` y se preparó un adaptador de solo lectura que convierte nodos/relaciones semánticos en shapes visuales sin escribir de vuelta al modelo.
- La prueba en la ventana Electron confirmó que el SDK no renderiza sin `VITE_TLDRAW_LICENSE_KEY` en este entorno; la app muestra una explicación explícita y conserva la vista semántica, sin canvas falso ni cambio de modelo.
- Próximo paso: conseguir/configurar una licencia de tldraw si se decide adoptarlo; después comparar interacción, accesibilidad y exportación antes de activar la capa.
- Se activó tldraw como capa visual interactiva en desarrollo local: los nodos y relaciones semánticos quedan bloqueados, y las notas se pueden crear, mover y editar en el canvas.
- Las notas se guardan como anotaciones separadas en SQLite por proyecto y área, sin modificar el modelo semántico; se rehidratan al reiniciar la app.
- En uso personal local no hace falta `VITE_TLDRAW_LICENSE_KEY` porque Vite corre en localhost; el fallback de la compilación empaquetada sigue explicando que una distribución necesita licencia.
- Se añadió modo Presentación sobre la misma tarjeta, ocultando lateral, diagnóstico y barra de órdenes.
- Se añadieron botones pequeños `×` para eliminar documentos y diagramas de sesión desde el lateral y desde la tarjeta/presentación, con confirmación y borrado de versiones asociadas; el diagrama base de Notes no se puede borrar.
- Verificación real: el canvas tldraw mostró la nota `Validar cola de importación`; tras reiniciar Electron la nota siguió visible. Presentación ocultó lateral/barra y conservó el botón de borrado en la tarjeta.
- Build/typecheck y 29 pruebas unitarias/integración pasan. La E2E aislada no completó la salida `E2E_PASS` y quedó esperando el flujo OMP del entorno; no se marca como aprobada.
- Próximo paso: repetir E2E con una sesión OMP aislada que no abra login y validar el borrado efectivo de un artefacto temporal de prueba.
- Se añadió un puente web local para que `http://127.0.0.1:5174/` no quede en blanco fuera de Electron: muestra Notes, áreas y el canvas tldraw en modo navegador.
- El modo web local conserva las notas en memoria durante la sesión; órdenes del agente, SQLite, dictado, exportación y borrado siguen requiriendo la app Electron.
- Verificación real: la página web cargó `data-ready=true` y mostró un canvas tldraw con su campo de notas.
- El canvas permite crear un diagrama temporal desde cero y añadir cajas semánticas; una caja creada aparece en el modelo, no como shape huérfano.
- Se añadió `DiagramStep` y el botón `Crear mini demo`: genera pasos progresivos por nodos y permite reproducir `Anterior`, `Siguiente` o `Completo` en la misma tarjeta/presentación.
- Los pasos filtran nodos y relaciones en tldraw; la fuente de verdad sigue siendo el diagrama semántico y las anotaciones permanecen separadas.
- Verificación real en navegador: `Demo desde cero` se creó con `Inicio` y `Proceso`, generó `1/2 · Paso 1: Inicio` y el canvas mostró el primer paso.
