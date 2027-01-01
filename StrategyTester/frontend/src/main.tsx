import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider, ScrollRestoration } from 'react-router-dom'
import '@fontsource-variable/archivo/wdth.css'
import './index.css'
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import './common/styles/tokens.css'
import { ThemeProvider } from '@mui/material/styles'
import { Loader } from './common/components'
import { muiTheme } from './common/styles/mui-theme'
import { lazyPage } from './common/utils/lazy-page'
import App from './app/App.tsx'
import { BacktestSpace } from './app/BacktestSpace.tsx'
import HomePage from './app/HomePage.tsx'
import { MemecoinSpace } from './app/MemecoinSpace.tsx'
import { createQueryClient } from './app/query-client.ts'
import { NotFoundPage } from './app/NotFoundPage.tsx'
import { OpeningBar } from './app/OpeningBar.tsx'
import { PageError } from './app/PageError.tsx'
import { RequireSession } from './app/RequireSession.tsx'
import { ACCOUNT_ROUTE, signInRoutes } from './features/account/routes.tsx'
import { memecoinRoutes } from './features/memecoin/routes.tsx'

/*
 "/"  => App (top bar + <Outlet/>)
   ├─ index => HomePage (landing, sign-in form)
   ├─ sign-in, sign-up, forgot-password, reset-password
   ├─ RequireSession: the pages for signed-in users
   │    ├─ account
   │    ├─ backtest, backtest/rule, backtest/compare, backtest/portfolio, backtest/robustness, backtest/dca,
   │    │  backtest/live, backtest/crowding, backtest/history, results
   │    └─ memecoin/* (features/memecoin/routes.tsx)
   └─ anything else => NotFoundPage
*/
const queryClient: QueryClient = createQueryClient()

const router = createBrowserRouter([
  {
    path: '/',
    // a new page opens at its top, a page left comes back where it was
    element: <><OpeningBar /><App /><ScrollRestoration /></>,
    // while the code of the first page opened is downloaded
    hydrateFallbackElement: <Loader active label="Opening the page" />,
    children: [
      {
        // inside App: the top bar stays when a page fails
        errorElement: <PageError />,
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
                  { path: 'backtest', lazy: lazyPage(() => import('./features/backtest/pages/BacktesterPage.tsx')) },
                  { path: 'backtest/rule', lazy: lazyPage(() => import('./features/backtest/pages/RuleBacktestPage.tsx')) },
                  { path: 'backtest/compare', lazy: lazyPage(() => import('./features/backtest/pages/ComparePage.tsx')) },
                  { path: 'backtest/portfolio', lazy: lazyPage(() => import('./features/backtest/pages/PortfolioPage.tsx')) },
                  { path: 'backtest/robustness', lazy: lazyPage(() => import('./features/backtest/pages/RobustnessPage.tsx')) },
                  { path: 'backtest/dca', lazy: lazyPage(() => import('./features/backtest/pages/DcaPage.tsx')) },
                  { path: 'backtest/live', lazy: lazyPage(() => import('./features/backtest/pages/FollowedPage.tsx')) },
                  { path: 'backtest/crowding', lazy: lazyPage(() => import('./features/backtest/pages/CrowdingPage.tsx')) },
                  { path: 'backtest/history', lazy: lazyPage(() => import('./features/backtest/pages/HistoryPage.tsx')) },
                  { path: 'results', lazy: lazyPage(() => import('./features/backtest/pages/ResultsPage.tsx')) },
                ],
              },
              { path: 'memecoin', element: <MemecoinSpace />, children: memecoinRoutes },
            ],
          },
          { path: '*', element: <NotFoundPage /> },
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
