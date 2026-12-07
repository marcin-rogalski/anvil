export function Skeleton({ width = '100%' }: { width?: string | undefined }) {
  return <span className="anvil-skeleton" style={{ width }} aria-hidden="true" />;
}
