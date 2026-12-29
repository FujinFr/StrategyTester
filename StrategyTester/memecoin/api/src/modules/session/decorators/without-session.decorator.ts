import { SetMetadata, type CustomDecorator } from '@nestjs/common';

export const WITHOUT_SESSION_KEY = 'withoutSession';

/** The route is not for a signed-in user: a health probe, or a caller with its own secret (Helius, the admin token). */
export const WithoutSession = (): CustomDecorator => SetMetadata(WITHOUT_SESSION_KEY, true);
