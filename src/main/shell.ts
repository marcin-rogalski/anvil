import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { sep } from 'node:path';
import { factSchema } from '@anvil/sdk';
import type { IpcEventName, IpcEventPayload, SystemStatusDto } from '@anvil/sdk';
import {
  APP_CRASHED,
  APP_STARTED,
  EXTENSION_LOADED,
  EXTENSION_SOURCE,
  SYSTEM_SOURCE,
  composedDriven,
  composedDriving,
  composedUsecases,
  ExtensionChangeConsumer,
  findViewFeedInSignal,
  IpcEndpoint,
  McpEndpoint,
} from '@anvil/core';
import type { ListenerStatus, LoginItemStorePort } from '@anvil/core';

export interface CrashDetails {
  readonly where: 'main' | 'renderer';
  readonly message?: string | undefined;
  readonly stack?: string | undefined;
  readonly reason?: string | undefined;
  readonly exitCode?: number | undefined;
}

export interface StartShellInput {
  readonly dbPath: string;
  /** Shipped with the app; approved at startup without a human. */
  readonly firstPartyRoot: string;
  /** Dropped in by the user; every approval here is a human decision. */
  readonly externalRoot: string;
  /** Roots the change watcher watches; the packaged asar is immutable, so a packaged
   *  shell watches only the external root. Defaults to both roots. */
  readonly watchRoots?: readonly string[] | undefined;
  /** The approval gate's config file; missing or invalid falls back to the defaults. */
  readonly approvalConfigPath?: string | undefined;
  /** The interrupt policy file; missing or invalid interrupts nothing. */
  readonly interruptPolicyPath?: string | undefined;
  /** The operating system's open-at-login record; headless runs keep it in memory. */
  readonly loginItems?: LoginItemStorePort | undefined;
  /** When set, it wins over the stored listener port and Settings cannot move it. */
  readonly webhookPort?: number | undefined;
  /** When set, the /mcp mount demands this bearer token; the loopback default is none. */
  readonly mcpToken?: string | undefined;
  /** Every renderer event the moment it happens: the live tail of facts, the stream chunks. */
  readonly onEvent: (event: IpcEventName, payload: IpcEventPayload<IpcEventName>) => void;
}

export interface RunningShell {
  handle(channel: string, request: unknown): Promise<unknown>;
  /** Records an app.crashed fact under the system source: a crash is not a view's to write. */
  recordCrash(details: CrashDetails): void;
  stop(): Promise<void>;
}

export async function startShell(input: StartShellInput): Promise<RunningShell> {
  // The packaged first-party root lives inside the asar and is read-only; create it only
  // when a checkout is missing it.
  if (!existsSync(input.firstPartyRoot)) {
    mkdirSync(input.firstPartyRoot, { recursive: true });
  }
  mkdirSync(input.externalRoot, { recursive: true });

  const driven = composedDriven(
    input.dbPath,
    input.approvalConfigPath,
    input.interruptPolicyPath,
    input.loginItems,
  );
  await driven.approvalExpiryMigration.run();
  const usecases = composedUsecases(driven);
  const preferences = await usecases.getAppPreferences.getAppPreferences();
  const driving = composedDriving(usecases, driven, {
    webhookPort: input.webhookPort ?? preferences.listenerPort,
    isWebhookPortOverridden: input.webhookPort !== undefined,
    onListenerStatusChange: (status) =>
      input.onEvent('system.statusChanged', toSystemStatus(status)),
  });
  const roots = [input.firstPartyRoot, input.externalRoot];

  const endpoint = new IpcEndpoint({
    listFacts: usecases.listFacts,
    listFlows: usecases.listFlows,
    discoverExtensions: usecases.discoverExtensions,
    approveExtension: usecases.approveExtension,
    revokeExtension: usecases.revokeExtension,
    setExtensionEnabled: usecases.setExtensionEnabled,
    extensionEnabled: driven.extensionEnabled,
    getExtensionSettings: usecases.getExtensionSettings,
    saveExtensionSettings: usecases.saveExtensionSettings,
    getAppPreferences: usecases.getAppPreferences,
    saveAppPreferences: usecases.saveAppPreferences,
    extensionFolder: driven.extensionFolder,
    listApprovals: usecases.listApprovals,
    decideApproval: usecases.decideApproval,
    approvalGate: usecases.approvalGate,
    saveFlow: usecases.saveFlow,
    startFlowRun: usecases.startFlowRun,
    cancelRun: usecases.cancelRun,
    revertToRevision: usecases.revertToRevision,
    capabilityRegistry: driven.capabilityRegistry,
    flowStore: driven.flowStore,
    eventBus: usecases.eventBus,
    invokeCapability: usecases.invokeCapability,
    streams: usecases.streamRegistry,
    onChunk: (payload) => input.onEvent('streams.chunk', payload),
    systemStatus: {
      getSystemStatus: () => toSystemStatus(driving.listenerPortConsumer.getStatus()),
    },
    config: {
      firstPartyRoots: [input.firstPartyRoot],
      externalRoots: [input.externalRoot],
    },
  });

  // The MCP mount joins the webhook's listener before it starts: one port, two doors.
  const mcp = new McpEndpoint({
    usecases,
    flowStore: driven.flowStore,
    capabilityRegistry: driven.capabilityRegistry,
    extensionFolder: driven.extensionFolder,
    extensionRoots: roots,
    mcpToken: input.mcpToken,
  });
  mcp.mount(driving.webhookListener);

  // Subscribed before the startup pass so the facts the pass itself records reach the
  // renderer like any other.
  const unsubscribe = usecases.eventBus.subscribe({}, (message) => {
    if ('fact' in message) {
      input.onEvent('facts.appended', { fact: factSchema.parse(message.fact) });
      return;
    }
    const feed = findViewFeedInSignal(message);
    if (feed !== undefined) input.onEvent('views.fed', feed);
  });

  await loadInstalledExtensions(driven, usecases, input.firstPartyRoot, roots);

  await driving.listenerPortConsumer.start();
  await driving.scheduleConsumer.start();
  const watcher = new ExtensionChangeConsumer({
    revalidate: usecases.revalidateExtension,
    roots: input.watchRoots ?? roots,
  });

  // Recorded after the flows are active: extensions close turns the dead process left open
  // at this fact, and no run of this process can exist before it.
  await usecases.eventBus
    .emit({
      type: APP_STARTED.type,
      source: SYSTEM_SOURCE,
      traceId: randomUUID(),
      payload: {},
    })
    .catch((error: unknown) => console.error('shell: start fact not recorded:', error));

  return {
    handle: (channel, request) => endpoint.handle(channel, request),
    recordCrash: (details) => {
      void usecases.eventBus
        .emit({
          type: APP_CRASHED.type,
          source: SYSTEM_SOURCE,
          traceId: randomUUID(),
          payload: details,
        })
        .catch((error: unknown) => console.error('shell: crash fact not recorded:', error));
    },
    stop: async () => {
      unsubscribe();
      // A revalidation in flight still reads the approval store, so it drains before the close.
      await watcher.stop();
      await mcp.stop();
      await driving.listenerPortConsumer.stop();
      await driving.scheduleConsumer.stop();
      driven.db.close();
    },
  };
}

