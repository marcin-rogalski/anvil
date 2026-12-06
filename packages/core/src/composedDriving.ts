import type { composedDriven } from './composedDriven';
import type { composedUsecases } from './composedUsecases';
import { FactConsumer } from './infrastructure/driving/FactConsumer';
import { RunInterruptConsumer } from './infrastructure/driving/RunInterruptConsumer';
import { ScheduleConsumer } from './infrastructure/driving/ScheduleConsumer';
import { WebhookEndpoint } from './infrastructure/driving/WebhookEndpoint';
import { HttpListener } from './infrastructure/driven/HttpListener';
import { NodeCronScheduler } from './infrastructure/driven/NodeCronScheduler';

type Usecases = ReturnType<typeof composedUsecases>;
type Driven = ReturnType<typeof composedDriven>;

export interface DrivingConfig {
  readonly webhookPort?: number | undefined;
  readonly webhookMaxBodyBytes?: number | undefined;
  readonly scheduleMissedGraceMs?: number | undefined;
}

export interface Driving {
  readonly factConsumer: FactConsumer;
  readonly runInterruptConsumer: RunInterruptConsumer;
  readonly webhook: WebhookEndpoint;
  readonly webhookListener: HttpListener;
  readonly scheduleConsumer: ScheduleConsumer;
}

// Nothing here starts listening or ticking: the shell starts the webhook and the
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
    scheduleConsumer,
  };
}
