// Spec §15 main view: detected tokens, filters, sort, score, freshness.
import { PageHeader } from '@/common/components';
import { useTokens } from '../hooks/useTokens';
import { TokenTable } from '../components/TokenTable';
void [PageHeader, useTokens, TokenTable];

export default function TokensPage() {
  return null; // TODO
}
