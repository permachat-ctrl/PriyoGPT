import { useId } from 'react';

export function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="toggle-field">
      <div>
        <label id={id} htmlFor={`${id}-switch`}>
          {label}
        </label>
        <p id={`${id}-description`}>{description}</p>
      </div>
      <button
        id={`${id}-switch`}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id}
        aria-describedby={`${id}-description`}
        className="toggle"
        onClick={() => onChange(!checked)}
      >
        <span />
      </button>
    </div>
  );
}
