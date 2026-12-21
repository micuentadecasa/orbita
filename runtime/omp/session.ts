import type { ConnectionResult } from '../../core/bridge';
import type { OmpRpcClient } from './client';
import { TextCommands } from './commands';

// Auth and transcripts remain in OMP's isolated profile. No credential copying.
export async function recoverCodexSession(
  client: Pick<OmpRpcClient, 'request' | 'prompt' | 'abort'>,
  interactive: boolean,
): Promise<ConnectionResult | null> {
  const started = performance.now();
  const providers = await client.request({ type: 'get_login_providers' });
  const data = providers.data as { providers?: Array<{ id?: string; authenticated?: boolean }> } | undefined;
  if (providers.success !== true || !Array.isArray(data?.providers)) throw new Error('No se pudo consultar la autorización de OMP.');
  const codex = data.providers.find((provider) => provider.id === 'openai-codex');
  if (!codex) throw new Error('OMP no ofrece el proveedor Codex.');
  const restored = codex.authenticated === true;
  if (!restored) {
    if (!interactive) return null;
    const login = await client.request({ type: 'login', providerId: 'openai-codex' });
    if (login.success !== true) throw new Error('No se pudo autorizar Codex.');
  }
  const state = await client.request({ type: 'get_state' });
  const model = (state.data as { model?: { provider?: string; id?: string } } | undefined)?.model;
  if (state.success !== true || model?.provider !== 'openai-codex' || !model.id) {
    throw new Error('OMP no confirmó el modelo de Codex.');
  }
  let response: string;
  if (restored) {
    const last = await client.request({ type: 'get_last_assistant_text' });
    if (last.success !== true) throw new Error('No se pudo recuperar la conversación.');
    const text = (last.data as { text?: unknown } | undefined)?.text;
    response = typeof text === 'string' && text.trim() ? text : 'Sesión de Codex recuperada. Puedes preguntar por el proyecto activo.';
  } else {
    const result = await new TextCommands(client).send('Usa get_current_view y resume en una frase el propósito documentado del proyecto activo. No cambies ningún dato.');
    if (result.status !== 'completed') throw new Error('OMP no completó la prueba de conexión.');
    response = result.text;
  }
  return {
    state: 'ready', provider: model.provider, model: model.id, response, restored,
    durationMs: performance.now() - started,
  };
}
