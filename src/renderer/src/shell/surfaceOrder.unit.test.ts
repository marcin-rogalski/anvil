import { describe, expect, it } from 'vitest';
import { sortSurfacesBySavedOrder } from './surfaceOrder';

const surfaces = [{ id: 'anvil.chat' }, { id: 'anvil.flows' }, { id: 'anvil.log' }];

describe('sortSurfacesBySavedOrder', () => {
  it('shows the surfaces in the saved order', () => {
    expect(
      sortSurfacesBySavedOrder(surfaces, ['anvil.log', 'anvil.chat', 'anvil.flows']).map(
        (surface) => surface.id,
      ),
    ).toEqual(['anvil.log', 'anvil.chat', 'anvil.flows']);
  });

  it('puts a surface the order has never seen after the saved ones', () => {
    expect(
      sortSurfacesBySavedOrder(surfaces, ['anvil.flows', 'anvil.chat']).map(
        (surface) => surface.id,
      ),
    ).toEqual(['anvil.flows', 'anvil.chat', 'anvil.log']);
  });

  it('skips a saved id whose extension is gone', () => {
    expect(
      sortSurfacesBySavedOrder(surfaces, ['anvil.gone', 'anvil.log']).map((surface) => surface.id),
    ).toEqual(['anvil.log', 'anvil.chat', 'anvil.flows']);
  });

  it('keeps the registration order when the saved value is not a list of ids', () => {
    expect(sortSurfacesBySavedOrder(surfaces, { broken: true })).toEqual(surfaces);
    expect(
      sortSurfacesBySavedOrder(surfaces, [3, 'anvil.log']).map((surface) => surface.id),
    ).toEqual(['anvil.log', 'anvil.chat', 'anvil.flows']);
  });
});
