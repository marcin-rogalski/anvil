export type Choice = { value: string; label: string; help?: string | undefined };

export function ChoiceGroup({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: readonly Choice[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <fieldset className="anvil-choices">
      <legend className="anvil-visually-hidden">{legend}</legend>
      {options.map((option) => (
        <label key={option.value} className="anvil-choice">
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          <span className="anvil-choice-label">{option.label}</span>
          {option.help === undefined ? null : (
            <span className="anvil-choice-help">{option.help}</span>
          )}
        </label>
      ))}
    </fieldset>
  );
}
