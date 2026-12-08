import { useId, type CSSProperties } from 'react';

type Props = {
  label: string;
  description: string;
  value: number;
  startLabel: string;
  endLabel: string;
  onChange: (value: number) => void;
};

export function GlassSlider({ label, description, value, startLabel, endLabel, onChange }: Props) {
  const id = useId();
  return (
    <div className="slider-field">
      <div className="slider-heading">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>
          {value}
          <span>%</span>
        </output>
      </div>
      <p id={`${id}-description`}>{description}</p>
      <input
        id={id}
        className="glass-slider"
        type="range"
        min="0"
        max="100"
        step="1"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-describedby={`${id}-description`}
        style={{ '--range-progress': `${value}%` } as CSSProperties}
      />
      <div className="slider-endpoints" aria-hidden="true">
        <span>{startLabel}</span>
        <span>{endLabel}</span>
      </div>
    </div>
  );
}
