import type { CommandResult } from '../../core/bridge';
import type { OmpRpcClient } from './client';

// One command at a time; cancelling invalidates its reply before awaiting OMP.
export class TextCommands {
  private active: { cancelled: boolean } | null = null;

  public constructor(private readonly client: Pick<OmpRpcClient, 'prompt' | 'request' | 'abort'>) {}

  public async send(input: unknown): Promise<CommandResult> {
    if (typeof input !== 'string' || !input.trim() || input.length > 8000) {
      return { status: 'error', message: 'Escribe una orden de entre 1 y 8000 caracteres.' };
    }
    const text = input.trim();
    // Native OMP slash commands can change settings, sessions or run host features.
    if (text.startsWith('/')) {
      return { status: 'error', message: 'Usa lenguaje natural; los comandos internos de OMP no están disponibles.' };
    }
    if (this.active) return { status: 'error', message: 'Espera a que termine la orden actual o cancélala.' };
    const operation = { cancelled: false };
    this.active = operation;
    try {
      const completion = await this.client.prompt(text);
      if (operation.cancelled || completion.status === 'aborted') return { status: 'cancelled' };
      if (completion.type !== 'prompt_result' || completion.status !== 'completed') {
        return { status: 'error', message: 'OMP no completó la orden. Puedes volver a intentarlo.' };
      }
      const response = await this.client.request({ type: 'get_last_assistant_text' });
      if (operation.cancelled) return { status: 'cancelled' };
      const data = response.data as { text?: unknown } | undefined;
      if (response.success !== true || typeof data?.text !== 'string' || !data.text.trim()) {
        return { status: 'error', message: 'OMP terminó sin una respuesta textual.' };
      }
      return { status: 'completed', text: data.text };
    } catch {
      return operation.cancelled
        ? { status: 'cancelled' }
        : { status: 'error', message: 'No se pudo completar la orden con OMP. Reintenta o reconecta Codex.' };
    } finally {
      if (this.active === operation) this.active = null;
    }
  }

  public async cancel(): Promise<void> {
    if (!this.active) return;
    this.active.cancelled = true;
    await this.client.abort();
  }
}
