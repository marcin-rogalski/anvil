export function Badge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="anvil-badge" aria-hidden="true">
      {count > 99 ? '99+' : count}
    </span>
  );
}
