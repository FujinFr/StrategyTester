import { IsCoin } from '../../common/validators/is-coin.validator';

export class QueryOpenInterestDto {
  @IsCoin()
  coin: string;
}
