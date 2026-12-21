# Entorno T00

## Criterio verificado

T00 exige una instalación reproducible, una ventana mínima de producto, un puente preload aislado, pruebas de contrato y una prueba de ventana. T01 queda pendiente hasta comprobar la autenticación real de Codex.

## Máquina observada

- Sistema objetivo: macOS Apple Silicon (contexto del repositorio).
- Node.js: `v22.17.0`.
- npm: `10.9.2`.
- Bun: no instalado.
- Oh My Pi: `omp/19.6.1` en `PATH`.
- Git: el directorio entregado no contiene un repositorio Git (`git status` devuelve `not a git repository`). No se inicializa Git automáticamente.

## Instalación reproducible

```sh
npm install
npm run typecheck
npm test
npm run test:e2e
npm run smoke:omp
npm run dev
```

`package-lock.json` fija las dependencias después del primer `npm install`. No se instalan paquetes globales.

## Arquitectura mínima

- `electron/main.ts`: proceso principal y creación de una única `BrowserWindow`.
- `electron/preload.ts`: puente IPC mínimo con `contextIsolation` y `sandbox`.
- `src/ui`: renderer React/Vite sin Node.
- `core/contracts.ts`: contrato inicial de contexto y herramientas restringidas.
- `tests/unit`: invariantes de alcance del anfitrión.
- `tests/e2e`: apertura real de Electron y carga del shell.

## Datos de prueba

La ruta predeterminada es `app.getPath('userData')/data` (en macOS, normalmente `~/Library/Application Support/Orbita Studio/data`). Se puede apuntar a una carpeta sintética externa con `ORBITA_DATA_DIR`. No se guardan credenciales ni datos del usuario en el repositorio.

## Límites

T00 no realiza login, no envía una petición a Codex y no captura audio. Esas comprobaciones reales son A01/A02 y comienzan en T01/T02; no se declaran verificadas aquí.
