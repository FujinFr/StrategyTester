// The themes of the moment ("metas"): the words several creators put in the names of their new tokens. The window is kept in the URL.
import { Stack, ToggleButton, ToggleButtonGroup } from '@mui/material';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { NavigateFunction } from 'react-router-dom';
import { HttpErrorMessage, Loader, PageHeader } from '@/common/components';
import { formatInstant, formatNumber } from '@/common/utils/format';
import { MetaTable } from '../components/MetaTable';
import { useMetas } from '../hooks/useMarket';
import { META_WINDOWS, type MetaWindow } from '../types';
import { parseMetaWindow } from '../utils/metas';
import { tokenPath, type DetailLocationState } from '../utils/tokens';

export default function MetasPage() {
  const navigate: NavigateFunction = useNavigate();
  const [params, setParams] = useSearchParams();
  const hours: MetaWindow = parseMetaWindow(params.get('hours'));
  const { data, error, isPending } = useMetas(hours);
  const openToken = (mint: string) => {
    const state: DetailLocationState = { from: 'metas', hours };
    void navigate(tokenPath(mint), { state });
  };
  return (
    <Stack spacing={3}>
      <PageHeader title="Metas" subtitle="The themes of the moment: words that at least three creators put in the names of their new tokens."
        actions={(
          <ToggleButtonGroup exclusive size="small" aria-label="Tokens of the last hours" value={hours}
            onChange={(_event, next: MetaWindow | null) => { if (next !== null) setParams({ hours: String(next) }, { replace: true }); }}>
            {META_WINDOWS.map((choice) => <ToggleButton key={choice} value={choice}>{choice} h</ToggleButton>)}
          </ToggleButtonGroup>
        )} />
      <Loader active={isPending} label="Counting the themes" />
      {error && <HttpErrorMessage error={error} />}
      {data && (
        <>
          <MetaTable metas={data.metas} onSelect={openToken} />
          <p className="st-label">
            {formatNumber(data.tokens, 0)} tokens created over {data.hours} h, counted on {formatInstant(data.computedAt)}. Price doubled: since
            the launch, at the last analysis, out of the tokens whose curve was known. A theme that pumped is often already over.
          </p>
        </>
      )}
    </Stack>
  );
}
