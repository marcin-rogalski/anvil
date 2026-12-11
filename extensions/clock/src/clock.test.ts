import type { CallContext } from '@anvil/sdk';
import manifest from '../anvil.extension.json';
import { describe, expect, it } from 'vitest';
import extension from '../index.js';

const capabilityOf = (id: string) => {
  const found = extension.capabilities.find((entry) => entry.descriptor.id === id);
  if (found === undefined) throw new Error(`the extension declares no capability "${id}"`);
  return found;
};

// The capability answers from the clock alone; it never touches the context.
const context = {} as CallContext;

describe('clock extension', () => {
  it('declares its capability and its tool in the manifest', () => {
    expect(manifest.id).toBe('anvil.clock');
    expect(manifest.contributions.capabilities).toEqual(
      extension.capabilities.map((entry) => entry.descriptor.id),
    );
    const [tool] = manifest.contributions.tools ?? [];
    expect(tool).toMatchObject({
      name: 'clock.currentTime',
      capabilityId: 'clock.currentTime',
      trustClass: 'free',
    });
  });

  it('answers the machine zone when no zone is named', async () => {
    const result = await capabilityOf('clock.currentTime').run({}, context);
    expect(result.zone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(result.iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(result.text).toMatch(/\d{4}-\d{2}-\d{2}, \d{2}:\d{2}:\d{2} \S+ \(GMT[^)]*\)\.$/);
    expect(result.offset).toMatch(/^GMT/);
  });

  it('answers a zone it is given', async () => {
    const result = await capabilityOf('clock.currentTime').run(
      { arguments: { zone: 'UTC' } },
      context,
    );
    expect(result.zone).toBe('UTC');
    expect(result.offset).toBe('GMT+00:00');
    expect(result.text).toMatch(/\d{4}-\d{2}-\d{2}, \d{2}:\d{2}:\d{2} UTC \(GMT\+00:00\)\.$/);
  });

  it('answers a zone with an offset that is not zero', async () => {
    // Tokyo keeps one offset all year, so the pin holds at any hour the suite runs.
    const result = await capabilityOf('clock.currentTime').run(
      { arguments: { zone: 'Asia/Tokyo' } },
      context,
    );
    expect(result.offset).toBe('GMT+09:00');
    expect(result.text).toMatch(
      /\d{4}-\d{2}-\d{2}, \d{2}:\d{2}:\d{2} Asia\/Tokyo \(GMT\+09:00\)\.$/,
    );
  });

  it('refuses a zone it cannot read', () => {
    expect(() =>
      capabilityOf('clock.currentTime').run({ arguments: { zone: 'Not/AZone' } }, context),
    ).toThrow('unknown zone: Not/AZone');
  });
});
