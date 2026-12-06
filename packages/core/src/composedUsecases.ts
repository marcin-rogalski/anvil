import type { ActivateRevisionPort } from './application/ports/usecases/ActivateRevisionPort';
import type { ApproveExtensionPort } from './application/ports/usecases/ApproveExtensionPort';
import type { CancelRunPort } from './application/ports/usecases/CancelRunPort';
import type { DeactivateExtensionPort } from './application/ports/usecases/DeactivateExtensionPort';
import type { DeactivateFlowPort } from './application/ports/usecases/DeactivateFlowPort';
import type { DiscoverExtensionsPort } from './application/ports/usecases/DiscoverExtensionsPort';
import type { GetExtensionSettingsPort } from './application/ports/usecases/GetExtensionSettingsPort';
import type { InvokeCapabilityPort } from './application/ports/usecases/InvokeCapabilityPort';
import type { ListFactsPort } from './application/ports/usecases/ListFactsPort';
import type { ListFlowsPort } from './application/ports/usecases/ListFlowsPort';
import type { ListSchedulesPort } from './application/ports/usecases/ListSchedulesPort';
import type { RecordEventPort } from './application/ports/usecases/RecordEventPort';
import type { RunScheduleNowPort } from './application/ports/usecases/RunScheduleNowPort';
import type { RevalidateExtensionPort } from './application/ports/usecases/RevalidateExtensionPort';
import type { RevertToRevisionPort } from './application/ports/usecases/RevertToRevisionPort';
import type { RevokeExtensionPort } from './application/ports/usecases/RevokeExtensionPort';
import type { SaveExtensionSettingsPort } from './application/ports/usecases/SaveExtensionSettingsPort';
import type { SaveFlowPort } from './application/ports/usecases/SaveFlowPort';
import type { StartFlowRunPort } from './application/ports/usecases/StartFlowRunPort';
import { EventBus } from './application/services/EventBus';
import { FlowGraphService } from './application/services/FlowGraphService';
import { ProjectionRunnerService } from './application/services/ProjectionRunnerService';
import { RunRegistry } from './application/services/RunRegistry';
import { StreamRegistry } from './application/services/StreamRegistry';
import { TriggerMatcher } from './application/services/TriggerMatcher';
import { ActivateRevisionUsecase } from './application/usecases/ActivateRevisionUsecase';
import { ApproveExtensionUsecase } from './application/usecases/ApproveExtensionUsecase';
import { CancelRunUsecase } from './application/usecases/CancelRunUsecase';
import { DeactivateExtensionUsecase } from './application/usecases/DeactivateExtensionUsecase';
import { DeactivateFlowUsecase } from './application/usecases/DeactivateFlowUsecase';
import { DiscoverExtensionsUsecase } from './application/usecases/DiscoverExtensionsUsecase';
import { InvokeCapabilityUsecase } from './application/usecases/InvokeCapabilityUsecase';
import { ListFactsUsecase } from './application/usecases/ListFactsUsecase';
import { ListFlowsUsecase } from './application/usecases/ListFlowsUsecase';
import { ListSchedulesUsecase } from './application/usecases/ListSchedulesUsecase';
import { RecordEventUsecase } from './application/usecases/RecordEventUsecase';
import { RunScheduleNowUsecase } from './application/usecases/RunScheduleNowUsecase';
import { GetExtensionSettingsUsecase } from './application/usecases/GetExtensionSettingsUsecase';
import { RevalidateExtensionUsecase } from './application/usecases/RevalidateExtensionUsecase';
import { RevertToRevisionUsecase } from './application/usecases/RevertToRevisionUsecase';
import { RevokeExtensionUsecase } from './application/usecases/RevokeExtensionUsecase';
import { SaveExtensionSettingsUsecase } from './application/usecases/SaveExtensionSettingsUsecase';
import { SaveFlowUsecase } from './application/usecases/SaveFlowUsecase';
import { StartFlowRunUsecase } from './application/usecases/StartFlowRunUsecase';
import { SYSTEM_PING } from './domain/FactType';
import { UnprocessedProjection } from './domain/UnprocessedProjection';
import type { composedDriven } from './composedDriven';

type Driven = ReturnType<typeof composedDriven>;

