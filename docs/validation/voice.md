# T02 · Dictado experimental

## Capacidad comprobada

- OMP `19.6.1` no expone captura de micrófono ni un adaptador STT embebido en el RPC usado por Órbita.
- Electron/Chromium expone `webkitSpeechRecognition` y `navigator.mediaDevices.getUserMedia` en la ventana real.
- No se instaló `whisper.cpp` ni Bun; no se presenta un motor local como disponible.

## Implementación

- `src/ui/voice.ts` usa `MediaRecorder` tras solicitar `navigator.mediaDevices.getUserMedia({ audio: true })`.
- El audio se envía en memoria al proceso principal, se convierte a WAV temporal con `ffmpeg` y se transcribe con `whisper-cli` y `ggml-tiny.bin`; todos los ficheros temporales se eliminan al terminar.
- La transcripción completa se muestra como `Dictado reconocido: ...` antes de enviar la orden. Escape y los errores abortan la captura. No se persiste audio bruto ni se usa `webkitSpeechRecognition`.
## Configuración local

- Instalar `whisper.cpp` y `ffmpeg` con Homebrew.
- Descargar `ggml-tiny.bin` en `~/.cache/orbita-studio/models/ggml-tiny.bin`, o definir `ORBITA_WHISPER_MODEL`.
- El modelo `tiny` prioriza rapidez; puede confundirse en frases largas.


## Prueba real de ventana

- El botón Micrófono aparece habilitado cuando la sesión está lista.
- La solicitud de permiso se realiza al pulsar el botón, no durante el arranque; en desarrollo macOS puede listar el proceso como `Electron` en lugar de `Órbita Studio`.
- La ventana expone `MediaRecorder=function` y `getUserMedia=function`.
- Se verificó el recorrido local de captura → conversión → Whisper con un audio sintético; falta una frase humana para acreditar A02.

## Paso exacto pendiente

En macOS: Ajustes del Sistema → Privacidad y seguridad → Micrófono → permitir Órbita Studio. Después, pulsar **Micrófono**, decir «ce cuatro nivel dos», comprobar una única orden final visible y repetir con Escape. No declarar A02 hasta esa prueba.
