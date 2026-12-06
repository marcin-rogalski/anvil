import { describe, expect, it } from 'vitest';
import { Blackboard } from './Blackboard';

describe('Blackboard', () => {
  it('resolves a provided key once and shares the value with every consumer', async () => {
    const blackboard = new Blackboard();
    let calls = 0;
    blackboard.provide('session', () => {
      calls += 1;
      return { user: 'u' };
    });

    const first = await blackboard.use('session');
    const second = await blackboard.use('session');

    expect(first).toEqual({ user: 'u' });
    expect(second).toBe(first);
    expect(calls).toBe(1);
  });

  it('runs the factory once for concurrent consumers', async () => {
    const blackboard = new Blackboard();
    let calls = 0;
    blackboard.provide('hits', async () => {
      calls += 1;
      return [1, 2];
    });

    const [first, second] = await Promise.all([blackboard.use('hits'), blackboard.use('hits')]);

    expect(calls).toBe(1);
    expect(first).toEqual([1, 2]);
    expect(second).toEqual([1, 2]);
  });

  it('refuses a duplicate provider', () => {
    const blackboard = new Blackboard();
    blackboard.provide('session', () => ({}));

    expect(() => blackboard.provide('session', () => ({}))).toThrow(/already provided/);
  });

  it('refuses a key nobody provides', async () => {
    const blackboard = new Blackboard();

    await expect(blackboard.use('missing')).rejects.toThrow(/no provider/);
  });

  it('lets a later consumer retry after a failed resolution', async () => {
    const blackboard = new Blackboard();
    let calls = 0;
    blackboard.provide('flaky', () => {
      calls += 1;
      if (calls === 1) {
        throw new Error('transient');
      }
      return 'ok';
    });

    await expect(blackboard.use('flaky')).rejects.toThrow('transient');
    expect(await blackboard.use('flaky')).toBe('ok');
    expect(calls).toBe(2);
  });

  it('keeps ephemeral state apart from provided values', () => {
    const blackboard = new Blackboard();
    blackboard.set('scratch', 42);

    expect(blackboard.get('scratch')).toBe(42);
    expect(blackboard.get('absent')).toBeUndefined();
  });
});
