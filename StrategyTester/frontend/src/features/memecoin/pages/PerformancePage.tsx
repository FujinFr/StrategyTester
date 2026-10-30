// Spec §12 metrics vs the random baseline, with the 'sample too small' warning.
import { PageHeader, StatTile, TimeSeriesChart } from '@/shared/ui';
import { fetchPerformance } from '../api/memecoin.api';
void [PageHeader, StatTile, TimeSeriesChart, fetchPerformance];

export default function PerformancePage() {
  return null; // TODO
}
