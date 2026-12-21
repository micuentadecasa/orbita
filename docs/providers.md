# Proveedor OMP de T01

La versión instalada identifica Codex como proveedor `openai-codex`. La documentación de OMP indica que su autenticación es OAuth mediante `/login` o `omp login openai-codex`, y que las credenciales se guardan en el almacén activo de OMP, no en SQLite ni en la interfaz.

Órbita usa el login RPC del proceso OMP con el perfil aislado `orbita-studio`. No copia tokens, no lee `agent.db` y no acepta sustitución silenciosa por `openai`, API keys ni otro proveedor. Si no hay sesión Codex o la cuenta no puede usar el modelo, la conexión queda en error y no se cambia de cuenta automáticamente.

Tras el primer login se prueba el resumen de la ficha sintética. Al abrir de nuevo, la app comprueba la autorización guardada y recupera la conversación mediante OMP; distingue esa recuperación de una petición nueva al proveedor. No consulta ni copia tokens. Desconectar cierra el proceso RPC, pero no borra credenciales. Si el proveedor rechaza una orden, se informa del fallo sin presentar la respuesta anterior como nueva.
