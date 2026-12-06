import type { RecordEventPort } from './application/ports/usecases/RecordEventPort';
import { ProjectionRunnerService } from './application/services/ProjectionRunnerService';
import { RecordEventUsecase } from './application/usecases/RecordEventUsecase';
import { SYSTEM_PING } from './domain/FactType';
import { UnprocessedProjection } from './domain/UnprocessedProjection';
import type { composedDriven } from './composedDriven';

type Driven = ReturnType<typeof composedDriven>;

export function composedUsecases(driven: Driven): {
  recordEvent: RecordEventPort;
  projectionRunner: ProjectionRunnerService;
  unprocessed: UnprocessedProjection;
} {
  return {
    recordEvent: new RecordEventUsecase({
      eventLog: driven.eventLog,
      typeRegistry: driven.typeRegistry,
      sourceRegistry: driven.sourceRegistry,
    }),
    projectionRunner: new ProjectionRunnerService({
      eventLog: driven.eventLog,
      checkpoints: driven.checkpoints,
    }),
    unprocessed: new UnprocessedProjection([SYSTEM_PING.type]),
  };
}
