import { describe, expect, it } from 'vitest';
import { defineView, viewContributionSchema } from './View';

const Panel = (): null => null;

describe('defineView', () => {
  it('normalises a valid view', () => {
    const view = defineView({
      id: 'log.explorer',
      title: 'Log explorer',
      order: 2,
      component: Panel,
    });
    expect(view.id).toBe('log.explorer');
    expect(view.title).toBe('Log explorer');
    expect(view.order).toBe(2);
    expect(view.component).toBe(Panel);
    expect(view.icon).toBeUndefined();
    expect(view.footer).toBeUndefined();
  });

  it('rejects an id that is not namespaced', () => {
    expect(() =>
      defineView({ id: 'explorer', title: 'Explorer', order: 1, component: Panel }),
    ).toThrow(/invalid id/);
  });

  it('rejects an empty title', () => {
    expect(() => defineView({ id: 'log.explorer', title: '', order: 1, component: Panel })).toThrow(
      /title must not be empty/,
    );
  });

  it('rejects a non-integer order', () => {
    expect(() =>
      defineView({ id: 'log.explorer', title: 'Explorer', order: 1.5, component: Panel }),
    ).toThrow(/order must be an integer/);
  });

  it('rejects an icon that is not a system icon name', () => {
    expect(() =>
      defineView({
        id: 'log.explorer',
        title: 'Explorer',
        order: 1,
        icon: '🧾' as never,
        component: Panel,
      }),
    ).toThrow(/not a system icon name/);
  });

  it('rejects a component that is not a component', () => {
    expect(() =>
      defineView({ id: 'log.explorer', title: 'Explorer', order: 1, component: 'Panel' as never }),
    ).toThrow(/must be a React component/);
  });
});

describe('viewContributionSchema', () => {
  it('parses a contribution with its optional icon', () => {
    const parsed = viewContributionSchema.parse({
      id: 'log.explorer',
      title: 'Log explorer',
      order: 3,
      icon: 'log',
    });
    expect(parsed).toEqual({
      id: 'log.explorer',
      title: 'Log explorer',
      order: 3,
      icon: 'log',
      region: 'workspace',
    });
  });

  it('rejects an icon outside the system set', () => {
    expect(
      viewContributionSchema.safeParse({ id: 'log.explorer', title: 'Log', order: 1, icon: '🧾' })
        .success,
    ).toBe(false);
  });

  it('drops the retired menuIcon key instead of refusing an older manifest', () => {
    const parsed = viewContributionSchema.parse({
      id: 'log.explorer',
      title: 'Log explorer',
      order: 3,
      menuIcon: '🧾',
    });
    expect(parsed).not.toHaveProperty('menuIcon');
  });

  it('rejects a contribution without an order', () => {
    expect(
      viewContributionSchema.safeParse({ id: 'log.explorer', title: 'Log explorer' }).success,
    ).toBe(false);
  });

  it('rejects a non-namespaced id', () => {
    expect(
      viewContributionSchema.safeParse({ id: 'explorer', title: 'Explorer', order: 1 }).success,
    ).toBe(false);
  });
});
