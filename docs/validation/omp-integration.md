# T01 · Integración OMP

## Estado

El usuario completó el login. Tras reiniciar la aplicación se reutilizó la sesión del perfil de la app sin copiar credenciales. Se verificaron una consulta real desde la entrada de texto y cancelación por Escape y botón. A01 sigue pendiente de cerrar: faltan los casos de sesión expirada, cuota y cierre de sesión del proveedor.

## Contrato usado

- `omp/19.6.1`.
- RPC JSONL, protocolo v1.
- `login` con `openai-codex`.
- `set_host_tools` con `get_current_view` únicamente.
- `prompt` para resumir la ficha sintética y provocar una lectura host-side.
- `abort` para cancelación.

## Restricciones

El proceso arranca con `--no-tools --no-extensions --no-rules --no-context-files --no-lsp --no-pty`. El host no ejecuta shell ni Git y devuelve solo el modelo sintético registrado. `open_url` se abre con el navegador del sistema; ninguna URL o credencial se persiste en la app.

## Entrada de texto

Después de conectar, escribir y pulsar Enter o **Enviar**. La respuesta se muestra encima del campo. **Cancelar orden** o Escape descartan la respuesta en curso; errores y cancelación conservan el texto. Las órdenes internas `/…` no se envían a OMP.

Por ahora solo se consulta la ficha sintética. El micrófono, la selección de proyectos y la edición visual siguen pendientes. Desconectar cierra el proceso, no revoca las credenciales del proveedor.

## Evidencia

- Ventana Electron real: `openai-codex/gpt-5.6-luna`, respuesta a «¿Cuál es el objetivo de la ficha sintética actual?» → «Reducir el tiempo de alta de aplicaciones.»
- `/login` rechazado en la entrada, conservando el texto.
- Escape y botón **Cancelar orden**: «Orden cancelada.», sin respuesta tardía.
- Pruebas deterministas con dobles: errores del proveedor, transporte cerrado, duplicados, límites, cancelación durante lectura y correlación RPC. No acreditan integración real.

## Recuperación automática al abrir

- El inicio recupera autorización y conversación del perfil de la app, sin pulsar Conectar ni lanzar OAuth. Si no hay autorización, permanece desconectado.
- Prueba real: se envió el código sintético `AMBAR-742`, se reinició Electron, apareció automáticamente la respuesta guardada y una consulta posterior devolvió el mismo código.
- Tras el último cambio: `npm run build` (incluye typecheck), 15 pruebas unitarias, una integración con OMP real sin autorización y E2E de ventana: correctos.
- Comando: `node --test tests/unit/contracts.test.cjs tests/unit/commands.test.cjs tests/unit/session.test.cjs tests/integration/omp-session.test.cjs` y `node tests/e2e/window.test.cjs`.
- Ventana real: envío con Enter y botón, `/login` rechazado, Escape y botón Cancelar, recuperación tras cancelar y controles visibles en 1440 × 842.
- El E2E usa un directorio temporal independiente; no recupera sesiones ni credenciales del usuario.

## Proyecto de prueba Notes

- Fuente autorizada: `~/projects/notes`; acceso `read-only`.
- Documentos expuestos: `README.md`, `ROADMAP.md`, `pyproject.toml`, limitados a 16 KiB por documento.
- Diagrama mostrado: `DrumCoach · importación y práctica`, propuesta documental basada en `README.md` y `pyproject.toml`.
- La tarjeta distingue documento actual, roadmap histórico y propuesta no aprobada.
- Consulta real verificada: «¿Qué documentos forman la fuente autorizada del proyecto Notes?»; Codex distinguió README/pyproject como actuales y ROADMAP como histórico.
- No se ejecutan comandos, no se escribe en la carpeta y no se envían rutas fuera de los documentos autorizados.

## T03 local · canvas dinámico de Notes

- El agente recibe el diagrama existente completo mediante `get_current_view`; puede describir nodos, relaciones, documentos y límites.
- `propose_patch` solo admite en esta prueba `add_queue` con extremos existentes. El anfitrión valida IDs, elimina la relación directa, añade dos relaciones y conserva las posiciones ajenas al cambio.
- La vista se actualiza al recibir el paso estructurado, como borrador de sesión. **Deshacer** restaura el estado anterior en una sola operación.
- Prueba real: «Añade una cola de trabajos entre Worker local y Procesamiento de audio» → canvas actualizado con `Worker local → Cola de trabajos → Procesamiento de audio`; luego **Deshacer** restauró el diagrama original.
- La entrada y la última respuesta viven en la cabecera; el pie queda para la orden. El micrófono todavía no está implementado.
- No se declara A03/A04 ni la puerta A: falta la prueba de voz y la transacción completa con cancelación/commit de T03.
@@open PROGRESO.md
