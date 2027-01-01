// Every memecoin page, mounted under /memecoin by main.tsx.
import type { RouteObject } from 'react-router-dom';
import TokensPage from './pages/TokensPage';
import TokenDetailPage from './pages/TokenDetailPage';
import OpportunitiesPage from './pages/OpportunitiesPage';
import MetasPage from './pages/MetasPage';
import MyBuysPage from './pages/MyBuysPage';
import PortfolioPage from './pages/PortfolioPage';
import PositionDetailPage from './pages/PositionDetailPage';
import PerformancePage from './pages/PerformancePage';

export const memecoinRoutes: RouteObject[] = [
  { index: true, element: <TokensPage /> },
  { path: 'tokens/:mint', element: <TokenDetailPage /> },
  { path: 'opportunities', element: <OpportunitiesPage /> },
  { path: 'metas', element: <MetasPage /> },
  { path: 'my-buys', element: <MyBuysPage /> },
  { path: 'portfolio', element: <PortfolioPage /> },
  { path: 'positions/:id', element: <PositionDetailPage /> },
  { path: 'performance', element: <PerformancePage /> },
];
