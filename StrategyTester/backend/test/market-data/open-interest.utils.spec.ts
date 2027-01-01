import { toOpenInterests } from '../../src/market-data/utils/open-interest.utils';

describe('toOpenInterests', () => {
  it('keeps the coins that trade, and leaves out an unreadable figure instead of writing 0', () => {
    expect(toOpenInterests([
      { name: 'BTC', isDelisted: false, openInterest: '55656.8', markPx: '48309.5' },
      { name: 'NEW', isDelisted: false, openInterest: '0.0', markPx: '1.5' },
      { name: 'MATIC', isDelisted: true, openInterest: '1', markPx: '1' },
      { name: 'NULL', isDelisted: false, openInterest: null, markPx: '1' },
      { name: 'EMPTY', isDelisted: false, openInterest: '1', markPx: '' },
    ])).toEqual([
      { coin: 'BTC', coins: 55656.8, markPrice: 48309.5 },
      { coin: 'NEW', coins: 0, markPrice: 1.5 },
    ]);
  });
});
