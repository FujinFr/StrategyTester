// Results of the paper positions (spec §12), as the worker last computed them. No random baseline yet: the API does not serve one.
import { Stack, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import type { NavigateFunction } from 'react-router-dom';
import { Button, HttpErrorMessage, Loader, PageHeader } from '@/common/components';
import { formatInstant } from '@/common/utils/format';
import { PerformanceSummary } from '../components/PerformanceSummary';
import { usePerformance } from '../hooks/usePaper';
import { isNotFound } from '../utils/pages';
import { PORTFOLIO_PATH } from '../utils/paper';

export default function PerformancePage() {
  const navigate: NavigateFunction = useNavigate();
  const query = usePerformance();
  const notComputed: boolean = query.isError && isNotFound(query.error);
  return (
    <Stack spacing={3}>
      <PageHeader overline="Portefeuille paper" title="Résultats"
        subtitle={query.data ? `Calculés le ${formatInstant(query.data.computedAt)} (heure locale), sur les positions simulées.` : undefined}
        actions={<Button variant="ghost" onClick={() => void navigate(PORTFOLIO_PATH)}>← Portefeuille</Button>} />
      <Loader active={query.isPending} label="Chargement des résultats" />
      {notComputed && <Typography>Aucun résultat calculé pour l'instant : la simulation n'a pas encore tourné.</Typography>}
      {query.isError && !notComputed && <HttpErrorMessage error={query.error} />}
      {query.data && <PerformanceSummary performance={query.data} />}
    </Stack>
  );
}
