import { afterEach, describe, expect, it } from 'vitest';
import { NodeCronScheduler } from './NodeCronScheduler';

// The scheduler ticks on a real timer and reads time through the injected clock, so a
// test moves `now` and lets the ticks catch up; cron tests pin tz: 'UTC' to stay
// independent of the machine's zone.
const settleMs = 40;

describe('NodeCronScheduler', () => {
  let scheduler: NodeCronScheduler | undefined;

  afterEach(() => {
    scheduler?.stop();
    scheduler = undefined;
  });

  const run = async (
    now: () => Date,
    register: (instance: NodeCronScheduler) => void,
  ): Promise<string[]> => {
    const due: string[] = [];
    const instance = new NodeCronScheduler({ tickIntervalMs: 5, now });
    scheduler = instance;
    instance.start((scheduleId) => {
      due.push(scheduleId);
    });
    register(instance);
    return due;
  };

  const settle = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, settleMs));
  };

  it('fires a cron schedule once per matching wall-clock minute', async () => {
    let now = new Date('2026-12-06T10:30:00Z');
    const due = await run(
      () => now,
      (instance) =>
        instance.register('flows.every', { kind: 'cron', cron: '* * * * *', tz: 'UTC' }),
    );
    await expect.poll(() => due.length, { timeout: 1000 }).toBe(1);
    await settle();
    expect(due).toHaveLength(1);
    now = new Date('2026-12-06T10:31:00Z');
    await expect.poll(() => due.length, { timeout: 1000 }).toBe(2);
  });

  it('does not fire a cron schedule whose fields do not match', async () => {
    const now = new Date('2026-12-06T10:30:00Z');
    const due = await run(
      () => now,
      (instance) => instance.register('flows.nine', { kind: 'cron', cron: '0 9 * * *', tz: 'UTC' }),
    );
    await settle();
    expect(due).toHaveLength(0);
  });

  it('matches a range with a step', async () => {
    let now = new Date('2026-12-06T11:30:00Z');
    const due = await run(
      () => now,
      (instance) =>
        instance.register('flows.work', { kind: 'cron', cron: '30 9-17/2 * * *', tz: 'UTC' }),
    );
    await expect.poll(() => due.length, { timeout: 1000 }).toBe(1);
    now = new Date('2026-12-06T10:30:00Z');
    await settle();
    expect(due).toHaveLength(1);
    now = new Date('2026-12-06T13:30:00Z');
    await expect.poll(() => due.length, { timeout: 1000 }).toBe(2);
  });

  it('matches a list of values', async () => {
    let now = new Date('2026-12-06T08:00:00Z');
    const due = await run(
      () => now,
      (instance) =>
        instance.register('flows.list', { kind: 'cron', cron: '0 8,12 * * *', tz: 'UTC' }),
    );
    await expect.poll(() => due.length, { timeout: 1000 }).toBe(1);
    now = new Date('2026-12-06T10:00:00Z');
    await settle();
    expect(due).toHaveLength(1);
    now = new Date('2026-12-06T12:00:00Z');
    await expect.poll(() => due.length, { timeout: 1000 }).toBe(2);
  });

  it('treats day-of-week 7 as Sunday', async () => {
    const now = new Date('2026-12-06T09:00:00Z');
    const due = await run(
      () => now,
      (instance) => {
        instance.register('flows.sunday', { kind: 'cron', cron: '0 9 * * 7', tz: 'UTC' });
        instance.register('flows.monday', { kind: 'cron', cron: '0 9 * * 1', tz: 'UTC' });
      },
    );
    await expect.poll(() => due.length, { timeout: 1000 }).toBe(1);
    expect(due).toContain('flows.sunday');
  });

  it('fires a six-field cron on the matching second', async () => {
    let now = new Date('2026-12-06T10:30:00.000Z');
    const due = await run(
      () => now,
      (instance) =>
        instance.register('flows.secondly', { kind: 'cron', cron: '*/30 * * * * *', tz: 'UTC' }),
    );
    await expect.poll(() => due.length, { timeout: 1000 }).toBe(1);
    now = new Date('2026-12-06T10:30:30.000Z');
    await expect.poll(() => due.length, { timeout: 1000 }).toBe(2);
    now = new Date('2026-12-06T10:30:45.000Z');
    await settle();
    expect(due).toHaveLength(2);
  });

  it('fires a once schedule at its instant and never again', async () => {
    let now = new Date('2026-12-06T08:59:00Z');
    const due = await run(
      () => now,
      (instance) => instance.register('flows.once', { kind: 'once', once: '2026-12-06T09:00:00Z' }),
    );
    await settle();
    expect(due).toHaveLength(0);
    now = new Date('2026-12-06T09:00:00Z');
    await expect.poll(() => due.length, { timeout: 1000 }).toBe(1);
    await settle();
    expect(due).toHaveLength(1);
  });

  it('resolves a once instant in its timezone', async () => {
    let now = new Date('2026-12-06T07:59:59Z');
    const due = await run(
      () => now,
      (instance) =>
        instance.register('flows.warsaw', {
          kind: 'once',
          once: '2026-12-06T09:00',
          tz: 'Europe/Warsaw',
        }),
    );
    await settle();
    expect(due).toHaveLength(0);
    now = new Date('2026-12-06T08:00:00Z');
    await expect.poll(() => due.length, { timeout: 1000 }).toBe(1);
  });

  it('does not fire a cron whose wall-clock time DST skipped', async () => {
    // Warsaw springs forward at 01:00Z on 2026-03-29: wall-clock 02:30 never exists.
    let now = new Date('2026-03-29T00:59:00Z');
    const due = await run(
      () => now,
      (instance) =>
        instance.register('flows.night', { kind: 'cron', cron: '30 2 * * *', tz: 'Europe/Warsaw' }),
    );
    await settle();
    expect(due).toHaveLength(0);
    now = new Date('2026-03-29T01:01:00Z');
    await settle();
    expect(due).toHaveLength(0);
    now = new Date('2026-03-30T00:30:00Z');
    await expect.poll(() => due.length, { timeout: 1000 }).toBe(1);
  });

  it('fires an ambiguous wall-clock time once across the DST fallback', async () => {
    // Warsaw falls back at 01:00Z on 2026-10-25: wall-clock 01:30 happens twice.
    let now = new Date('2026-10-24T23:30:00Z');
    const due = await run(
      () => now,
      (instance) =>
        instance.register('flows.ambiguous', {
          kind: 'cron',
          cron: '30 1 * * *',
          tz: 'Europe/Warsaw',
        }),
    );
    await expect.poll(() => due.length, { timeout: 1000 }).toBe(1);
    now = new Date('2026-10-25T00:30:00Z');
    await settle();
    expect(due).toHaveLength(1);
  });

  it('stops firing a schedule that was unregistered', async () => {
    const now = new Date('2026-12-06T10:30:00Z');
    const due = await run(
      () => now,
      (instance) => {
        instance.register('flows.gone', { kind: 'cron', cron: '* * * * *', tz: 'UTC' });
        instance.unregister('flows.gone');
      },
    );
    await settle();
    expect(due).toHaveLength(0);
  });

  it('refuses a second start and tolerates a second stop', () => {
    const instance = new NodeCronScheduler({ tickIntervalMs: 5, now: () => new Date() });
    instance.start(() => {});
    expect(() => instance.start(() => {})).toThrow('already started');
    instance.stop();
    instance.stop();
  });
});
