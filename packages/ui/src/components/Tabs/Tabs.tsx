export type Tab = { id: string; label: string };

export function Tabs({
  tabs,
  value,
  onChange,
  ariaLabel,
}: {
  tabs: readonly Tab[];
  value: string;
  onChange: (id: string) => void;
  ariaLabel?: string | undefined;
}) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="anvil-tabs">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === value}
          className="anvil-tab"
          data-selected={tab.id === value ? true : undefined}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
