import { expect, it } from 'vitest';
import { tradesToCsv } from './trades-csv';

it('writes one line per trade, instants in UTC, prices unrounded', () => {
  const csv = tradesToCsv([{ side: 'SHORT', entryTime: 1_700_000_000, entryPrice: 0.0000123, exitTime: 1_700_086_400, exitPrice: 36_500.5, returnPct: -2.123456 }]);
  expect(csv).toBe(
    'side,entry_time,entry_price,exit_time,exit_price,return_pct\r\n'
    + 'SHORT,2023-11-14T22:13:20.000Z,0.0000123,2023-11-15T22:13:20.000Z,36500.5,-2.123456\r\n',
  );
});
