export function Spinner({ label = 'Loading' }: { label?: string | undefined }) {
  return <span role="status" aria-label={label} className="anvil-spinner" />;
}
