import {
  LOG_PAYLOAD_REJECTED,
  LOG_SOURCE_REJECTED,
  LOG_TYPE_REJECTED,
  SYSTEM_PING,
} from './domain/FactType';
import { FactTypeRegistry } from './domain/FactTypeRegistry';
import { LOG_SOURCE, SYSTEM_SOURCE, SourceRegistry } from './domain/SourceRegistry';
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
  ]) {
    typeRegistry.register(descriptor);
  }
  const sourceRegistry = new SourceRegistry();
  sourceRegistry.register(LOG_SOURCE);
  sourceRegistry.register(SYSTEM_SOURCE);
  return {
    db,
    eventLog: new SqliteEventLog(db),
    checkpoints: new SqliteProjectionCheckpointStore(db),
    typeRegistry,
    sourceRegistry,
  };
}
