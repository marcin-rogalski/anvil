import type { ActivateRevisionPort } from './application/ports/usecases/ActivateRevisionPort';
import type { ApproveExtensionPort } from './application/ports/usecases/ApproveExtensionPort';
import type { SetExtensionEnabledPort } from './application/ports/usecases/SetExtensionEnabledPort';
import type { CancelRunPort } from './application/ports/usecases/CancelRunPort';
import type { DecideApprovalPort } from './application/ports/usecases/DecideApprovalPort';
import type { DeactivateExtensionPort } from './application/ports/usecases/DeactivateExtensionPort';
import type { DeactivateFlowPort } from './application/ports/usecases/DeactivateFlowPort';
import type { DiscoverExtensionsPort } from './application/ports/usecases/DiscoverExtensionsPort';
import type { GetAppPreferencesPort } from './application/ports/usecases/GetAppPreferencesPort';
import type { GetExtensionSettingsPort } from './application/ports/usecases/GetExtensionSettingsPort';
import type { InvokeCapabilityPort } from './application/ports/usecases/InvokeCapabilityPort';
import type { ListApprovalsPort } from './application/ports/usecases/ListApprovalsPort';
import type { ListFactsPort } from './application/ports/usecases/ListFactsPort';
import type { ListFlowsPort } from './application/ports/usecases/ListFlowsPort';
import type { ListSchedulesPort } from './application/ports/usecases/ListSchedulesPort';
import type { RecordEventPort } from './application/ports/usecases/RecordEventPort';
import type { RequestApprovalPort } from './application/ports/usecases/RequestApprovalPort';
import type { RunScheduleNowPort } from './application/ports/usecases/RunScheduleNowPort';
import type { RevalidateExtensionPort } from './application/ports/usecases/RevalidateExtensionPort';
import type { RevertToRevisionPort } from './application/ports/usecases/RevertToRevisionPort';
import type { RevokeExtensionPort } from './application/ports/usecases/RevokeExtensionPort';
import type { SaveAppPreferencesPort } from './application/ports/usecases/SaveAppPreferencesPort';
import type { SaveExtensionSettingsPort } from './application/ports/usecases/SaveExtensionSettingsPort';
import type { SaveFlowPort } from './application/ports/usecases/SaveFlowPort';
import type { SearchFactsPort } from './application/ports/usecases/SearchFactsPort';
import type { StartFlowRunPort } from './application/ports/usecases/StartFlowRunPort';
import { ApprovalGateService } from './application/services/ApprovalGateService';
import { EventBus } from './application/services/EventBus';
import { FlowGraphService } from './application/services/FlowGraphService';
import { ProjectionRunnerService } from './application/services/ProjectionRunnerService';
import { RunRegistry } from './application/services/RunRegistry';
import { StreamRegistry } from './application/services/StreamRegistry';
import { TriggerMatcher } from './application/services/TriggerMatcher';
import { ActivateRevisionUsecase } from './application/usecases/ActivateRevisionUsecase';
import { ApproveExtensionUsecase } from './application/usecases/ApproveExtensionUsecase';
import { SetExtensionEnabledUsecase } from './application/usecases/SetExtensionEnabledUsecase';
import { CancelRunUsecase } from './application/usecases/CancelRunUsecase';
import { DecideApprovalUsecase } from './application/usecases/DecideApprovalUsecase';
import { DeactivateExtensionUsecase } from './application/usecases/DeactivateExtensionUsecase';
import { DeactivateFlowUsecase } from './application/usecases/DeactivateFlowUsecase';
import { DiscoverExtensionsUsecase } from './application/usecases/DiscoverExtensionsUsecase';
import { InvokeCapabilityUsecase } from './application/usecases/InvokeCapabilityUsecase';
import { ListApprovalsUsecase } from './application/usecases/ListApprovalsUsecase';
import { ListFactsUsecase } from './application/usecases/ListFactsUsecase';
import { ListFlowsUsecase } from './application/usecases/ListFlowsUsecase';
import { ListSchedulesUsecase } from './application/usecases/ListSchedulesUsecase';
import { RecordEventUsecase } from './application/usecases/RecordEventUsecase';
import { RequestApprovalUsecase } from './application/usecases/RequestApprovalUsecase';
import { RunScheduleNowUsecase } from './application/usecases/RunScheduleNowUsecase';
import { GetAppPreferencesUsecase } from './application/usecases/GetAppPreferencesUsecase';
import { GetExtensionSettingsUsecase } from './application/usecases/GetExtensionSettingsUsecase';
import { RevalidateExtensionUsecase } from './application/usecases/RevalidateExtensionUsecase';
import { RevertToRevisionUsecase } from './application/usecases/RevertToRevisionUsecase';
import { RevokeExtensionUsecase } from './application/usecases/RevokeExtensionUsecase';
import { SaveAppPreferencesUsecase } from './application/usecases/SaveAppPreferencesUsecase';
import { SaveExtensionSettingsUsecase } from './application/usecases/SaveExtensionSettingsUsecase';
import { SaveFlowUsecase } from './application/usecases/SaveFlowUsecase';
import { SearchFactsUsecase } from './application/usecases/SearchFactsUsecase';
import { StartFlowRunUsecase } from './application/usecases/StartFlowRunUsecase';
import { SYSTEM_PING } from './domain/FactType';
import { UnprocessedProjection } from './domain/UnprocessedProjection';
import type { composedDriven } from './composedDriven';

