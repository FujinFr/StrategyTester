// PresetPicker — one strategy to choose, each with what it does. Native radio buttons: arrows and screen readers work.
import type { Preset } from '../utils/preset-strategies';
import './PresetPicker.css';

type Props = {
  legend: string;
  presets: readonly Preset[];
  /** Index in `presets`; any other number when the choice is in another list. */
  value: number;
  onChange: (index: number) => void;
  disabled?: boolean;
};

export default function PresetPicker({ legend, presets, value, onChange, disabled = false }: Props) {
  return (
    <fieldset className="st-presets" disabled={disabled}>
      <legend>{legend}</legend>
      {presets.map(({ name, description }, index) => (
        <label key={name} className={`st-preset${index === value ? ' st-preset--on' : ''}`}>
          <input type="radio" name="preset" checked={index === value} onChange={() => onChange(index)} />
          <span><strong>{name}</strong><span className="st-label">{description}</span></span>
        </label>
      ))}
    </fieldset>
  );
}
