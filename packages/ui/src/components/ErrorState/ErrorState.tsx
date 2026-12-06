export function ErrorState({
  title,
  message,
  hint,
}: {
  title?: string | undefined;
  message: string;
  hint?: string | undefined;
}) {
  return (
    <div role="alert" className="anvil-error">
      {title === undefined ? null : <p className="anvil-error-title">{title}</p>}
      <p className="anvil-error-message">{message}</p>
      {hint === undefined ? null : <p className="anvil-error-hint">{hint}</p>}
    </div>
  );
}
