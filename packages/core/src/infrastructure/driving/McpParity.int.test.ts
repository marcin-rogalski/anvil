import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { composedDriven } from '../../composedDriven';
import { composedUsecases } from '../../composedUsecases';
import { DRIVING_PORTS } from '../../DrivingPorts';

// The composed surface also carries services and registries; they are not driving ports
// and never appear in a tool. A new key failing both lists is the drift the gate exists for.
const NON_PORT_MEMBERS = [
  'eventBus',
  'streamRegistry',
  'triggerMatcher',
  'runs',
  'approvalGate',
  'projectionRunner',
  'unprocessed',
];

describe('driving-port registry drift', () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-parity-'));
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it('registers every composed usecase port and nothing else', () => {
    const driven = composedDriven(join(directory, 'anvil.db'));
    try {
      const keys = Object.keys(composedUsecases(driven));
      const registered = new Set<string>(DRIVING_PORTS);
      for (const key of keys) {
        expect(registered.has(key) || NON_PORT_MEMBERS.includes(key)).toBe(true);
      }
      for (const port of DRIVING_PORTS) {
        expect(keys).toContain(port);
      }
    } finally {
      driven.db.close();
    }
  });
});
