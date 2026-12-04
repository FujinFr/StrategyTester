// @HeavyRoute() — marks a controller or a handler as CPU-bound: the HEAVY_THROTTLER limit applies to it.
import { SetMetadata } from '@nestjs/common';
import { HEAVY_ROUTE_KEY } from '../interfaces/throttle.constants';

export const HeavyRoute = (): ClassDecorator & MethodDecorator => SetMetadata(HEAVY_ROUTE_KEY, true);
