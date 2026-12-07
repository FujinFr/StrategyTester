// Token detail: price/volume chart, holders (curve excluded), bundles, score explanation, tweet checks.
import { useParams } from 'react-router-dom';
import { Card, PageHeader, TimeSeriesChart } from '@/common/components';
import { useToken } from '../hooks/useTokens';
import { ScoreBreakdown } from '../components/ScoreBreakdown';
import { TweetVerdictBadge } from '../components/TweetVerdictBadge';
import { DataFreshnessBadge } from '../components/DataFreshnessBadge';
void [useParams, Card, PageHeader, TimeSeriesChart, useToken, ScoreBreakdown, TweetVerdictBadge, DataFreshnessBadge];

export default function TokenDetailPage() {
  return null; // TODO
}
