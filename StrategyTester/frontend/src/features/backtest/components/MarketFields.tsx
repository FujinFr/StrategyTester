// The market inputs shared by Voie A and Voie B: coin, period, capital, fees. Controlled.
import type { MarketFieldsValue } from '../types';

type Props = {
  value: MarketFieldsValue;
  onChange: (value: MarketFieldsValue) => void;
};

export default function MarketFields({ value, onChange }: Props) {
  const set = (key: keyof MarketFieldsValue) =>
    (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [key]: e.target.value });

  return (
    <>
      <label>
        Begin Time:
        <input id="beginTime" type="date" value={value.beginDate} onChange={set('beginDate')} />
      </label>
      <label>
        End Time:
        <input id="endTime" type="date" value={value.endDate} onChange={set('endDate')} />
      </label>
      <label>
        Coin:
        <input id="coin" type="text" value={value.coin} onChange={set('coin')} />
      </label>
      <label>
        Initial Capital:
        <input id="initialCapital" type="number" value={value.initialCapital} onChange={set('initialCapital')} />
      </label>
      <label>
        Fee BPS:
        <input id="feeBps" type="number" value={value.feeBps} onChange={set('feeBps')} />
      </label>
    </>
  );
}
