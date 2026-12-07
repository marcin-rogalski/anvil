import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_OPERATION_CLASS_MAP } from '../../domain/OperationClassMap';
import { FileApprovalConfig } from './FileApprovalConfig';

describe('FileApprovalConfig', () => {
  let directory: string;
  let configPath: string;
  let config: FileApprovalConfig;

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-approval-config-'));
    configPath = join(directory, 'approval-config.json');
    config = new FileApprovalConfig(configPath);
  });

  afterAll(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it('falls back to the documented defaults with no file', async () => {
    expect(await config.getOperationClasses()).toEqual(DEFAULT_OPERATION_CLASS_MAP);
  });

  it('falls back to the defaults on an unreadable or invalid file', async () => {
    writeFileSync(configPath, '{ not json');
    expect(await config.getOperationClasses()).toEqual(DEFAULT_OPERATION_CLASS_MAP);
  });

  it('merges file entries over the defaults and drops invalid ones', async () => {
    writeFileSync(
      configPath,
      JSON.stringify({
        operationClasses: { 'flow.activate': 'free', 'schedule.create': 'nonsense' },
      }),
    );
    const classes = await config.getOperationClasses();
    expect(classes['flow.activate']).toBe('free');
    expect(classes['extension.revoke']).toBe('humanAlways');
    expect(classes['schedule.create']).toBeUndefined();
  });

  it('saves only the operation class map, dropping a legacy TTL key', async () => {
    writeFileSync(configPath, JSON.stringify({ approvalTtlMinutes: 30 }));
    await config.saveOperationClasses({ 'flow.activate': 'free' });
    expect(JSON.parse(readFileSync(configPath, 'utf8'))).toEqual({
      operationClasses: { 'flow.activate': 'free' },
    });
    expect(await config.getOperationClasses()).toEqual({
      ...DEFAULT_OPERATION_CLASS_MAP,
      'flow.activate': 'free',
    });
  });
});
