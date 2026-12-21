export interface LocalVoiceCapture {
  start(): void;
  stop(): Promise<ArrayBuffer>;
  cancel(): void;
}

export function createLocalVoiceCapture(stream: MediaStream): LocalVoiceCapture | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find((candidate) => MediaRecorder.isTypeSupported(candidate));
  if (!mimeType) return null;
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks: Blob[] = [];
  let cancelled = false;
  let stopped = false;
  let resolveStop: ((audio: ArrayBuffer) => void) | null = null;
  let rejectStop: ((error: Error) => void) | null = null;
  recorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data); };
  recorder.onerror = () => rejectStop?.(new Error('La captura de audio falló.'));
  recorder.onstop = () => {
    stopped = true;
    if (cancelled) return rejectStop?.(new Error('Captura cancelada.'));
    void new Blob(chunks, { type: mimeType }).arrayBuffer().then((audio) => resolveStop?.(audio));
  };
  return {
    start: () => recorder.start(250),
    stop: () => {
      if (!stopped) recorder.stop();
      return new Promise<ArrayBuffer>((resolve, reject) => { resolveStop = resolve; rejectStop = reject; });
    },
    cancel: () => {
      cancelled = true;
      if (recorder.state !== 'inactive') recorder.stop();
    },
  };
}
