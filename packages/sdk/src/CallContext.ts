import type { CapabilityBus } from './CapabilityBus';
import type { CapabilityStreams } from './CapabilityStreams';
import type { FactDto, RequestApprovalInput, RequestApprovalOutcome } from './Ipc';
import type { ToolContribution } from './Tool';

/**
 * The only surface a capability sees inside a run: the trace and trigger fact it acts
 * under, a read-only log query, the run's blackboard, the bus and streams, its
 * extension's settings, its views' feed, a logger.
 */
export interface CallContext extends CapabilityBus, CapabilityStreams {
  readonly traceId: string;
  readonly capabilityId: string;
  /** The extension that invoked this capability through the door; flow steps and direct invocations carry none. */
  readonly callerExtensionId: string | undefined;
  /** Proposes a gated operation to the approval gate; nothing executes until a human decides. */
  requestApproval(input: RequestApprovalInput): Promise<RequestApprovalOutcome>;
  /** The fact that triggered the run this invocation belongs to; direct invocations have none. */
  readonly triggerFact: FactDto | undefined;
  /** Fires when the enclosing run is cancelled; a long invocation observes it. */
  readonly signal: AbortSignal;
  /** The owning extension's saved settings; undefined when none are saved. */
  readonly settings: unknown;
  /** Queries the event log, bounded by the query; `order: 'desc'` answers for the latest. */
  listFacts(query: FactQuery): Promise<FactDto[]>;
  /** Searches the log's full-text index; hits arrive BM25-ranked, lower rank is better. */
  searchFacts(query: FactSearchQuery): Promise<FactSearchHit[]>;
  /** Registers a lazy value resolved at most once per run. */
  provide(key: string, factory: BlackboardFactory): void;
  /** Resolves the key once per run; every later caller shares the one value. */
  use(key: string): Promise<unknown>;
  set(key: string, value: unknown): void;
  get(key: string): unknown;
  /** Pushes data to the owning extension's open views under a key; nothing is logged. */
  feedViews(update: ViewFeedUpdate): void;
  /** Contributes a tool to the core registry under its name; the same name replaces it. */
  registerTool(tool: ToolContribution): void;
  /** Withdraws a contributed tool; an unknown name passes silently. */
  unregisterTool(name: string): void;
  /** The tool a name resolves to in the registry, or undefined. */
  getTool(name: string): ToolContribution | undefined;
  /** Runs another capability inside this run; the caller's grants carry over, never widen. */
  invokeCapability(input: CapabilityInvokeInput): Promise<CapabilityInvokeResult>;
  readonly logger: CallLogger;
}

/** A nested capability invocation: the id names the target, the input is its argument bag. */
export interface CapabilityInvokeInput {
  readonly capabilityId: string;
  readonly input: unknown;
}

/** The gate's answer to a nested invocation: invoked, rejected, or failed. */
export type CapabilityInvokeResult =
  | { readonly status: 'invoked'; readonly output: unknown }
  | { readonly status: 'rejected'; readonly reason: string }
  | { readonly status: 'failed'; readonly error: string };

/** One push to an extension's views: the key names what the data is for. */
export interface ViewFeedUpdate {
  readonly key: string;
  readonly data: unknown;
}

/** A blackboard getter; a promise is allowed — the resolving caller awaits it. */
export type BlackboardFactory = () => unknown;

/** A read-only query against the event log: `after` is the last seq seen, never an offset. */
export interface FactQuery {
  readonly types?: readonly string[] | undefined;
  readonly traceId?: string | undefined;
  readonly after?: number | undefined;
  readonly limit?: number | undefined;
  /** Read direction: `desc` answers for the latest rows, `asc` (the default) for the oldest. */
  readonly order?: 'asc' | 'desc' | undefined;
}

/** A full-text question against the event log: words matched against every fact's own text. */
export interface FactSearchQuery {
  readonly query: string;
  readonly types?: readonly string[] | undefined;
  readonly limit?: number | undefined;
}

export interface FactSearchHit {
  readonly fact: FactDto;
  /** The matching text with the matched words marked, for showing the hit to a person. */
  readonly snippet: string;
  /** The BM25 score: lower is the better match. */
  readonly rank: number;
}

export interface CallLogger {
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}
