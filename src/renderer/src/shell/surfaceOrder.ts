// A surface the saved order has never seen goes after the saved ones: a new tab lands last.
export function sortSurfacesBySavedOrder<T extends { readonly id: string }>(
  surfaces: readonly T[],
  savedOrder: unknown,
): readonly T[] {
  const order = Array.isArray(savedOrder)
    ? savedOrder.filter((id): id is string => typeof id === 'string')
    : [];
  const saved = order
    .map((id) => surfaces.find((surface) => surface.id === id))
    .filter((surface): surface is T => surface !== undefined);
  const unseen = surfaces.filter((surface) => !order.includes(surface.id));
  return [...saved, ...unseen];
}
