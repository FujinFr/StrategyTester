// ReadingPanel — what the figures mean, before the figures: one line per question a careful reader asks.
import { useMemo } from 'react';
import { Card, ReadingList, type Reading } from '@/common/components';
import type { BacktestResponse } from '../types';
import { readReport } from '../utils/read-report';

type Props = {
  result: BacktestResponse;
};

export default function ReadingPanel({ result }: Props) {
  const readings: Reading[] = useMemo(() => readReport(result), [result]);
  return (
    <Card title="What to make of it">
      <ReadingList readings={readings} />
    </Card>
  );
}
