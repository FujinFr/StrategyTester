// PresetPicker — one strategy to choose, each with what it does. Native radio buttons: arrows and screen readers work.
import { PRESETS } from '../utils/preset-strategies';
import './PresetPicker.css';

type Props = {
  /** Index in PRESETS. */
  value: number;
  onChange: (index: number) => void;
  disabled?: boolean;
};

export default function PresetPicker({ value, onChange, disabled = false }: Props) {
  return (
    <fieldset className="st-presets" disabled={disabled}>
      <legend className="st-presets__legend">Strategy</legend>
      {PRESETS.map(({ name, description }, index) => (
        <label key={name} className={`st-preset${index === value ? ' st-preset--on' : ''}`}>
          <input type="radio" name="preset" checked={index === value} onChange={() => onChange(index)} />
          <span><strong>{name}</strong><span className="st-label">{description}</span></span>
        </label>
      ))}
    </fieldset>
  );
}
