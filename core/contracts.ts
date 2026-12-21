export const APP_VERSION = '0.1.0';

export const ALLOWED_TOOL_NAMES = [
  'get_current_view',
  'resolve_artifact',
  'propose_patch',
] as const;

export type AllowedToolName = (typeof ALLOWED_TOOL_NAMES)[number];

export interface HostContextInput {
  workspaceId: string;
  projectId: string | null;
  areaId: string;
  sessionId: string;
  generation: number;
}

export interface HostContext extends HostContextInput {
  readonly scope: 'host-controlled';
}

export function isAllowedToolName(name: string): name is AllowedToolName {
  return (ALLOWED_TOOL_NAMES as readonly string[]).includes(name);
}

export function createHostContext(input: HostContextInput): HostContext {
  const fields = [
    ['workspaceId', input.workspaceId],
    ['areaId', input.areaId],
    ['sessionId', input.sessionId],
  ] as const;

  for (const [field, value] of fields) {
    if (!value.trim()) {
      throw new Error(`${field} is required`);
    }
  }

  if (!Number.isInteger(input.generation) || input.generation < 0) {
    throw new Error('generation must be a non-negative integer');
  }

  return Object.freeze({ ...input, scope: 'host-controlled' as const });
}
