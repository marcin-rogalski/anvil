import type { composedDriven } from './composedDriven';
import type { composedUsecases } from './composedUsecases';
import { FactConsumer } from './infrastructure/driving/FactConsumer';
import { ListenerPortConsumer } from './infrastructure/driving/ListenerPortConsumer';
import type { ListenerStatus } from './infrastructure/driving/ListenerPortConsumer';
import { RunInterruptConsumer } from './infrastructure/driving/RunInterruptConsumer';
import { ScheduleConsumer } from './infrastructure/driving/ScheduleConsumer';
import { WebhookEndpoint } from './infrastructure/driving/WebhookEndpoint';
import { HttpListener } from './infrastructure/driven/HttpListener';
import { NodeCronScheduler } from './infrastructure/driven/NodeCronScheduler';

type Usecases = ReturnType<typeof composedUsecases>;
type Driven = ReturnType<typeof composedDriven>;

export interface DrivingConfig {
  readonly webhookPort?: number | undefined;
  /** True when something outside the preferences, such as an environment variable, fixed the port. */
  readonly isWebhookPortOverridden?: boolean | undefined;
  readonly onListenerStatusChange?: ((status: ListenerStatus) => void) | undefined;
  readonly webhookMaxBodyBytes?: number | undefined;
  readonly scheduleMissedGraceMs?: number | undefined;
}

export interface Driving {
  readonly factConsumer: FactConsumer;
  readonly runInterruptConsumer: RunInterruptConsumer;
  readonly webhook: WebhookEndpoint;
  readonly webhookListener: HttpListener;
  readonly listenerPortConsumer: ListenerPortConsumer;
  readonly scheduleConsumer: ScheduleConsumer;
}

// Nothing here starts listening or ticking: the shell starts the listener and the
// scheduler with the app and keeps them for the main process's lifetime, tests start
// and stop them themselves.
export function composedDriving(
  usecases: Usecases,
  driven: Driven,
  config: DrivingConfig = {},
): Driving {
  const listener = new HttpListener({
    port: config.webhookPort,
    maxBodyBytes: config.webhookMaxBodyBytes,
  });
  const webhook = new WebhookEndpoint({
    store: driven.flowStore,
    bus: usecases.eventBus,
    startFlowRun: usecases.startFlowRun,
    listener,
  });
  const listenerPortConsumer = new ListenerPortConsumer({
    webhook,
    bus: usecases.eventBus,
    requestedPort: config.webhookPort ?? HttpListener.defaultPort,
    isPortOverridden: config.isWebhookPortOverridden ?? false,
    onStatusChange: config.onListenerStatusChange ?? (() => undefined),
  });
  const scheduleConsumer = new ScheduleConsumer({
    store: driven.flowStore,
    bus: usecases.eventBus,
    startFlowRun: usecases.startFlowRun,
    runs: usecases.runs,
    scheduler: new NodeCronScheduler(),
    missedGraceMs: config.scheduleMissedGraceMs,
  });
  return {
    factConsumer: new FactConsumer({
      bus: usecases.eventBus,
      matcher: usecases.triggerMatcher,
      startFlowRun: usecases.startFlowRun,
    }),
    runInterruptConsumer: new RunInterruptConsumer({
      bus: usecases.eventBus,
      policy: driven.interruptPolicy,
      runs: usecases.runs,
      cancelRun: usecases.cancelRun,
    }),
    webhook,
    webhookListener: listener,
    listenerPortConsumer,
    scheduleConsumer,
  };
}