export function composedUsecases(driven: Driven): {
  recordEvent: RecordEventPort;
  listFacts: ListFactsPort;
  eventBus: EventBus;
  streamRegistry: StreamRegistry;
  triggerMatcher: TriggerMatcher;
  invokeCapability: InvokeCapabilityPort;
  saveFlow: SaveFlowPort;
  listFlows: ListFlowsPort;
  activateRevision: ActivateRevisionPort;
  revertToRevision: RevertToRevisionPort;
  deactivateFlow: DeactivateFlowPort;
  startFlowRun: StartFlowRunPort;
  cancelRun: CancelRunPort;
  runs: RunRegistry;
  listSchedules: ListSchedulesPort;
  runScheduleNow: RunScheduleNowPort;
  discoverExtensions: DiscoverExtensionsPort;
  approveExtension: ApproveExtensionPort;
  deactivateExtension: DeactivateExtensionPort;
  revalidateExtension: RevalidateExtensionPort;
  revokeExtension: RevokeExtensionPort;
  getExtensionSettings: GetExtensionSettingsPort;
  saveExtensionSettings: SaveExtensionSettingsPort;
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
  const invokeCapability = new InvokeCapabilityUsecase({
    registry: driven.capabilityRegistry,
    bus: eventBus,
    streams: streamRegistry,
  });
  const flowGraph = new FlowGraphService({ registry: driven.capabilityRegistry });
  const runRegistry = new RunRegistry();
  const saveFlow = new SaveFlowUsecase({
    store: driven.flowStore,
    graph: flowGraph,
    bus: eventBus,
  });
  const listFlows = new ListFlowsUsecase({ store: driven.flowStore });
  const deactivateFlow = new DeactivateFlowUsecase({
    store: driven.flowStore,
    bus: eventBus,
  });
  const deactivateExtension = new DeactivateExtensionUsecase({
    folder: driven.extensionFolder,
    deactivateFlow,
  });
  return {
    recordEvent,
    listFacts: new ListFactsUsecase({ eventLog: driven.eventLog }),
    eventBus,
    streamRegistry,
    triggerMatcher,
    invokeCapability,
    saveFlow,
    listFlows,
    activateRevision: new ActivateRevisionUsecase({
      store: driven.flowStore,
      bus: eventBus,
    }),
    revertToRevision: new RevertToRevisionUsecase({
      store: driven.flowStore,
      bus: eventBus,
    }),
    deactivateFlow,
    startFlowRun: new StartFlowRunUsecase({
      store: driven.flowStore,
      graph: flowGraph,
      bus: eventBus,
      runs: runRegistry,
      invokeCapability,
    }),
    cancelRun: new CancelRunUsecase({ runs: runRegistry }),
    runs: runRegistry,
    listSchedules: new ListSchedulesUsecase({ store: driven.flowStore }),
    runScheduleNow: new RunScheduleNowUsecase({ store: driven.flowStore, bus: eventBus }),
    discoverExtensions: new DiscoverExtensionsUsecase({
      directory: driven.extensionDirectory,
      bus: eventBus,
    }),
    approveExtension: new ApproveExtensionUsecase({
      folder: driven.extensionFolder,
      approvals: driven.approvals,
      bus: eventBus,
      saveFlow,
    }),
    deactivateExtension,
    revalidateExtension: new RevalidateExtensionUsecase({
      folder: driven.extensionFolder,
      approvals: driven.approvals,
      deactivate: deactivateExtension,
    }),
    revokeExtension: new RevokeExtensionUsecase({
      deactivate: deactivateExtension,
      approvals: driven.approvals,
      bus: eventBus,
    }),
    getExtensionSettings: new GetExtensionSettingsUsecase({
      folder: driven.extensionFolder,
      settings: driven.settings,
    }),
    saveExtensionSettings: new SaveExtensionSettingsUsecase({
      folder: driven.extensionFolder,
      settings: driven.settings,
    }),
    projectionRunner: new ProjectionRunnerService({
      eventLog: driven.eventLog,
      checkpoints: driven.checkpoints,
    }),
    unprocessed: new UnprocessedProjection([SYSTEM_PING.type]),
  };
}
