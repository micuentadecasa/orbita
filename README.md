# Órbita Studio

Base de escritorio de la primera versión, siguiendo `OMP-PLAN.md` desde T00.

## Arranque

```sh
npm install
npm run dev
```

`npm run dev` compila el renderer y abre una única ventana Electron. Para comprobar la base sin abrirla manualmente:

```sh
npm run typecheck
npm test
npm run test:e2e
npm run smoke:omp
```

## Conexión y órdenes

La primera vez, pulsa **Conectar Codex** y autoriza en el navegador. OMP guarda la autorización en el perfil aislado `orbita-studio`. Al volver a abrir, la app recupera automáticamente ese perfil y la última conversación de su directorio de trabajo, sin login ni petición de prueba adicionales.

Escribe y pulsa Enter o **Enviar**. La respuesta aparece en la cabecera, en varias líneas y ocupando el espacio disponible. **Cancelar orden** o Escape descartan la respuesta en curso y conservan el texto. El engranaje muestra el proveedor, modelo, perfil y recuperación automática de la sesión; no hay un botón de desconexión porque la autorización la gestiona OMP.

El proyecto de prueba actual es `~/projects/notes` (Notes · DrumCoach). Órbita abre diagramas existentes y entrega su modelo semántico al agente. `create_diagram` pinta un diagrama nuevo en el canvas; `create_document` crea o actualiza documentación privada de tipo código, aplicación o estrategia, la guarda fuera de Notes y la abre desde el menú izquierdo. La vista activa se envía al agente como contexto: una pregunta se interpreta sobre el último documento abierto; si no aplica, busca otro, lo abre o crea uno. Si cambian las fuentes autorizadas, los documentos relacionados quedan marcados como desactualizados para que el agente los revise y actualice.
El dictado local usa `whisper.cpp` con audio temporal no persistido, muestra `Dictado reconocido: ...` y deja dos segundos para corregirlo antes de enviar. Los botones **PNG** y **HTML** exportan el diagrama o documento activo; el HTML incluye los datos semánticos embebidos. A02 aún requiere una frase humana verificable. Consulta `docs/validation/voice.md`; la puerta A no está aprobada.
