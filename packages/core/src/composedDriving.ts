import type { composedUsecases } from './composedUsecases';
import { FactConsumer } from './infrastructure/driving/FactConsumer';

type Usecases = ReturnType<typeof composedUsecases>;

export function composedDriving(usecases: Usecases): FactConsumer[] {
  return [
    new FactConsumer({
      bus: usecases.eventBus,
      matcher: usecases.triggerMatcher,
      startFlowRun: usecases.startFlowRun,
    }),
  ];
}
