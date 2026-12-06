import type { RecordEventPort } from './application/ports/usecases/RecordEventPort';
import { EventBus } from './application/services/EventBus';
import { ProjectionRunnerService } from './application/services/ProjectionRunnerService';
import { RecordEventUsecase } from './application/usecases/RecordEventUsecase';
import { SYSTEM_PING } from './domain/FactType';
import { UnprocessedProjection } from './domain/UnprocessedProjection';
import type { composedDriven } from './composedDriven';

type Driven = ReturnType<typeof composedDriven>;

export function composedUsecases(driven: Driven): {
  recordEvent: RecordEventPort;
  eventBus: EventBus;
  projectionRunner: ProjectionRunnerService;
  unprocessed: UnprocessedProjection;
} {
  const recordEvent = new RecordEventUsecase({
    eventLog: driven.eventLog,
    typeRegistry: driven.typeRegistry,
    sourceRegistry: driven.sourceRegistry,
  });
  return {
    recordEvent,
    eventBus: new EventBus(recordEvent),
    projectionRunner: new ProjectionRunnerService({
      eventLog: driven.eventLog,
      checkpoints: driven.checkpoints,
    }),
    unprocessed: new UnprocessedProjection([SYSTEM_PING.type]),
  };
}
