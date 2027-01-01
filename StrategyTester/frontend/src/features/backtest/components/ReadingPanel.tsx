// ReadingPanel — what the figures mean, before the figures: one line per question a careful reader asks.
import { useMemo } from 'react';
import { Badge, Card } from '@/common/components';
import type { BacktestResponse } from '../types';
import { readReport, type Reading } from '../utils/read-report';
import './ReadingPanel.css';

type Props = {
  result: BacktestResponse;
};

export default function ReadingPanel({ result }: Props) {
  const readings: Reading[] = useMemo(() => readReport(result), [result]);
  return (
    <Card title="What to make of it">
      <ul className="st-readings">
        {readings.map(({ tone, label, text }) => <li key={label}><span><Badge tone={tone}>{label}</Badge></span><p>{text}</p></li>)}
      </ul>
    </Card>
  );
}
