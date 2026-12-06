import type { InvokeCapabilityPort } from './application/ports/usecases/InvokeCapabilityPort';
import type { RecordEventPort } from './application/ports/usecases/RecordEventPort';
import type { SaveFlowPort } from './application/ports/usecases/SaveFlowPort';
import { EventBus } from './application/services/EventBus';
import { ProjectionRunnerService } from './application/services/ProjectionRunnerService';
import { StreamRegistry } from './application/services/StreamRegistry';
import { InvokeCapabilityUsecase } from './application/usecases/InvokeCapabilityUsecase';
import { RecordEventUsecase } from './application/usecases/RecordEventUsecase';
import { SaveFlowUsecase } from './application/usecases/SaveFlowUsecase';
import { SYSTEM_PING } from './domain/FactType';
import { UnprocessedProjection } from './domain/UnprocessedProjection';
import type { composedDriven } from './composedDriven';

type Driven = ReturnType<typeof composedDriven>;

export function composedUsecases(driven: Driven): {
  recordEvent: RecordEventPort;
  eventBus: EventBus;
  streamRegistry: StreamRegistry;
  invokeCapability: InvokeCapabilityPort;
  saveFlow: SaveFlowPort;
  projectionRunner: ProjectionRunnerService;
  unprocessed: UnprocessedProjection;
} {
  const recordEvent = new RecordEventUsecase({
    eventLog: driven.eventLog,
    typeRegistry: driven.typeRegistry,
    sourceRegistry: driven.sourceRegistry,
  });
  const eventBus = new EventBus(recordEvent);
  const streamRegistry = new StreamRegistry(eventBus, driven.eventLog);
  return {
    recordEvent,
    eventBus,
    streamRegistry,
    invokeCapability: new InvokeCapabilityUsecase({
      registry: driven.capabilityRegistry,
      bus: eventBus,
      streams: streamRegistry,
    }),
    saveFlow: new SaveFlowUsecase({
      store: driven.flowStore,
      registry: driven.capabilityRegistry,
      bus: eventBus,
    }),
    projectionRunner: new ProjectionRunnerService({
      eventLog: driven.eventLog,
      checkpoints: driven.checkpoints,
    }),
    unprocessed: new UnprocessedProjection([SYSTEM_PING.type]),
  };
}
