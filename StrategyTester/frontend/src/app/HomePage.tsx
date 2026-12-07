import { useNavigate } from 'react-router-dom';
import { Stack } from '@mui/material';
import { Button, PageHeader } from '@/common/components';

// "/" — landing: what the app does, and the way in.
function HomePage() {
  const navigate = useNavigate();
  return (
    <PageHeader
      overline="Crypto · Hyperliquid"
      title="Testez une stratégie sur le passé, en quelques secondes."
      subtitle="Moteur C++, frais à l'entrée et à la sortie, aucune donnée future : un rapport chiffré honnête — rendement, Sharpe, drawdown, trades."
      actions={
        <Stack direction="row" spacing={1.5}>
          <Button onClick={() => navigate('/backtest')}>Lancer un backtest</Button>
          <Button variant="ghost" onClick={() => navigate('/memecoin')}>Memecoins</Button>
        </Stack>
      }
    />
  );
}

export default HomePage;
