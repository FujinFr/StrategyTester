import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider, ScrollRestoration } from 'react-router-dom'
import '@fontsource-variable/archivo/wdth.css'
import './index.css'
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import './common/styles/tokens.css'
import { ThemeProvider } from '@mui/material/styles'
import { muiTheme } from './common/styles/mui-theme'
import App from './app/App.tsx'
import { BacktestSpace } from './app/BacktestSpace.tsx'
import HomePage from './app/HomePage.tsx'
import { MemecoinSpace } from './app/MemecoinSpace.tsx'
import { createQueryClient } from './app/query-client.ts'
import { RequireSession } from './app/RequireSession.tsx'
import { ACCOUNT_ROUTE, signInRoutes } from './features/account/routes.tsx'
import BacktesterPage from './features/backtest/pages/BacktesterPage.tsx'
import ComparePage from './features/backtest/pages/ComparePage.tsx'
import CrowdingPage from './features/backtest/pages/CrowdingPage.tsx'
import DcaPage from './features/backtest/pages/DcaPage.tsx'
import HistoryPage from './features/backtest/pages/HistoryPage.tsx'
import PortfolioPage from './features/backtest/pages/PortfolioPage.tsx'
import ResultsPage from './features/backtest/pages/ResultsPage.tsx'
import RobustnessPage from './features/backtest/pages/RobustnessPage.tsx'
import RuleBacktestPage from './features/backtest/pages/RuleBacktestPage.tsx'
import { memecoinRoutes } from './features/memecoin/routes.tsx'

/*
 "/"  => App (top bar + <Outlet/>)
   ├─ index => HomePage (landing, sign-in form)
   ├─ sign-in, sign-up, forgot-password, reset-password
   └─ RequireSession: the pages for signed-in users
        ├─ account
        ├─ backtest, backtest/rule, backtest/compare, backtest/portfolio, backtest/robustness, backtest/dca,
        │  backtest/crowding, backtest/history, results
        └─ memecoin/* (features/memecoin/routes.tsx)
*/
const queryClient: QueryClient = createQueryClient()

const router = createBrowserRouter([
  {
    path: '/',
    // a new page opens at its top, a page left comes back where it was
    element: <><App /><ScrollRestoration /></>,
    children: [
      { index: true, element: <HomePage /> },
      ...signInRoutes,
      {
        element: <RequireSession />,
        children: [
          ACCOUNT_ROUTE,
          {
            element: <BacktestSpace />,
            children: [
              { path: 'backtest', element: <BacktesterPage /> },
              { path: 'backtest/rule', element: <RuleBacktestPage /> },
              { path: 'backtest/compare', element: <ComparePage /> },
              { path: 'backtest/portfolio', element: <PortfolioPage /> },
              { path: 'backtest/robustness', element: <RobustnessPage /> },
              { path: 'backtest/dca', element: <DcaPage /> },
              { path: 'backtest/crowding', element: <CrowdingPage /> },
              { path: 'backtest/history', element: <HistoryPage /> },
              { path: 'results', element: <ResultsPage /> },
            ],
          },
          { path: 'memecoin', element: <MemecoinSpace />, children: memecoinRoutes },
        ],
      },
    ],
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider theme={muiTheme}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
)
