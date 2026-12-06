export function ProgressBar({ value, label }: { value: number; label?: string | undefined }) {
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      className="anvil-progress"
    >
      <div className="anvil-progress-fill" style={{ width: `${clamped}%` }} />
    </div>
  );
}
