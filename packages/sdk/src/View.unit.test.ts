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
    expect(view.menuIcon).toBeUndefined();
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

  it('rejects an empty menu icon', () => {
    expect(() =>
      defineView({
        id: 'log.explorer',
        title: 'Explorer',
        order: 1,
        menuIcon: '',
        component: Panel,
      }),
    ).toThrow(/menuIcon must not be empty/);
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
      menuIcon: '🧾',
    });
    expect(parsed).toEqual({
      id: 'log.explorer',
      title: 'Log explorer',
      order: 3,
      menuIcon: '🧾',
      region: 'workspace',
    });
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
