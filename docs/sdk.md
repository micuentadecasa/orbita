# OMP SDK elegido para T01

## Versión observada

- CLI instalado: `omp/19.6.1`.
- Bun: no instalado (`bun: command not found`).

La documentación de SDK de OMP exige Bun 1.4.4 o posterior para importar `@oh-my-pi/pi-coding-agent` en proceso. No se instala Bun ni se fuerza ese camino dentro de Electron.

## Alternativa compatible

Se usa el protocolo RPC de la misma versión instalada:

- Proceso dedicado: `omp --mode rpc`.
- Aislamiento: perfil `orbita-studio`, directorio de trabajo dentro de `app.getPath('userData')`.
- Transporte: JSONL por stdin/stdout, protocolo v1. No se negocia v2 sin un decodificador de `rpc_chunk`.
- Login: comando RPC `login` para `providerId: openai-codex`; el host abre únicamente la URL OAuth recibida por `open_url`.
- Sesión: `--continue` retoma la conversación del directorio de la app; `get_login_providers` comprueba la autorización guardada, `get_state` comprueba el proveedor y `get_last_assistant_text` recupera la última respuesta. El arranque no envía un nuevo prompt ni inicia OAuth.
- Órdenes: `prompt`, `abort` y `set_host_tools`. Cerrar envía EOF para que OMP guarde y termine; un proceso que no termina se detiene tras tres segundos.
- Modelo inicial fijado: `openai-codex/gpt-5.6-luna`, presente en el catálogo local de `omp/19.6.1`; si no está disponible, la conexión falla sin sustituir proveedor.
- Herramientas: solo `get_current_view` en T01; no se habilitan herramientas integradas, shell, Git, MCP, extensiones ni LSP.

El renderer nunca recibe credenciales ni acceso al proceso. El proceso principal conserva el cliente RPC y valida la herramienta registrada antes de devolver datos.
