// OpportunityTable — the tokens that passed the filters, with their score and the measures that matter first.
import { DataTable, type DataTableColumn } from '@/common/components';
import { formatInstantSeconds, NOT_A_NUMBER } from '@/common/utils/format';
import type { OpportunityDto } from '../types';
import { formatSol } from '../utils/amounts';
import { CONFIDENCE_LABELS, countOrDash, formatBps } from '../utils/assessment';
import { TokenLinkCell } from './TokenLinkCell';
import { TokenStatusBadge } from './TokenStatusBadge';

export interface OpportunityTableProps {
  opportunities: OpportunityDto[];
  onSelect: (mint: string) => void;
}

export function OpportunityTable({ opportunities, onSelect }: OpportunityTableProps) {
  const columns: DataTableColumn<OpportunityDto>[] = [
    {
      id: 'token', header: 'Token',
      cell: (o) => <TokenLinkCell token={o} onSelect={onSelect} />,
    },
    { id: 'score', header: 'Score', align: 'right', mono: true, cell: ({ assessment: { score } }) => score?.total ?? NOT_A_NUMBER },
    { id: 'confidence', header: 'Confiance', cell: ({ assessment: { score } }) => (score === null ? NOT_A_NUMBER : CONFIDENCE_LABELS[score.confidence]) },
    { id: 'status', header: 'Statut', cell: (o) => <TokenStatusBadge status={o.assessment.status} /> },
    {
      id: 'sol', header: 'SOL dans la courbe', align: 'right', mono: true,
      cell: ({ assessment: { measures } }) => (measures.realSolLamports === null ? NOT_A_NUMBER : formatSol(measures.realSolLamports, 2)),
    },
    { id: 'buyers', header: 'Acheteurs (5 min)', align: 'right', mono: true, cell: (o) => countOrDash(o.assessment.measures.distinctBuyers) },
    { id: 'top10', header: '10 plus gros', align: 'right', mono: true, cell: (o) => formatBps(o.assessment.measures.top10ShareBps) },
    {
      id: 'evaluatedAt', header: 'Analysé le (heure locale)', align: 'right', mono: true,
      cell: (o) => formatInstantSeconds(o.assessment.evaluatedAt),
    },
  ];
  return (
    <DataTable rows={opportunities} columns={columns} rowKey={(o) => o.mint} ariaLabel="Opportunités"
      empty="Aucun token n'a passé les filtres pour l'instant." />
  );
}
