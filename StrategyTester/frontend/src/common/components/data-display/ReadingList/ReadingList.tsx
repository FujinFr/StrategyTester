// ReadingList — what figures mean, in words: one line per point, a coloured label then a sentence.
import { Badge, type BadgeProps } from '../Badge/Badge';
import './ReadingList.css';

export interface Reading {
  tone: BadgeProps['tone'];
  label: string;
  text: string;
}

export function ReadingList({ readings }: { readings: readonly Reading[] }) {
  return (
    <ul className="st-readings">
      {readings.map(({ tone, label, text }, index) => <li key={`${index}-${label}`}><span><Badge tone={tone}>{label}</Badge></span><p>{text}</p></li>)}
    </ul>
  );
}
