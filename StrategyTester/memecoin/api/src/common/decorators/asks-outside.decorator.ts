// @AsksOutside() — marks a handler whose requests make us call another company's service: the OUTSIDE_THROTTLER limit applies too.
import { SetMetadata } from '@nestjs/common';
import { OUTSIDE_ROUTE_KEY } from '../interfaces/throttle.constants';

export const AsksOutside = (): MethodDecorator => SetMetadata(OUTSIDE_ROUTE_KEY, true);
