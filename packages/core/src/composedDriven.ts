import { dirname, join } from 'node:path';

import {
  APPROVAL_APPROVED,
  APPROVAL_EXPIRED,
  APPROVAL_PENDING,
  APPROVAL_REJECTED,
  APP_CRASHED,
  APP_STARTED,
  APP_PREFERENCES_CHANGED,
  BUS_HANDLER_ERROR,
  BUS_SUBSCRIBER_OVERRUN,
  CAPABILITY_FAILED,
  CAPABILITY_INVOKED,
  CAPABILITY_REJECTED,
  EXTENSION_APPROVED,
  EXTENSION_INVALID,
  EXTENSION_LOADED,
  EXTENSION_LOAD_REJECTED,
  EXTENSION_REVOKED,
  EXTENSION_SETTINGS_SAVED,
  EXTENSION_ENABLED,
  EXTENSION_DISABLED,
  FLOW_ACTIVATED,
  FLOW_DEACTIVATED,
  FLOW_REJECTED,
  FLOW_REVERTED,
  FLOW_RUN_CANCELLED,
  FLOW_RUN_COMPLETED,
  FLOW_RUN_FAILED,
  FLOW_RUN_STARTED,
  FLOW_SAVED,
  LOG_PAYLOAD_REJECTED,
  LOG_SOURCE_REJECTED,
  LOG_TYPE_REJECTED,
  NODE_FAILED,
  NODE_FINISHED,
  NODE_STARTED,
  SCHEDULE_FIRED,
  SCHEDULE_MISSED,
  SCHEDULE_SKIPPED_OVERLAP,
  STREAM_ABORTED,
  STREAM_COMPLETED,
  STREAM_DOUBLE_TERMINAL,
  STREAM_FAILED,
  STREAM_STARTED,
  SYSTEM_PING,
  TRIGGER_MATCHED,
  TRIGGER_REJECTED,
  WEBHOOK_ROUTE_COLLISION,
} from './domain/FactType';
import { FactTypeRegistry } from './domain/FactTypeRegistry';
import {
  APPROVAL_SOURCE,
  BUS_SOURCE,
  CAPABILITY_SOURCE,
  EXTENSION_SOURCE,
  FLOW_SOURCE,
  LOG_SOURCE,
  MCP_SOURCE,
  SCHEDULER_SOURCE,
  STREAM_SOURCE,
  SYSTEM_SOURCE,
  VIEW_SOURCE,
  WEBHOOK_SOURCE,
  SourceRegistry,
} from './domain/SourceRegistry';
import type { LoginItemStorePort } from './application/ports/adapters/LoginItemStorePort';
import { FileApprovalConfig } from './infrastructure/driven/FileApprovalConfig';
import { FileInterruptPolicy } from './infrastructure/driven/FileInterruptPolicy';
import { FilesystemExtensionDirectory } from './infrastructure/driven/FilesystemExtensionDirectory';
import { FilesystemExtensionFolder } from './infrastructure/driven/FilesystemExtensionFolder';
import { InMemoryCapabilityRegistry } from './infrastructure/driven/InMemoryCapabilityRegistry';
import { InMemoryToolRegistry } from './infrastructure/driven/InMemoryToolRegistry';
import { MemoryLoginItemStore } from './infrastructure/driven/MemoryLoginItemStore';
import { SqliteAppPreferenceStore } from './infrastructure/driven/SqliteAppPreferenceStore';
import { SqliteApprovalRequestStore } from './infrastructure/driven/SqliteApprovalRequestStore';
import { SqliteApprovalStore } from './infrastructure/driven/SqliteApprovalStore';
import { SqliteExtensionEnabledStore } from './infrastructure/driven/SqliteExtensionEnabledStore';
import { SqliteEventLog } from './infrastructure/driven/SqliteEventLog';
import { SqliteFlowStore } from './infrastructure/driven/SqliteFlowStore';
import { SqliteProjectionCheckpointStore } from './infrastructure/driven/SqliteProjectionCheckpointStore';
import { SqliteSettingsStore } from './infrastructure/driven/SqliteSettingsStore';
import { SYSTEM_ECHO } from './infrastructure/driven/SystemEcho';
import { SYSTEM_NOW } from './infrastructure/driven/SystemNow';
import { ApprovalExpiryMigration } from './infrastructure/ApprovalExpiryMigration';
import { SqliteDatabase } from './infrastructure/SqliteDatabase';

