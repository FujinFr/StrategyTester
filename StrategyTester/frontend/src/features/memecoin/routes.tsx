// Every memecoin page, mounted under /memecoin by main.tsx.
import type { RouteObject } from 'react-router-dom';
import TokensPage from './pages/TokensPage';
import TokenDetailPage from './pages/TokenDetailPage';
import MyBuysPage from './pages/MyBuysPage';
import PortfolioPage from './pages/PortfolioPage';
import PerformancePage from './pages/PerformancePage';

export const memecoinRoutes: RouteObject[] = [
  { index: true, element: <TokensPage /> },
  { path: 'tokens/:mint', element: <TokenDetailPage /> },
  { path: 'my-buys', element: <MyBuysPage /> },
  { path: 'portfolio', element: <PortfolioPage /> },
  { path: 'performance', element: <PerformancePage /> },
];
