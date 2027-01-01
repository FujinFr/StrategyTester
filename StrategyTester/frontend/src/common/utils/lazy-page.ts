// A page whose code is only downloaded when it is opened: `{ path, lazy: lazyPage(() => import('./pages/X')) }`.
import type { ComponentType } from 'react';

export function lazyPage(load: () => Promise<{ default: ComponentType }>): () => Promise<{ Component: ComponentType }> {
  return async () => ({ Component: (await load()).default });
}