export function composedDriven(
  dbPath: string,
  approvalConfigPath?: string,
  interruptPolicyPath?: string,
  loginItems?: LoginItemStorePort,
) {
  const db = new SqliteDatabase(dbPath);
  const typeRegistry = new FactTypeRegistry();
  for (const descriptor of [
    APP_CRASHED,
    APP_STARTED,
    APP_PREFERENCES_CHANGED,
    SYSTEM_PING,
    LOG_TYPE_REJECTED,
    LOG_SOURCE_REJECTED,
    LOG_PAYLOAD_REJECTED,
    BUS_HANDLER_ERROR,
    BUS_SUBSCRIBER_OVERRUN,
    STREAM_STARTED,
    STREAM_COMPLETED,
    STREAM_ABORTED,
    STREAM_FAILED,
    STREAM_DOUBLE_TERMINAL,
    CAPABILITY_INVOKED,
    CAPABILITY_REJECTED,
    CAPABILITY_FAILED,
    FLOW_SAVED,
    FLOW_REJECTED,
    FLOW_ACTIVATED,
    FLOW_REVERTED,
    FLOW_DEACTIVATED,
    FLOW_RUN_STARTED,
    FLOW_RUN_COMPLETED,
    FLOW_RUN_FAILED,
    FLOW_RUN_CANCELLED,
    NODE_STARTED,
    NODE_FINISHED,
    NODE_FAILED,
    EXTENSION_APPROVED,
    EXTENSION_REVOKED,
    EXTENSION_ENABLED,
    EXTENSION_DISABLED,
    EXTENSION_LOADED,
    EXTENSION_LOAD_REJECTED,
    EXTENSION_SETTINGS_SAVED,
    EXTENSION_INVALID,
    APPROVAL_PENDING,
    APPROVAL_APPROVED,
    APPROVAL_REJECTED,
    APPROVAL_EXPIRED,
    TRIGGER_MATCHED,
    TRIGGER_REJECTED,
    WEBHOOK_ROUTE_COLLISION,
    SCHEDULE_FIRED,
    SCHEDULE_MISSED,
    SCHEDULE_SKIPPED_OVERLAP,
  ]) {
    typeRegistry.register(descriptor);
  }
  const sourceRegistry = new SourceRegistry();
  sourceRegistry.register(APPROVAL_SOURCE);
  sourceRegistry.register(BUS_SOURCE);
  sourceRegistry.register(CAPABILITY_SOURCE);
  sourceRegistry.register(EXTENSION_SOURCE);
  sourceRegistry.register(FLOW_SOURCE);
  sourceRegistry.register(LOG_SOURCE);
  sourceRegistry.register(MCP_SOURCE);
  sourceRegistry.register(SCHEDULER_SOURCE);
  sourceRegistry.register(STREAM_SOURCE);
  sourceRegistry.register(SYSTEM_SOURCE);
  sourceRegistry.register(VIEW_SOURCE);
  sourceRegistry.register(WEBHOOK_SOURCE);
  const capabilityRegistry = new InMemoryCapabilityRegistry();
  capabilityRegistry.register(SYSTEM_ECHO);
  capabilityRegistry.register(SYSTEM_NOW);
  const approvals = new SqliteApprovalStore(db);
  const appPreferences = new SqliteAppPreferenceStore(db);
  const toolRegistry = new InMemoryToolRegistry();
  const resolvedApprovalConfigPath =
    approvalConfigPath ?? join(dirname(dbPath), 'approval-config.json');
  const extensionFolder = new FilesystemExtensionFolder({
    approvals,
    capabilityRegistry,
    factTypeRegistry: typeRegistry,
    toolRegistry,
  });
  const extensionDirectory = new FilesystemExtensionDirectory({
    folder: extensionFolder,
    approvals,
  });
  return {
    db,
    eventLog: new SqliteEventLog(db),
    flowStore: new SqliteFlowStore(db),
    checkpoints: new SqliteProjectionCheckpointStore(db),
    approvals,
    extensionEnabled: new SqliteExtensionEnabledStore(db),
    settings: new SqliteSettingsStore(db),
    appPreferences,
    loginItems: loginItems ?? new MemoryLoginItemStore(),
    approvalConfig: new FileApprovalConfig(resolvedApprovalConfigPath),
    approvalExpiryMigration: new ApprovalExpiryMigration({
      store: appPreferences,
      approvalConfigPath: resolvedApprovalConfigPath,
    }),
    interruptPolicy: new FileInterruptPolicy(
      interruptPolicyPath ?? join(dirname(dbPath), 'interrupt-policy.json'),
    ),
    approvalRequests: new SqliteApprovalRequestStore(db),
    extensionFolder,
    extensionDirectory,
    typeRegistry,
    sourceRegistry,
    capabilityRegistry,
    toolRegistry,
  };
}
