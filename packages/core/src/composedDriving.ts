import type { composedDriven } from './composedDriven';
import type { composedUsecases } from './composedUsecases';
import { FactConsumer } from './infrastructure/driving/FactConsumer';
import { WebhookEndpoint } from './infrastructure/driving/WebhookEndpoint';
import { HttpListener } from './infrastructure/driven/HttpListener';

type Usecases = ReturnType<typeof composedUsecases>;
type Driven = ReturnType<typeof composedDriven>;

export interface DrivingConfig {
  readonly webhookPort?: number | undefined;
  readonly webhookMaxBodyBytes?: number | undefined;
}

export interface Driving {
  readonly factConsumer: FactConsumer;
  readonly webhook: WebhookEndpoint;
  readonly webhookListener: HttpListener;
}

// Nothing here starts listening: the shell starts the webhook with the app and keeps it
// for the main process's lifetime, tests start and stop it themselves.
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
  return {
    factConsumer: new FactConsumer({
      bus: usecases.eventBus,
      matcher: usecases.triggerMatcher,
      startFlowRun: usecases.startFlowRun,
    }),
    webhook,
    webhookListener: listener,
  };
}
