import { describe, expect, it } from 'vitest';
import { defineView, viewContributionSchema } from './View';

const Panel = (): null => null;

describe('defineView', () => {
  it('normalises a valid view', () => {
    const view = defineView({ id: 'log.explorer', component: Panel });
    expect(view.id).toBe('log.explorer');
    expect(view.component).toBe(Panel);
    expect(view.sidebar).toBeUndefined();
    expect(view.footer).toBeUndefined();
  });

  it('rejects an id that is not namespaced', () => {
    expect(() => defineView({ id: 'explorer', component: Panel })).toThrow(/invalid id/);
  });

  it('rejects a component that is not a component', () => {
    expect(() => defineView({ id: 'log.explorer', component: 'Panel' as never })).toThrow(
      /must be a React component/,
    );
  });

  it('rejects a sidebar that is not a component', () => {
    expect(() =>
      defineView({ id: 'log.explorer', component: Panel, sidebar: 'Threads' as never }),
    ).toThrow(/sidebar must be a React component/);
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
