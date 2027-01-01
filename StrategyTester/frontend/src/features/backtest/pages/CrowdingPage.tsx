import { useMemo, useState } from 'react';
import { Alert, Stack, ToggleButton, ToggleButtonGroup } from '@mui/material';
import type { UseQueryResult } from '@tanstack/react-query';
import { Card, HttpErrorMessage, Loader, PageHeader } from '@/common/components';
import { formatCompactUsd } from '@/common/utils/format';
import CrowdedTable from '../components/CrowdedTable';
import { useCoins } from '../hooks/useCoins';
import type { CoinDto } from '../types';
import { crowdedCoins, MIN_OPEN_INTEREST_USD, type CrowdedCoin, type CrowdedSide } from '../utils/crowding';

const MEANING: Record<CrowdedSide, string> = {
  shorts: 'The sellers pay to keep their positions. If the price rises, they have to buy back, which pushes it further: a short squeeze.',
  longs: 'The buyers pay more than usual to keep their positions. If the price falls, they have to sell, which pushes it further down.',
};

// "/backtest/crowding" — the assets where one side is crowded, from the live funding and open positions of Hyperliquid
function CrowdingPage() {
  const [side, setSide] = useState<CrowdedSide>('shorts');
  const coins: UseQueryResult<CoinDto[]> = useCoins();
  const crowded: CrowdedCoin[] = useMemo(() => crowdedCoins(coins.data ?? [], side), [coins.data, side]);
  return (
    <div className="st-stack">
      <PageHeader
        title="Crowded positions"
        subtitle="Where one side of the market pays dearly to stay, and could be forced out all at once."
      />
      <Card title="Who is crowded">
        <Stack spacing={2}>
          {/* clicking the selected button gives null: one side always stays shown */}
          <ToggleButtonGroup exclusive size="small" aria-label="Crowded side" value={side}
            onChange={(_event, next: CrowdedSide | null) => { if (next !== null) setSide(next); }}>
            <ToggleButton value="shorts">Shorts</ToggleButton>
            <ToggleButton value="longs">Longs</ToggleButton>
          </ToggleButtonGroup>
          <p>{MEANING[side]}</p>
          <Loader active={coins.isPending} label="Reading the market" />
          {coins.error && <HttpErrorMessage error={coins.error} />}
          {coins.data && <CrowdedTable coins={crowded} />}
          <p className="st-label">
            Assets with at least {formatCompactUsd(MIN_OPEN_INTEREST_USD)} of open positions on each side, a few minutes old at most. Days to close them: the positions of one side divided by the volume of the last 24 hours.
          </p>
        </Stack>
      </Card>
      <Alert severity="warning">
        A crowded side can stay crowded for weeks. This list shows a risk, not a signal: nothing here has been backtested.
      </Alert>
    </div>
  );
}

export default CrowdingPage;
