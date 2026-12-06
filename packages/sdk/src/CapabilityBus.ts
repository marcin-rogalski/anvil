/**
 * The bus surface of a capability's context: emit is durable and logged, broadcast is
 * ephemeral. Types only — the runtime lands with the extension engine in epic 07.
 */
export interface CapabilityBus {
  emit(input: EmitFactInput): Promise<EmitFactResult>;
  broadcast(signal: BroadcastSignal): void;
}

/** What a capability declares about a fact; the runtime supplies source, trace and time. */
export interface EmitFactInput {
  readonly type: string;
  readonly payload: unknown;
  readonly priority?: 'critical' | 'normal' | 'low' | undefined;
}

/** The gate's answer to an emit: recorded, or refused with a reason. */
export type EmitFactResult =
  | { readonly status: 'recorded'; readonly factId: string; readonly seq: number }
  | { readonly status: 'rejected'; readonly reason: string };

export interface BroadcastSignal {
  readonly topic: string;
  readonly payload: unknown;
}