// Shipped first-party extensions approve themselves at startup — they are part of the
// product; an external folder waits for a human (epic 10's rule).
async function loadInstalledExtensions(
  driven: ReturnType<typeof composedDriven>,
  usecases: ReturnType<typeof composedUsecases>,
  firstPartyRoot: string,
  roots: readonly string[],
): Promise<void> {
  const discovered = await usecases.discoverExtensions.discoverExtensions({
    roots: [...roots],
    traceId: randomUUID(),
  });
  const firstPartyLoaded: string[] = [];
  for (const entry of discovered) {
    if (entry.status === 'pending') {
      if (!isUnder(firstPartyRoot, entry.directory)) continue;
      const approved = await usecases.approveExtension.approveExtension({
        extensionId: entry.extensionId,
        directory: entry.directory,
        traceId: randomUUID(),
        origin: 'first-party',
      });
      if (approved.status === 'rejected') {
        console.error(
          `shell: first-party extension refused: ${entry.extensionId}: ${approved.reason}`,
        );
        continue;
      }
      firstPartyLoaded.push(entry.extensionId);
      continue;
    }
    if (entry.status !== 'approved') continue;
    // Switched-off extensions stay approved but stay unloaded until they are switched on.
    if (((await driven.extensionEnabled.get(entry.extensionId)) ?? true) === false) continue;
    if ((await driven.extensionFolder.getLoaded(entry.extensionId)) === undefined) {
      // load re-verifies the approval's hashes; a refusal means the folder changed
      // underneath it, and discovery will keep showing that until a human re-approves.
      const loaded = await driven.extensionFolder.load({
        extensionId: entry.extensionId,
        directory: entry.directory,
      });
      if (loaded.status === 'refused') {
        console.error(
          `shell: approved extension not loaded: ${entry.extensionId}: ${loaded.reason}${
            loaded.detail === undefined ? '' : ` (${loaded.detail})`
          }`,
        );
        continue;
      }
      // A warm reload is a load too: without the fact, the tool directory never hears
      // the tools this extension declares on any start after the first.
      await usecases.eventBus.emit({
        type: EXTENSION_LOADED.type,
        source: EXTENSION_SOURCE,
        traceId: randomUUID(),
        payload: {
          extensionId: entry.extensionId,
          capabilities: loaded.definition.capabilities.map(
            (capability) => capability.descriptor.id,
          ),
          declaredTools: loaded.tools,
        },
      });
    }
    if (isUnder(firstPartyRoot, entry.directory)) {
      firstPartyLoaded.push(entry.extensionId);
    }
  }
  await convergeFirstPartyFlows(driven, usecases, firstPartyLoaded);
}

// A flow installs while its extension approves, before later-id extensions have loaded;
// re-saving once everything is in converges those (identical content is a noop).
async function convergeFirstPartyFlows(
  driven: ReturnType<typeof composedDriven>,
  usecases: ReturnType<typeof composedUsecases>,
  extensionIds: readonly string[],
): Promise<void> {
  for (const extensionId of extensionIds) {
    const loaded = await driven.extensionFolder.getLoaded(extensionId);
    if (loaded === undefined) continue;
    for (const flow of loaded.flows) {
      const saved = await usecases.saveFlow.saveFlow({
        flow,
        author: 'human',
        traceId: randomUUID(),
        extensionId,
      });
      if (saved.status === 'rejected') {
        console.error(`shell: flow not installed: ${flow.id}: ${saved.reason}`);
      }
    }
  }
}

function toSystemStatus(status: ListenerStatus): SystemStatusDto {
  return {
    state: status.state,
    port: status.port,
    requestedPort: status.requestedPort,
    isPortOverridden: status.isPortOverridden,
    mcpAddress:
      status.state === 'listening' && status.port !== null
        ? `http://127.0.0.1:${status.port}/mcp`
        : null,
  };
}

function isUnder(root: string, directory: string): boolean {
  return directory === root || directory.startsWith(`${root}${sep}`);
}
