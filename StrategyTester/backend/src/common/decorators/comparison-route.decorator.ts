// @ComparisonRoute() — marks a handler that runs many backtests at once: the COMPARISON_THROTTLER limit applies to it too.
import { SetMetadata } from '@nestjs/common';
import { COMPARISON_ROUTE_KEY } from '../interfaces/throttle.constants';

export const ComparisonRoute = (): MethodDecorator => SetMetadata(COMPARISON_ROUTE_KEY, true);
