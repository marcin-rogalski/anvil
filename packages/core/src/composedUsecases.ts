import type { ActivateRevisionPort } from './application/ports/usecases/ActivateRevisionPort';
import type { DeactivateFlowPort } from './application/ports/usecases/DeactivateFlowPort';
import type { InvokeCapabilityPort } from './application/ports/usecases/InvokeCapabilityPort';
import type { RecordEventPort } from './application/ports/usecases/RecordEventPort';
import type { RevertToRevisionPort } from './application/ports/usecases/RevertToRevisionPort';
import type { SaveFlowPort } from './application/ports/usecases/SaveFlowPort';
import { EventBus } from './application/services/EventBus';
import { ProjectionRunnerService } from './application/services/ProjectionRunnerService';
import { StreamRegistry } from './application/services/StreamRegistry';
import { TriggerMatcher } from './application/services/TriggerMatcher';
import { ActivateRevisionUsecase } from './application/usecases/ActivateRevisionUsecase';
import { DeactivateFlowUsecase } from './application/usecases/DeactivateFlowUsecase';
import { InvokeCapabilityUsecase } from './application/usecases/InvokeCapabilityUsecase';
import { RecordEventUsecase } from './application/usecases/RecordEventUsecase';
import { RevertToRevisionUsecase } from './application/usecases/RevertToRevisionUsecase';
import { SaveFlowUsecase } from './application/usecases/SaveFlowUsecase';
import { SYSTEM_PING } from './domain/FactType';
import { UnprocessedProjection } from './domain/UnprocessedProjection';
import type { composedDriven } from './composedDriven';

type Driven = ReturnType<typeof composedDriven>;

export function composedUsecases(driven: Driven): {
  recordEvent: RecordEventPort;
  eventBus: EventBus;
  streamRegistry: StreamRegistry;
  triggerMatcher: TriggerMatcher;
  invokeCapability: InvokeCapabilityPort;
  saveFlow: SaveFlowPort;
  activateRevision: ActivateRevisionPort;
  revertToRevision: RevertToRevisionPort;
  deactivateFlow: DeactivateFlowPort;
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
  const triggerMatcher = new TriggerMatcher({ store: driven.flowStore });
  return {
    recordEvent,
    eventBus,
    streamRegistry,
    triggerMatcher,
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
    activateRevision: new ActivateRevisionUsecase({
      store: driven.flowStore,
      bus: eventBus,
    }),
    revertToRevision: new RevertToRevisionUsecase({
      store: driven.flowStore,
      bus: eventBus,
    }),
    deactivateFlow: new DeactivateFlowUsecase({
      store: driven.flowStore,
      bus: eventBus,
    }),
    projectionRunner: new ProjectionRunnerService({
      eventLog: driven.eventLog,
      checkpoints: driven.checkpoints,
    }),
    unprocessed: new UnprocessedProjection([SYSTEM_PING.type]),
  };
}
