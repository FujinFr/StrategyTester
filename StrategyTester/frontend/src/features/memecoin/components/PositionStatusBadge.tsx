// PositionStatusBadge — paper position status → <Badge> tone (unevaluable = warn: no price, not a loss).
import { Badge, type BadgeProps } from '@/common/components';
import type { PositionStatus } from '../types';
import { POSITION_STATUS_LABELS } from '../utils/paper';

const STATUS_TONES: Record<PositionStatus, BadgeProps['tone']> = {
  open: 'accent',
  closed: 'neutral',
  unevaluable: 'warn',
};

export function PositionStatusBadge({ status }: { status: PositionStatus }) {
  return <Badge tone={STATUS_TONES[status]}>{POSITION_STATUS_LABELS[status]}</Badge>;
}
