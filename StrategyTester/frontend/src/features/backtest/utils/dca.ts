// The form of the regular purchases → DcaRequest, and the sentence that sums up its result. Pure.
import { formatNumber } from '@/common/utils/format';
import type { DcaRequest, DcaResponse, MarketFieldsValue } from '../types';
import { toMarketRequest, type MarketFieldErrors, type MarketResult } from './market';

/** Days between two purchases; a month is counted as 30 days. */
export const DCA_RHYTHMS: readonly { days: number; label: string }[] = [
  { days: 1, label: 'Every day' },
  { days: 7, label: 'Every week' },
  { days: 14, label: 'Every 2 weeks' },
  { days: 30, label: 'Every 30 days' },
];

export type DcaFormErrors = Omit<MarketFieldErrors, 'initialCapital'> & { amount?: string };
export type DcaFormResult = { ok: true; request: DcaRequest } | { ok: false; errors: DcaFormErrors };

/** `amount` as typed. It follows the rule of the starting capital, which this form does not have. */
export function toDcaRequest(market: MarketFieldsValue, amount: string, everyDays: number): DcaFormResult {
  const check: MarketResult = toMarketRequest({ ...market, initialCapital: amount });
  if (!check.ok) {
    const { initialCapital, ...errors }: MarketFieldErrors = check.errors;
    return { ok: false, errors: initialCapital === undefined ? errors : { ...errors, amount: 'The amount must be above zero.' } };
  }
  const { initialCapital: checkedAmount, ...rest } = check.request;
  return { ok: true, request: { ...rest, amount: checkedAmount, everyDays } };
}

/** Which of the two was worth more, and by how much. */
export function versusLumpSum({ plan, lumpSum }: DcaResponse): string {
  const gap: number = plan.finalValue - lumpSum.finalValue;
  const shown: string = formatNumber(Math.abs(gap));
  if (shown === formatNumber(0)) return 'Buying little by little gave as much as putting everything in on the first day, before funding.';
  return `Buying little by little gave ${shown} ${gap > 0 ? 'more' : 'less'} than putting everything in on the first day, before funding.`;
}
