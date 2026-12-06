import {
  BUS_HANDLER_ERROR,
  BUS_SUBSCRIBER_OVERRUN,
  LOG_PAYLOAD_REJECTED,
  LOG_SOURCE_REJECTED,
  LOG_TYPE_REJECTED,
  STREAM_ABORTED,
  STREAM_COMPLETED,
  STREAM_DOUBLE_TERMINAL,
  STREAM_FAILED,
  STREAM_STARTED,
  SYSTEM_PING,
} from './domain/FactType';
import { FactTypeRegistry } from './domain/FactTypeRegistry';
import {
  BUS_SOURCE,
  LOG_SOURCE,
  STREAM_SOURCE,
  SYSTEM_SOURCE,
  SourceRegistry,
} from './domain/SourceRegistry';
import { SqliteEventLog } from './infrastructure/driven/SqliteEventLog';
import { SqliteProjectionCheckpointStore } from './infrastructure/driven/SqliteProjectionCheckpointStore';
import { SqliteDatabase } from './infrastructure/SqliteDatabase';

export function composedDriven(dbPath: string) {
  const db = new SqliteDatabase(dbPath);
  const typeRegistry = new FactTypeRegistry();
  for (const descriptor of [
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
  ]) {
    typeRegistry.register(descriptor);
  }
  const sourceRegistry = new SourceRegistry();
  sourceRegistry.register(BUS_SOURCE);
  sourceRegistry.register(LOG_SOURCE);
  sourceRegistry.register(STREAM_SOURCE);
  sourceRegistry.register(SYSTEM_SOURCE);
  return {
    db,
    eventLog: new SqliteEventLog(db),
    checkpoints: new SqliteProjectionCheckpointStore(db),
    typeRegistry,
    sourceRegistry,
  };
}
