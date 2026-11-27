// One validation + doc for the `coin` field, shared by every DTO that selects an asset.
// Perps only: BTC, kPEPE, xyz:XYZ100 (HIP-3). The pattern also keeps the value harmless
// when it is forwarded to the provider.
import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

export const COIN_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:._-]{0,31}$/;

export function IsCoin(): PropertyDecorator {
  return applyDecorators(
    ApiProperty({ description: 'Hyperliquid perp name (BTC, ETH, kPEPE…)', example: 'BTC' }),
    IsString(),
    Matches(COIN_PATTERN),
  );
}
