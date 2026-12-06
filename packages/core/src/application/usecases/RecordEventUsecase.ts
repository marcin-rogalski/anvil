import type { FactTypeDescriptor } from '../../domain/FactType';
import {
  LOG_PAYLOAD_REJECTED,
  LOG_SOURCE_REJECTED,
  LOG_TYPE_REJECTED,
} from '../../domain/FactType';
import type { FactTypeRegistry } from '../../domain/FactTypeRegistry';
import { LOG_SOURCE } from '../../domain/SourceRegistry';
import type { SourceRegistry } from '../../domain/SourceRegistry';
import type { EventLogPort, NewFact } from '../ports/adapters/EventLogPort';
import type {
  RecordEventInput,
  RecordEventPort,
  RecordEventResult,
} from '../ports/usecases/RecordEventPort';

interface RecordEventDeps {
  readonly eventLog: EventLogPort;
  readonly typeRegistry: FactTypeRegistry;
  readonly sourceRegistry: SourceRegistry;
}

export class RecordEventUsecase implements RecordEventPort {
  readonly #eventLog: EventLogPort;
  readonly #typeRegistry: FactTypeRegistry;
  readonly #sourceRegistry: SourceRegistry;

  constructor(deps: RecordEventDeps) {
    this.#eventLog = deps.eventLog;
    this.#typeRegistry = deps.typeRegistry;
    this.#sourceRegistry = deps.sourceRegistry;
  }

  async recordEvent(input: RecordEventInput): Promise<RecordEventResult> {
    const descriptor = this.#typeRegistry.get(input.type);
    if (!descriptor) {
      return this.#reject(input, 'unknownType', LOG_TYPE_REJECTED, {
        attemptedType: input.type,
      });
    }
    if (!this.#sourceRegistry.has(input.source)) {
      return this.#reject(input, 'unknownSource', LOG_SOURCE_REJECTED, {
        attemptedSource: input.source,
      });
    }
    if (descriptor.payloadSchema) {
      const parsed = descriptor.payloadSchema.safeParse(input.payload);
      if (!parsed.success) {
        return this.#reject(input, 'invalidPayload', LOG_PAYLOAD_REJECTED, {
          attemptedType: input.type,
          issues: parsed.error.issues.map((issue) => issue.message),
        });
      }
    }
    const fact = await this.#eventLog.append(this.#newFact(input, descriptor));
    return { status: 'recorded', fact };
  }

  #newFact(input: RecordEventInput, descriptor: FactTypeDescriptor): NewFact {
    return {
      time: input.time ?? new Date().toISOString(),
      type: input.type,
      source: input.source,
      traceId: input.traceId,
      spanId: input.spanId,
      parentSpanId: input.parentSpanId,
      priority: input.priority ?? descriptor.defaultPriority,
      payload: input.payload,
    };
  }

  async #reject(
    input: RecordEventInput,
    reason: 'unknownType' | 'unknownSource' | 'invalidPayload',
    rejectionType: FactTypeDescriptor,
    extra: Record<string, unknown>,
  ): Promise<RecordEventResult> {
    const descriptor = this.#typeRegistry.get(rejectionType.type);
    if (!descriptor) {
      throw new Error(`rejection type "${rejectionType.type}" is not registered`);
    }
    const rejection = await this.#eventLog.append({
      time: new Date().toISOString(),
      type: rejectionType.type,
      source: LOG_SOURCE,
      traceId: input.traceId,
      priority: descriptor.defaultPriority,
      payload: {
        reason,
        ...extra,
        attempted: { type: input.type, source: input.source, traceId: input.traceId },
      },
    });
    return { status: 'rejected', reason, rejection };
  }
}
