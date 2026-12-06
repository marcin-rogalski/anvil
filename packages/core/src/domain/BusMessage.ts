import type { Fact } from './Fact';

export interface FactMessage {
  readonly fact: Fact;
}

export interface SignalMessage {
  readonly topic: string;
  readonly payload: unknown;
}

export type BusMessage = FactMessage | SignalMessage;
