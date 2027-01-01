// Every memecoin page, mounted under /memecoin by main.tsx.
import type { RouteObject } from 'react-router-dom';
import { lazyPage } from '@/common/utils/lazy-page';

export const memecoinRoutes: RouteObject[] = [
  { index: true, lazy: lazyPage(() => import('./pages/TokensPage')) },
  { path: 'tokens/:mint', lazy: lazyPage(() => import('./pages/TokenDetailPage')) },
  { path: 'opportunities', lazy: lazyPage(() => import('./pages/OpportunitiesPage')) },
  { path: 'metas', lazy: lazyPage(() => import('./pages/MetasPage')) },
  { path: 'returns', lazy: lazyPage(() => import('./pages/ReturnsPage')) },
  { path: 'my-buys', lazy: lazyPage(() => import('./pages/MyBuysPage')) },
  { path: 'portfolio', lazy: lazyPage(() => import('./pages/PortfolioPage')) },
  { path: 'positions/:id', lazy: lazyPage(() => import('./pages/PositionDetailPage')) },
  { path: 'performance', lazy: lazyPage(() => import('./pages/PerformancePage')) },
];