type Driven = ReturnType<typeof composedDriven>;

export function composedUsecases(driven: Driven): {
  recordEvent: RecordEventPort;
  listFacts: ListFactsPort;
  searchFacts: SearchFactsPort;
  approvalGate: ApprovalGateService;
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
  setExtensionEnabled: SetExtensionEnabledPort;
  getExtensionSettings: GetExtensionSettingsPort;
  saveExtensionSettings: SaveExtensionSettingsPort;
  getAppPreferences: GetAppPreferencesPort;
  saveAppPreferences: SaveAppPreferencesPort;
  requestApproval: RequestApprovalPort;
  decideApproval: DecideApprovalPort;
  listApprovals: ListApprovalsPort;
  projectionRunner: ProjectionRunnerService;
  unprocessed: UnprocessedProjection;
} {
  const recordEvent = new RecordEventUsecase({
    eventLog: driven.eventLog,
    typeRegistry: driven.typeRegistry,
    sourceRegistry: driven.sourceRegistry,
  });
  const eventBus = new EventBus(recordEvent);
  const getAppPreferences = new GetAppPreferencesUsecase({
    store: driven.appPreferences,
    loginItems: driven.loginItems,
  });
  const approvalGate = new ApprovalGateService({
    config: driven.approvalConfig,
    requests: driven.approvalRequests,
    bus: eventBus,
    preferenceStore: driven.appPreferences,
  });
  const requestApproval = new RequestApprovalUsecase({ gate: approvalGate });
  const streamRegistry = new StreamRegistry(eventBus, driven.eventLog);
  const triggerMatcher = new TriggerMatcher({ store: driven.flowStore });
  const getExtensionSettings = new GetExtensionSettingsUsecase({
    folder: driven.extensionFolder,
    settings: driven.settings,
  });
  const invokeCapability = new InvokeCapabilityUsecase({
    registry: driven.capabilityRegistry,
    bus: eventBus,
    streams: streamRegistry,
    eventLog: driven.eventLog,
    settings: getExtensionSettings,
    approvals: requestApproval,
    tools: driven.toolRegistry,
  });
  const flowGraph = new FlowGraphService({ registry: driven.capabilityRegistry });
  const runRegistry = new RunRegistry();
  const saveFlow = new SaveFlowUsecase({
    store: driven.flowStore,
    graph: flowGraph,
    bus: eventBus,
    gate: approvalGate,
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
  const activateRevision = new ActivateRevisionUsecase({
    store: driven.flowStore,
    bus: eventBus,
    gate: approvalGate,
  });
  const revokeExtension = new RevokeExtensionUsecase({
    deactivate: deactivateExtension,
    approvals: driven.approvals,
    bus: eventBus,
  });
  const setExtensionEnabled = new SetExtensionEnabledUsecase({
    folder: driven.extensionFolder,
    approvals: driven.approvals,
    enabled: driven.extensionEnabled,
    deactivate: deactivateExtension,
    bus: eventBus,
  });
  const saveExtensionSettings = new SaveExtensionSettingsUsecase({
    folder: driven.extensionFolder,
    settings: driven.settings,
    gate: approvalGate,
    bus: eventBus,
  });
  const saveAppPreferences = new SaveAppPreferencesUsecase({
    store: driven.appPreferences,
    loginItems: driven.loginItems,
    gate: approvalGate,
    bus: eventBus,
    getAppPreferences,
  });
  const decideApproval = new DecideApprovalUsecase({
    gate: approvalGate,
    requests: driven.approvalRequests,
    bus: eventBus,
    activateRevision,
    saveExtensionSettings,
    saveAppPreferences,
    revokeExtension,
    config: driven.approvalConfig,
    getAppPreferences,
  });
  const listApprovals = new ListApprovalsUsecase({
    gate: approvalGate,
    requests: driven.approvalRequests,
  });
  return {
    recordEvent,
    listFacts: new ListFactsUsecase({ eventLog: driven.eventLog }),
    searchFacts: new SearchFactsUsecase({ eventLog: driven.eventLog }),
    approvalGate,
    eventBus,
    streamRegistry,
    triggerMatcher,
    invokeCapability,
    saveFlow,
    listFlows,
    activateRevision,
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
      streams: streamRegistry,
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
      enabled: driven.extensionEnabled,
      bus: eventBus,
      saveFlow,
    }),
    deactivateExtension,
    revalidateExtension: new RevalidateExtensionUsecase({
      folder: driven.extensionFolder,
      approvals: driven.approvals,
      deactivate: deactivateExtension,
    }),
    revokeExtension,
    setExtensionEnabled,
    getExtensionSettings,
    saveExtensionSettings,
    getAppPreferences,
    saveAppPreferences,
    requestApproval,
    decideApproval,
    listApprovals,
    projectionRunner: new ProjectionRunnerService({
      eventLog: driven.eventLog,
      checkpoints: driven.checkpoints,
    }),
    unprocessed: new UnprocessedProjection([SYSTEM_PING.type]),
  };
}
