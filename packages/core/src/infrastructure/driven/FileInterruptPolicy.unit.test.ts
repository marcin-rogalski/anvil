import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_INTERRUPT_POLICY } from '../../domain/InterruptPolicy';
import { FileInterruptPolicy } from './FileInterruptPolicy';

describe('FileInterruptPolicy', () => {
  let directory: string;
  let path: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-interrupt-'));
    path = join(directory, 'interrupt-policy.json');
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it('falls back to the empty default when no file exists', async () => {
    expect(await new FileInterruptPolicy(path).getPolicy()).toEqual(DEFAULT_INTERRUPT_POLICY);
  });

  it('falls back when the file is not valid JSON', async () => {
    writeFileSync(path, 'not json');
    expect(await new FileInterruptPolicy(path).getPolicy()).toEqual(DEFAULT_INTERRUPT_POLICY);
  });

  it('reads a valid policy', async () => {
    writeFileSync(
      path,
      JSON.stringify({
        interruptingFactTypes: ['sensor.alarm', 'interrupt.*'],
        interruptibleFlows: ['agent.flow'],
      }),
    );
    expect(await new FileInterruptPolicy(path).getPolicy()).toEqual({
      interruptingFactTypes: ['sensor.alarm', 'interrupt.*'],
      interruptibleFlows: ['agent.flow'],
    });
  });

  it('honours the valid field when the other is not a list of strings', async () => {
    writeFileSync(
      path,
      JSON.stringify({
        interruptingFactTypes: ['sensor.alarm'],
        interruptibleFlows: 42,
      }),
    );
    expect(await new FileInterruptPolicy(path).getPolicy()).toEqual({
      interruptingFactTypes: ['sensor.alarm'],
      interruptibleFlows: [],
    });
  });
});
