// A surface the saved order has never seen goes after the saved ones: a new tab lands last.
export function sortSurfacesBySavedOrder<T extends { readonly id: string }>(
  surfaces: readonly T[],
  savedOrder: unknown,
): readonly T[] {
  const order = parseSurfaceOrder(savedOrder);
  const saved = order
    .map((id) => surfaces.find((surface) => surface.id === id))
    .filter((surface): surface is T => surface !== undefined);
  const unseen = surfaces.filter((surface) => !order.includes(surface.id));
  return [...saved, ...unseen];
}

// A surface hidden while the tabs are reordered keeps its slot, so it returns where it was.
export function mergeSurfaceOrder(savedOrder: unknown, shownIds: readonly string[]): string[] {
  const merged = [...shownIds];
  for (const [index, id] of parseSurfaceOrder(savedOrder).entries()) {
    if (!shownIds.includes(id)) merged.splice(index, 0, id);
  }
  return merged;
}

function parseSurfaceOrder(savedOrder: unknown): string[] {
  return Array.isArray(savedOrder)
    ? savedOrder.filter((id): id is string => typeof id === 'string')
    : [];
}
